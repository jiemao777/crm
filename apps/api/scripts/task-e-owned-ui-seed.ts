import fs from "node:fs";
import { db } from "@crm/db";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { recordOwnerMailGrant } from "../src/mail/mail-owner-transfer.service";
import { MailSharingService } from "../src/mail/mail-sharing.service";

const s = JSON.parse(
	fs.readFileSync("F:/AIcrm/.scratch/task-e-owned-ui/transfere.json", "utf8"),
);
const u = new URL(process.env.DATABASE_URL!);
if (u.port !== "55441" || u.pathname !== `/${s.database}`)
	throw Error("isolation");
const account = await db.mailboxAccount.create({
	data: { userId: s.userId, provider: "IMAP", email: s.email },
});
await db.mailAutoDistributionConfig.create({
	data: {
		id: "workspace",
		enabled: false,
		actorId: s.userId,
		sourceAccountId: account.id,
		generation: 1,
	},
});
const pdf = await PDFDocument.create();
const page = pdf.addPage();
page.drawText("Task E isolated attachment acceptance", {
	x: 50,
	y: 700,
	size: 18,
	font: await pdf.embedFont(StandardFonts.Helvetica),
});
const bytes = Buffer.from(await pdf.save());
const fixtures = [];
for (const name of [
	"E Transfer Acceptance",
	"E Retain Acceptance",
	"E Conflict Acceptance",
]) {
	const c = await db.company.create({
		data: {
			name,
			ownerId: s.oldId,
			poolState: "PRIVATE",
			domain: `${fixtures.length}.example.test`,
		},
	});
	await db.customerFollower.create({
		data: { companyId: c.id, userId: s.oldId },
	});
	const t = await db.emailThread.create({
		data: {
			rootMessageId: `e-${c.id}`,
			companyId: c.id,
			subject: name,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
			messageCount: 1,
		},
	});
	const m = await db.emailMessage.create({
		data: {
			threadId: t.id,
			rfcMessageId: `e-${t.id}`,
			syncedByUserId: s.userId,
			direction: "INBOUND",
			fromEmail: "customer@example.test",
			fromName: "E Test Customer",
			recipients: [{ email: s.email, type: "to" }],
			subject: name,
			body: "Isolated handover email. Attachment must remain available to the new owner.",
			sentAt: new Date(),
			syncs: {
				create: {
					userId: s.userId,
					source: "import",
					mailboxAccountId: account.id,
					inbox: true,
				},
			},
			attachments: {
				create: {
					filename: "E-acceptance.pdf",
					mimeType: "application/pdf",
					size: bytes.length,
					content: bytes,
				},
			},
		},
		include: { syncs: true, attachments: true },
	});
	await new MailSharingService(db).grantMessage(
		s.userId,
		m.id,
		[{ userId: s.oldId, mailboxId: null }],
		true,
		{
			before: async () => {},
			after: async (tx, created) =>
				recordOwnerMailGrant(tx, {
					...created,
					companyId: c.id,
					sourceCopyId: m.syncs[0]!.id,
					origin: "isolated-page-fixture",
				}),
		},
	);
	if (name.includes("Conflict"))
		await db.$executeRaw`DELETE FROM "mailOwnerTransferGrant" WHERE "messageId"=${m.id}`;
	await db.activity.create({
		data: {
			type: "EMAIL",
			companyId: c.id,
			emailThreadId: t.id,
			createdById: s.userId,
			subject: name,
			occurredAt: new Date(),
		},
	});
	fixtures.push({
		companyId: c.id,
		threadId: t.id,
		messageId: m.id,
		attachmentId: m.attachments[0]!.id,
		name,
	});
}
await db.$executeRaw`UPDATE "mailOwnerTransferConfig" SET enabled=true WHERE id='workspace'`;
fs.writeFileSync(
	"F:/AIcrm/.scratch/task-e-owned-ui/transfere.json",
	JSON.stringify({ ...s, fixtures }, null, 2),
);
console.log(JSON.stringify({ seeded: fixtures.length }));
await db.$disconnect();
