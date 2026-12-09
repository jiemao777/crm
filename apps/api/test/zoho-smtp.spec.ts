import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	mock,
	spyOn,
} from "bun:test";
import type { Db } from "@crm/db";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import {
	smtpVerificationError,
	ZohoSmtpService,
} from "../src/zoho/zoho-smtp.service";

const restorers: Array<() => void> = [];
const originalSending = process.env.MAIL_SENDING_ENABLED;
beforeEach(() => {
	process.env.MAIL_SENDING_ENABLED = "true";
});
afterEach(() => {
	for (const restore of restorers.splice(0)) restore();
	if (originalSending === undefined) delete process.env.MAIL_SENDING_ENABLED;
	else process.env.MAIL_SENDING_ENABLED = originalSending;
});
function fixture(
	result: object | Error = {
		accepted: ["blind@example.test"],
		rejected: [],
		messageId: "<fixture@example.test>",
	},
) {
	const submit = mock(async (_options: nodemailer.SendMailOptions) => {
		if (result instanceof Error) throw result;
		return result;
	});
	const close = mock(() => {});
	const transport = spyOn(nodemailer, "createTransport").mockReturnValue({
		sendMail: submit,
		close,
	} as never);
	restorers.push(() => transport.mockRestore());
	const mailbox = {
		id: "mailbox",
		email: "sender@example.test",
		host: "imap.zoho.eu",
		encryptedPassword: "synthetic",
	};
	const db = {
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => null },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		member: { findUnique: async () => ({ role: "member" }) },
		zohoMailbox: { findUnique: async () => mailbox, count: async () => 0 },
		mailboxAccount: { findFirst: async () => null },
	} as unknown as Db;
	const service = new ZohoSmtpService(db, {
		decrypt: () => "synthetic",
	} as never);
	return { service, mailbox, submit, transport, close, database: db };
}

function accountFixture() {
	const fixtureResult = fixture();
	const account = {
		id: "account",
		userId: "member",
		provider: "IMAP",
		email: "primary@example.test",
		enabled: true,
		legacyDefault: false,
		smtpHost: "smtp.example.test",
		smtpPort: 587,
		smtpSecure: false,
		encryptedPassword: "synthetic",
		version: 3,
	};
	const alias = {
		id: "alias",
		mailboxAccountId: account.id,
		email: "alias@example.test",
		displayName: "Export team",
		verifiedAt: new Date(),
		version: 2,
	};
	Object.assign(fixtureResult.database.mailboxAccount, {
		findUnique: async () => account,
	});
	Object.assign(fixtureResult.database, {
		mailboxAlias: { findFirst: async () => (alias.verifiedAt ? alias : null) },
		mailboxAccountGrant: {
			findUnique: async () => ({
				canRead: true,
				canSend: false,
				canDownload: false,
			}),
		},
	});
	const expectedMailbox = {
		id: account.id,
		email: account.email,
		host: account.smtpHost,
		port: account.smtpPort,
		secure: account.smtpSecure,
		version: account.version,
		fromEmail: alias.email,
		aliasId: alias.id,
		aliasVersion: alias.version,
	};
	return { ...fixtureResult, account, alias, expectedMailbox };
}

describe("Zoho SMTP adapter", () => {
	it("uses the selected account credentials with a verified alias in MIME and envelope", async () => {
		const f = accountFixture();
		const sent = await f.service.send("member", {
			accountId: f.account.id,
			aliasId: f.alias.id,
			expectedMailbox: f.expectedMailbox,
			to: ["blind@example.test"],
			subject: "Alias fixture",
			body: "Body",
		});
		expect(sent.from).toBe(f.alias.email);
		expect(f.transport).toHaveBeenCalledWith(
			expect.objectContaining({
				host: "smtp.example.test",
				port: 587,
				secure: false,
				requireTLS: true,
				auth: { user: "primary@example.test", pass: "synthetic" },
			}),
		);
		const payload = f.submit.mock.calls[0]?.[0];
		if (!payload || !Buffer.isBuffer(payload.raw))
			throw new Error("Missing alias MIME.");
		expect(payload.envelope).toEqual({
			from: f.alias.email,
			to: ["blind@example.test"],
		});
		const parsed = await simpleParser(payload.raw);
		expect(parsed.from?.value[0]).toEqual({
			address: f.alias.email,
			name: f.alias.displayName,
		});
	});
	it("rejects read-only Gmail and revoked account sending before constructing a transport", async () => {
		const f = accountFixture();
		f.account.provider = "GMAIL";
		await expect(
			f.service.send("member", {
				accountId: f.account.id,
				to: ["blind@example.test"],
				subject: "Blocked",
				body: "Body",
			}),
		).rejects.toMatchObject({ outcome: "rejected" });
		f.account.provider = "IMAP";
		await expect(
			f.service.send("member", {
				actorId: "recipient",
				accountId: f.account.id,
				to: ["blind@example.test"],
				subject: "Blocked",
				body: "Body",
			}),
		).rejects.toMatchObject({ outcome: "rejected" });
		expect(f.transport).not.toHaveBeenCalled();
	});
	it("rejects an alias changed after the send snapshot was frozen", async () => {
		const f = accountFixture();
		f.alias.version++;
		await expect(
			f.service.send("member", {
				accountId: f.account.id,
				aliasId: f.alias.id,
				expectedMailbox: f.expectedMailbox,
				to: ["blind@example.test"],
				subject: "Blocked",
				body: "Body",
			}),
		).rejects.toMatchObject({ outcome: "rejected" });
		expect(f.transport).not.toHaveBeenCalled();
	});
	it("blocks disabled sending before constructing an SMTP transport", async () => {
		const previous = process.env.MAIL_SENDING_ENABLED;
		process.env.MAIL_SENDING_ENABLED = "false";
		restorers.push(() => {
			if (previous === undefined) delete process.env.MAIL_SENDING_ENABLED;
			else process.env.MAIL_SENDING_ENABLED = previous;
		});
		const f = fixture();
		await expect(
			f.service.send("member", {
				to: ["buyer@example.test"],
				subject: "Fixture",
				body: "Fixture",
			}),
		).rejects.toThrow("Real mail sending is disabled");
		expect(f.transport).not.toHaveBeenCalled();
		expect(f.submit).not.toHaveBeenCalled();
	});
	it("sends a raw MIME payload with an explicit Bcc-only envelope and frozen date", async () => {
		const f = fixture();
		const date = new Date("2026-10-04T12:00:00Z");
		await f.service.send("member", {
			expectedMailbox: f.mailbox,
			to: [],
			bcc: ["blind@example.test"],
			subject: "private fixture",
			body: "fixture body",
			date,
			messageId: "<fixture@example.test>",
			attachments: [
				{ filename: "fixture.bin", content: Buffer.from([0, 1, 2, 255]) },
			],
		});
		expect(f.transport).toHaveBeenCalledWith(
			expect.objectContaining({
				host: "smtp.zoho.eu",
				port: 465,
				secure: true,
			}),
		);
		const sent = f.submit.mock.calls[0]?.[0];
		if (!sent || !Buffer.isBuffer(sent.raw))
			throw new Error("Raw MIME missing");
		expect(sent.envelope).toEqual({
			from: "sender@example.test",
			to: ["blind@example.test"],
		});
		const parsed = await simpleParser(sent.raw);
		expect(parsed.headers.has("bcc")).toBe(false);
		expect(parsed.date?.toISOString()).toBe(date.toISOString());
		expect(parsed.attachments[0]?.content).toEqual(Buffer.from([0, 1, 2, 255]));
		expect(f.close).toHaveBeenCalledTimes(1);
	});

	it("blocks a mailbox changed since the claim before constructing a transport", async () => {
		const f = fixture();
		await expect(
			f.service.send("member", {
				expectedMailbox: { ...f.mailbox, email: "old@example.test" },
				to: ["buyer@example.test"],
				subject: "fixture",
				body: "fixture",
			}),
		).rejects.toMatchObject({ outcome: "rejected" });
		expect(f.transport).not.toHaveBeenCalled();
		expect(f.submit).not.toHaveBeenCalled();
	});

	it("preserves per-recipient partial results instead of reporting full success", async () => {
		const f = fixture({
			accepted: ["yes@example.test"],
			rejected: ["no@example.test"],
		});
		await expect(
			f.service.send("member", {
				to: ["yes@example.test", "no@example.test"],
				subject: "fixture",
				body: "fixture",
			}),
		).rejects.toMatchObject({
			outcome: "partial",
			accepted: ["yes@example.test"],
			rejected: ["no@example.test"],
		});
		expect(f.close).toHaveBeenCalledTimes(1);
	});

	it("strips raw transport errors and treats post-DATA disconnects as unknown", async () => {
		const f = fixture(
			Object.assign(new Error("PRIVATE_PASSWORD recipient@private.test"), {
				code: "ECONNECTION",
				command: "CONN",
			}),
		);
		try {
			await f.service.send("member", {
				to: ["buyer@example.test"],
				subject: "fixture",
				body: "fixture",
			});
			throw new Error("Expected transport failure");
		} catch (error) {
			expect(error).toMatchObject({ outcome: "uncertain" });
			expect((error as Error).message).not.toContain("PRIVATE");
			expect((error as Error).message).not.toContain("private.test");
		}
		expect(f.close).toHaveBeenCalledTimes(1);
	});

	it("classifies SMTP verification failures into actionable Chinese messages without leaking secrets", () => {
		const authErr = smtpVerificationError(
			Object.assign(new Error("Invalid login SECRET_PW"), {
				code: "EAUTH",
				responseCode: 535,
			}),
		);
		expect(authErr.message).toContain("SMTP 登录被拒绝");
		expect(authErr.message).not.toContain("SECRET_PW");

		const tlsMismatch = smtpVerificationError(
			Object.assign(new Error("wrong version"), {
				code: "ERR_SSL_WRONG_VERSION_NUMBER",
			}),
		);
		expect(tlsMismatch.message).toContain("端口与加密方式不匹配");

		const timeout = smtpVerificationError(
			Object.assign(new Error("timeout"), { code: "ETIMEDOUT" }),
		);
		expect(timeout.message).toContain("连接 SMTP 服务器超时");
	});
});
