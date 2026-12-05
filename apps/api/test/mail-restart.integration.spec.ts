import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { type ChildProcess, spawn } from "node:child_process";
import { createServer, type Socket } from "node:net";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { EmailDraftService } from "../src/google/email-draft.service";
import { MailDelivery } from "../src/mail/mail-delivery";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

const userId = `restart-${Date.now()}`;
const children = new Set<ChildProcess>();
const worker = new URL(
	"./fixtures/mail-restart-worker.ts",
	import.meta.url,
).pathname.replace(/^\/([A-Z]:)/, "$1");
const service = new EmailDraftService(db, {} as never, {} as never);
const delivery = new MailDelivery(db, {} as never);
const input = {
	to: [{ email: "buyer@example.test" }],
	cc: [],
	bcc: [],
	subject: "Restart fixture",
	body: "Frozen restart body",
};
beforeAll(async () => {
	requireOwnedMailDatabase();
	await db.user.create({
		data: {
			id: userId,
			name: "Restart fixture",
			email: `${userId}@example.test`,
		},
	});
	await ensureWorkspaceMembership(userId);
	await db.zohoMailbox.create({
		data: {
			userId,
			email: "sender@example.test",
			host: "imap.zoho.com",
			encryptedPassword: "synthetic",
		},
	});
});
afterAll(async () => {
	for (const child of children) child.kill("SIGKILL");
	await db.user.delete({ where: { id: userId } });
});
async function waitUntil(check: () => boolean | Promise<boolean>) {
	for (let i = 0; i < 250; i++) {
		if (await check()) return;
		await Bun.sleep(40);
	}
	throw new Error("Restart fixture condition timed out");
}
function start(draftId: string, port: number, mode = "normal") {
	const child = spawn(
		process.execPath,
		[worker, userId, draftId, String(port), mode],
		{ stdio: ["ignore", "pipe", "pipe"], env: process.env },
	);
	children.add(child);
	let output = "";
	let errors = "";
	child.stdout?.on("data", (data) => {
		output += String(data);
	});
	child.stderr?.on("data", (data) => {
		errors += String(data);
	});
	const exited = new Promise<number | null>((resolve, reject) => {
		child.once("error", reject);
		child.once("exit", (code) => {
			children.delete(child);
			resolve(code);
		});
	});
	return { child, exited, output: () => output, errors: () => errors };
}
async function stop(run: ReturnType<typeof start>) {
	run.child.kill("SIGKILL");
	await run.exited;
}
async function attempt(draftId: string) {
	const draft = await db.emailDraft.findUniqueOrThrow({
		where: { id: draftId },
	});
	if (!draft.currentAttemptId) throw new Error("Missing restart attempt");
	return db.emailSendAttempt.findUniqueOrThrow({
		where: { id: draft.currentAttemptId },
	});
}
async function smtpFixture() {
	const sockets = new Set<Socket>();
	const submissions: Array<{ socket: Socket; raw: string }> = [];
	const server = createServer((socket) => {
		sockets.add(socket);
		socket.on("error", () => {});
		socket.on("close", () => sockets.delete(socket));
		socket.write("220 restart.local ESMTP\r\n");
		let buffer = "",
			data = false,
			raw = "";
		socket.on("data", (chunk) => {
			buffer += chunk.toString();
			while (buffer.includes("\r\n")) {
				const end = buffer.indexOf("\r\n");
				const line = buffer.slice(0, end);
				buffer = buffer.slice(end + 2);
				if (data) {
					if (line === ".") {
						data = false;
						submissions.push({ socket, raw });
						raw = "";
					} else raw += `${line}\r\n`;
				} else if (/^(EHLO|HELO)/.test(line))
					socket.write("250 restart.local\r\n");
				else if (line === "DATA") {
					data = true;
					socket.write("354 send message\r\n");
				} else if (line === "QUIT") socket.end("221 goodbye\r\n");
				else socket.write("250 ok\r\n");
			}
		});
	});
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", resolve);
	});
	const address = server.address();
	if (!address || typeof address === "string")
		throw new Error("Missing loopback port");
	return {
		port: address.port,
		submissions,
		accept: (index: number) => {
			const submission = submissions[index];
			if (!submission) throw new Error("Missing submission");
			submission.socket.write("250 accepted\r\n");
		},
		close: async () => {
			for (const socket of sockets) socket.destroy();
			await new Promise<void>((resolve) => server.close(() => resolve()));
		},
	};
}

describe("actual sender process restart", () => {
	it("retains SUBMITTING after killing a sender whose message reached DATA, and a new process cannot resubmit", async () => {
		const smtp = await smtpFixture();
		let first: ReturnType<typeof start> | undefined;
		try {
			const draft = await service.save(input, userId);
			first = start(draft.id, smtp.port);
			await waitUntil(() => smtp.submissions.length === 1);
			expect(smtp.submissions[0]?.raw).toContain("Frozen restart body");
			const submitted = await attempt(draft.id);
			expect(submitted.outcome).toBe("SUBMITTING");
			await stop(first);
			first = undefined;
			const restarted = start(draft.id, smtp.port);
			await waitUntil(() => restarted.output().includes('"event":"blocked"'));
			expect(await restarted.exited).toBe(0);
			expect(smtp.submissions).toHaveLength(1);
			expect((await attempt(draft.id)).id).toBe(submitted.id);
			expect((await service.get(draft.id, userId)).status).toBe("SENDING");
			await expect(
				delivery.recover(
					{
						attemptId: submitted.id,
						version: submitted.version,
						action: "check",
					},
					userId,
				),
			).rejects.toThrow("still be active");
		} finally {
			if (first) await stop(first);
			await smtp.close();
		}
	}, 30000);

	it("restarts local recording after killing an accepted sender without another SMTP submission", async () => {
		const smtp = await smtpFixture();
		let first: ReturnType<typeof start> | undefined;
		try {
			const draft = await service.save(input, userId);
			first = start(draft.id, smtp.port, "archive-hold");
			await waitUntil(() => smtp.submissions.length === 1);
			smtp.accept(0);
			await waitUntil(
				() => first?.output().includes('"event":"archive-entered"') ?? false,
			);
			const accepted = await attempt(draft.id);
			expect(accepted.outcome).toBe("ACCEPTED");
			expect(accepted.archivedAt).toBeNull();
			await stop(first);
			first = undefined;
			const restarted = start(draft.id, smtp.port);
			await waitUntil(() => restarted.output().includes('"event":"finished"'));
			expect(await restarted.exited).toBe(0);
			expect(smtp.submissions).toHaveLength(1);
			expect((await attempt(draft.id)).archivedAt).not.toBeNull();
			expect((await service.get(draft.id, userId)).status).toBe("SENT");
		} finally {
			if (first) await stop(first);
			await smtp.close();
		}
	}, 30000);

	it("a real delayed old SMTP receipt cannot replace a newer attempt after manual release", async () => {
		const smtp = await smtpFixture();
		let first: ReturnType<typeof start> | undefined,
			second: ReturnType<typeof start> | undefined;
		try {
			const draft = await service.save(input, userId);
			first = start(draft.id, smtp.port);
			await waitUntil(() => smtp.submissions.length === 1);
			const old = await attempt(draft.id);
			await db.emailSendAttempt.update({
				where: { id: old.id },
				data: { startedAt: new Date(Date.now() - 11 * 60 * 1000) },
			});
			await delivery.recover(
				{ attemptId: old.id, version: old.version, action: "check" },
				userId,
			);
			const checked = await attempt(draft.id);
			await delivery.recover(
				{
					attemptId: checked.id,
					version: checked.version,
					action: "release",
					acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
				},
				userId,
			);
			await service.save(
				{
					...input,
					draftId: draft.id,
					expectedContentVersion: draft.contentVersion,
					body: "New process body",
				},
				userId,
			);
			second = start(draft.id, smtp.port);
			await waitUntil(() => smtp.submissions.length === 2);
			const current = await attempt(draft.id);
			expect(current.messageId).not.toBe(old.messageId);
			expect(smtp.submissions[1]?.raw).toContain("New process body");
			smtp.accept(0);
			await waitUntil(
				() => first?.output().includes('"event":"finished"') ?? false,
			);
			expect(await first.exited).toBe(0);
			first = undefined;
			expect((await attempt(draft.id)).id).toBe(current.id);
			expect((await attempt(draft.id)).outcome).toBe("SUBMITTING");
			expect((await service.get(draft.id, userId)).status).toBe("SENDING");
			expect(
				(await db.emailSendAttempt.findUniqueOrThrow({ where: { id: old.id } }))
					.outcome,
			).toBe("ACCEPTED");
		} finally {
			if (first) await stop(first);
			if (second) await stop(second);
			await smtp.close();
		}
	}, 30000);
});
