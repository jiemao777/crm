import { createHash, randomBytes } from "node:crypto";
import { db } from "@crm/db";
import { markOnboarded } from "@crm/db/workspace";
import {
	ExpressAdapter,
	type NestExpressApplication,
} from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import type { Request, Response } from "express";
import helmet from "helmet";
import { simpleParser } from "mailparser";
import { AppModule } from "../../src/app.module";
import { createDevSession } from "../../src/auth/dev-session";
import { GoogleSyncService } from "../../src/google/google-sync.service";
import { MailAccountsService } from "../../src/mail-accounts/mail-accounts.service";
import { compileMail } from "../../src/zoho/mail-mime";
import { MailSubmissionError } from "../../src/zoho/mail-submission";
import {
	type ZohoMailDraft,
	ZohoSmtpService,
} from "../../src/zoho/zoho-smtp.service";
import { requireOwnedMailDatabase } from "../support/owned-mail-database";

requireOwnedMailDatabase();
if (!process.env.BETTER_AUTH_SECRET?.startsWith("http-fixture-"))
	throw new Error("Dedicated HTTP fixture environment required");
const token = randomBytes(24).toString("hex");
const prefix = `http-mail-${Date.now()}`;
const actors = [`${prefix}-owner`, `${prefix}-other`];
const sessions = [];
for (const id of actors) {
	await db.user.create({
		data: {
			id,
			name: "HTTP mail fixture",
			email: `${id}@example.test`,
			emailVerified: true,
		},
	});
	sessions.push(
		await createDevSession(
			db,
			process.env.BETTER_AUTH_SECRET,
			`${id}@example.test`,
		),
	);
}
const previousWorkspace = process.env.MAIL_E2E_NEXT_DIR
	? await db.organization.findUniqueOrThrow({
			where: { id: "workspace" },
			select: { metadata: true },
		})
	: null;
const previousSettings = process.env.MAIL_E2E_NEXT_DIR
	? await db.appSetting.findUnique({
			where: { id: "app" },
			select: { researchProviderKind: true },
		})
	: null;
if (process.env.MAIL_E2E_NEXT_DIR) {
	await db.organization.update({
		where: { id: "workspace" },
		data: {
			metadata: markOnboarded(previousWorkspace?.metadata ?? null, new Date()),
		},
	});
	await db.appSetting.upsert({
		where: { id: "app" },
		create: { id: "app", researchProviderKind: "tavily" },
		update: { researchProviderKind: "tavily" },
	});
}
await db.zohoMailbox.create({
	data: {
		userId: actors[0] as string,
		email: "sender@example.test",
		host: "imap.zoho.com",
		encryptedPassword: "synthetic-not-a-password",
		folders: {
			create: { kind: "INBOX", path: "INBOX", uidValidity: "100", lastUid: 23 },
		},
	},
});
let smtpCalls = 0;
let lastMail: object | null = null;
const module = await Test.createTestingModule({ imports: [AppModule] })
	.overrideProvider(GoogleSyncService)
	.useValue({
		refreshMail: async () => ({ providers: ["zoho"], complete: false }),
	})
	.overrideProvider(ZohoSmtpService)
	.useValue({
		send: async (_id: string, draft: ZohoMailDraft) => {
			smtpCalls++;
			if (draft.subject === "HTTP unknown fixture")
				throw new MailSubmissionError("uncertain");
			if (draft.subject === "HTTP rejected fixture")
				throw new MailSubmissionError("rejected");
			if (draft.subject === "HTTP partial fixture")
				throw new MailSubmissionError("partial", {
					accepted: ["buyer@example.test"],
					rejected: ["peer@example.test"],
				});
			const compiled = await compileMail({
				from: "sender@example.test",
				to: draft.to,
				cc: draft.cc,
				bcc: draft.bcc,
				subject: draft.subject,
				text: draft.body,
				html: draft.html,
				date: draft.date,
				messageId: draft.messageId,
				attachments: draft.attachments?.map((file) => ({
					...file,
					contentType: file.contentType ?? undefined,
					cid: file.cid,
					contentDisposition: file.cid ? "inline" : "attachment",
				})),
			});
			const parsed = await simpleParser(compiled.raw, { skipImageLinks: true });
			lastMail = {
				text: parsed.text,
				html: parsed.html,
				attachments: parsed.attachments.map((file) => ({
					filename: file.filename,
					cid: file.cid,
					disposition: file.contentDisposition,
					sha256: createHash("sha256").update(file.content).digest("hex"),
				})),
			};
			if (parsed.headers.has("bcc"))
				throw new Error("Fixture detected an exposed Bcc header");
			return {
				from: "sender@example.test",
				messageId: draft.messageId,
				to: draft.to,
				subject: draft.subject,
				accepted: [...draft.to, ...(draft.cc ?? []), ...(draft.bcc ?? [])],
				rejected: [],
			};
		},
	})
	.compile();
const app = module.createNestApplication<NestExpressApplication>(
	new ExpressAdapter(),
	{ bodyParser: false, logger: false },
);
app.use(helmet());
const adapter = app.getHttpAdapter().getInstance();
adapter.get("/fixture/probe", async (req: Request, res: Response) => {
	if (req.headers["x-fixture-token"] !== token)
		return res.status(403).send("Forbidden");
	const folder = await db.zohoMailboxFolder.findFirst({
		where: { mailbox: { userId: actors[0] } },
		select: { uidValidity: true, lastUid: true },
	});
	res.json({ smtpCalls, folder, lastMail });
});
adapter.post("/fixture/pause-sync", async (req: Request, res: Response) => {
	if (req.headers["x-fixture-token"] !== token)
		return res.status(403).send("Forbidden");
	await module.get(MailAccountsService).list(actors[0] as string);
	await db.$transaction(async (tx) => {
		const data = {
			status: "NEEDS_RECONNECT" as const,
			lastError: "UIDVALIDITY changed",
		};
		const mailbox = await tx.zohoMailbox.update({
			where: { userId: actors[0] as string },
			data,
		});
		await tx.mailboxAccount.update({
			where: { legacyZohoMailboxId: mailbox.id },
			data,
		});
	});
	res.json({ paused: true });
});
await app.listen(0, "127.0.0.1");
console.log(
	JSON.stringify({
		event: "ready",
		url: await app.getUrl(),
		token,
		actors,
		sessions,
	}),
);
async function clean() {
	await app.close();
	await db.emailThread.deleteMany({
		where: { messages: { some: { syncedByUserId: { in: actors } } } },
	});
	await db.user.deleteMany({ where: { id: { in: actors } } });
	if (process.env.MAIL_E2E_NEXT_DIR) {
		await db.organization.update({
			where: { id: "workspace" },
			data: { metadata: previousWorkspace?.metadata ?? null },
		});
		if (previousSettings)
			await db.appSetting.update({
				where: { id: "app" },
				data: { researchProviderKind: previousSettings.researchProviderKind },
			});
		else await db.appSetting.delete({ where: { id: "app" } });
	}
	await db.$disconnect();
	process.exit(0);
}
process.on("SIGTERM", () => {
	void clean();
});
process.stdin.resume();
process.stdin.on("data", (data) => {
	if (String(data).trim() === "stop") void clean();
});
