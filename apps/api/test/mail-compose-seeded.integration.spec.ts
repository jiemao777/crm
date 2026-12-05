import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, type Prisma } from "@crm/db";
import {
	mailDocumentAssetIds,
	plainMailDocument,
	readMailDocument,
} from "@crm/db/mail-content";
import { defaultMailPreferences } from "@crm/db/mail-preferences";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { EmailDraftService } from "../src/google/email-draft.service";
import {
	MailComposeService,
	startComposeInput,
} from "../src/google/mail-compose.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw new Error("Mail and Agent background work must be disabled.");

const run = `mail-compose-seeded-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const users = [actor, foreign];
const ownEmail = `${actor}@example.test`;
const primary = `${run}-primary`;
const foreignAccount = `${run}-foreign-account`;
const roleId = `${run}-role`;
const templateId = `${run}-template`;
const assetId = `${run}-asset`;
const signatureId = `${run}-signature`;
const draftIds: string[] = [];
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const library = new MailLibraryService(guarded);
const settings = new MailSettingsService(guarded, library);
const drafts = new EmailDraftService(guarded, {} as never, {} as never);
const composer = new MailComposeService(guarded, drafts, library, settings);
let beforePolicy: Prisma.AccessPolicyGetPayload<object> | null = null;
let capturedPolicy = false;
let createdWorkspace = false;
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
	"base64",
);

async function start(input: z.infer<typeof startComposeInput>) {
	const context = await access.requestContext(
		actor,
		"google.startCompose",
		true,
	);
	const result = context
		? await withAccess(context, () => composer.start(input, actor))
		: await composer.start(input, actor);
	draftIds.push(result.draft.id);
	return result;
}
function seed(
	to = [{ email: "buyer@example.test", name: "Buyer" }],
	subject = "Quotation Q-100",
	body = "Quotation body\n<literal quote>",
) {
	return startComposeInput.parse({
		mode: "NEW",
		initialMessage: { to, subject, body },
	});
}

beforeAll(async () => {
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	capturedPolicy = true;
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		createdWorkspace = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Seeded compose fixture",
				slug: "seeded-compose-fixture",
				createdAt: new Date(),
			},
		});
	}
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: ["create", "read", "update", "send", "download"].map(
				(action) => ({ resource: "mail", action, scope: "own" }),
			),
		},
	});
	for (const userId of users) {
		await db.user.create({
			data: {
				id: userId,
				name: userId === actor ? "Quote Sender" : "Other Sender",
				email: `${userId}@example.test`,
			},
		});
		await db.member.create({
			data: {
				id: `${userId}-member`,
				userId,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
	}
	await db.mailboxAccount.createMany({
		data: [
			{
				id: primary,
				userId: actor,
				provider: "IMAP",
				email: ownEmail,
				smtpHost: "smtp.example.test",
				encryptedPassword: "synthetic-no-network",
			},
			{
				id: foreignAccount,
				userId: foreign,
				provider: "IMAP",
				email: `${foreign}@example.test`,
				smtpHost: "smtp.example.test",
				encryptedPassword: "synthetic-no-network",
			},
		],
	});
	await db.mailLibraryAsset.create({
		data: {
			id: assetId,
			userId: actor,
			filename: "template.png",
			mimeType: "image/png",
			size: png.length,
			content: png,
		},
	});
	const document = plainMailDocument("Default template body {{senderName}}");
	document.content[0]?.content?.push({
		type: "image",
		attrs: { assetId, alt: "Default template logo" },
	});
	await db.mailTemplate.create({
		data: {
			id: templateId,
			userId: actor,
			name: templateId,
			subject: "Default template subject",
			document: document as unknown as Prisma.InputJsonValue,
		},
	});
	await db.mailSignature.create({
		data: {
			id: signatureId,
			userId: actor,
			document: plainMailDocument(
				"Personal signature {{senderName}}",
			) as unknown as Prisma.InputJsonValue,
		},
	});
	await db.mailPreference.create({
		data: {
			userId: actor,
			settings: {
				defaults: {
					...defaultMailPreferences(),
					defaultSenderMailboxAccountId: primary,
					defaultCc: ["global@example.test"],
					defaultTracking: false,
					defaultTemplates: { new: templateId, reply: null, forward: null },
				},
				accounts: {
					[primary]: {
						fontFamily: "Verdana",
						fontSize: 24,
						fontColor: "#006B4F",
						defaultCc: [
							"buyer@example.test",
							"copy@example.test",
							"common@example.test",
							ownEmail,
						],
						defaultBcc: [
							"copy@example.test",
							"hidden@example.test",
							"common@example.test",
							ownEmail,
						],
						defaultTracking: true,
					},
				},
			},
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
});

afterAll(async () => {
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (capturedPolicy) {
		if (beforePolicy)
			await db.accessPolicy.upsert({
				where: { id: WORKSPACE_ID },
				create: beforePolicy,
				update: beforePolicy,
			});
		else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	}
	if (
		createdWorkspace &&
		!(await db.member.count({ where: { organizationId: WORKSPACE_ID } }))
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	for (const remaining of [
		await db.user.count({ where: { id: { in: users } } }),
		await db.member.count({ where: { userId: { in: users } } }),
		await db.accessMember.count({ where: { userId: { in: users } } }),
		await db.accessRole.count({ where: { id: roleId } }),
		await db.mailPreference.count({ where: { userId: { in: users } } }),
		await db.mailboxAccount.count({ where: { userId: { in: users } } }),
		await db.mailSignature.count({ where: { userId: { in: users } } }),
		await db.mailTemplate.count({ where: { userId: { in: users } } }),
		await db.mailLibraryAsset.count({ where: { userId: { in: users } } }),
		await db.emailDraft.count({ where: { userId: { in: users } } }),
		await db.emailDraftAttachment.count({
			where: { draftId: { in: draftIds } },
		}),
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	])
		expect(remaining).toBe(0);
	if (capturedPolicy)
		expect(
			await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		).toEqual(beforePolicy);
});

describe("atomic seeded compose creation", () => {
	it("creates one quotation draft with account defaults, explicit To precedence, safe content and a personal signature", async () => {
		const before = await db.emailDraft.count({ where: { userId: actor } });
		const result = await start(
			seed([
				{ email: " BUYER@example.test ", name: " Buyer " },
				{ email: "buyer@example.test", name: "Duplicate" },
				{ email: ownEmail, name: "Self" },
			]),
		);
		expect(await db.emailDraft.count({ where: { userId: actor } })).toBe(
			before + 1,
		);
		expect(result.draft.to).toEqual([
			{ email: "buyer@example.test", name: "Buyer" },
			{ email: ownEmail, name: "Self" },
		]);
		expect(result.draft.cc.map((item) => item.email)).toEqual([
			"copy@example.test",
			"common@example.test",
		]);
		expect(result.draft.bcc.map((item) => item.email)).toEqual([
			"hidden@example.test",
		]);
		expect(result.draft.senderAccountId).toBe(primary);
		expect(result.draft.senderOwnerId).toBeNull();
		expect(result.draft.trackingRequested).toBe(true);
		expect(result.draft.subject).toBe("Quotation Q-100");
		expect(result.draft.body).toContain("Quotation body\n<literal quote>");
		expect(result.draft.body).toContain("Personal signature Quote Sender");
		expect(result.draft.body).not.toContain("Default template body");
		expect(result.draft.bodyHtml).toContain(
			"font-family:Verdana;font-size:24px;color:#006B4F",
		);
		expect(result.draft.bodyHtml).toContain("&lt;literal quote&gt;");
		expect(result.draft.bodyHtml).not.toContain("<literal quote>");
		expect(
			readMailDocument(result.draft.editorDocument).content.at(-1)?.type,
		).toBe("signature");
		expect(
			mailDocumentAssetIds(readMailDocument(result.draft.editorDocument)),
		).toEqual([]);
		expect(result.draft.attachments).toHaveLength(0);
		expect(result.notices).toEqual([]);
		expect(result.draft.contentVersion).toMatch(/^[a-f0-9]{64}$/);
	});
	it("treats explicit empty subject and body as template overrides while allowing default self-copy", async () => {
		const result = await start(seed([], "", ""));
		expect(result.draft.subject).toBe("");
		expect(result.draft.to).toEqual([]);
		expect(result.draft.cc.map((item) => item.email)).toEqual([
			"buyer@example.test",
			"copy@example.test",
			"common@example.test",
			ownEmail,
		]);
		expect(result.draft.bcc.map((item) => item.email)).toEqual([
			"hidden@example.test",
		]);
		expect(result.draft.body).toContain("Personal signature Quote Sender");
		expect(result.draft.body).not.toContain("Default template body");
		expect(result.draft.attachments).toHaveLength(0);
	});
	it("preserves the previous default template, copied assets and signature when no initial message is supplied", async () => {
		const result = await start(startComposeInput.parse({ mode: "NEW" }));
		expect(result.draft.subject).toBe("Default template subject");
		expect(result.draft.body).toContain("Default template body Quote Sender");
		expect(result.draft.body).toContain("Personal signature Quote Sender");
		expect(result.draft.attachments).toHaveLength(1);
		expect(result.draft.senderAccountId).toBe(primary);
		expect(result.draft.trackingRequested).toBe(true);
		expect(result.draft.to).toEqual([]);
		expect(
			readMailDocument(result.draft.editorDocument).content.at(-1)?.type,
		).toBe("signature");
	});
	it("rejects direct reply seeds and invalid recipient input without creating drafts", async () => {
		const before = await db.emailDraft.count({ where: { userId: actor } });
		await expect(
			composer.start(
				{ ...seed(), mode: "REPLY", messageId: "irrelevant" },
				actor,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		await expect(
			composer.start(
				{
					...seed(),
					initialMessage: {
						to: [{ email: "invalid" }],
						subject: "Bad",
						body: "Bad",
					},
				},
				actor,
			),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(await db.emailDraft.count({ where: { userId: actor } })).toBe(
			before,
		);
	});
	it("retains account and active-member authorization for seeded creation", async () => {
		const before = await db.emailDraft.count({ where: { userId: actor } });
		try {
			await start({ ...seed(), mailboxAccountId: foreignAccount });
			throw new Error("Foreign mailbox unexpectedly authorized.");
		} catch (error) {
			expect(
				error instanceof ForbiddenException ||
					error instanceof NotFoundException,
			).toBe(true);
		}
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		try {
			await expect(start(seed())).rejects.toBeInstanceOf(ForbiddenException);
		} finally {
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: null },
			});
		}
		expect(await db.emailDraft.count({ where: { userId: actor } })).toBe(
			before,
		);
	});
	it("rolls back a seeded draft if signature preparation fails", async () => {
		const original = await db.mailSignature.findUniqueOrThrow({
			where: { userId: actor },
		});
		const invalid = plainMailDocument("Unavailable signature image");
		invalid.content[0]?.content?.push({
			type: "image",
			attrs: { assetId: `${run}-missing-image`, alt: "Missing" },
		});
		const before = await db.emailDraft.count({ where: { userId: actor } });
		await db.mailSignature.update({
			where: { userId: actor },
			data: { document: invalid as unknown as Prisma.InputJsonValue },
		});
		try {
			await expect(start(seed())).rejects.toBeInstanceOf(BadRequestException);
		} finally {
			await db.mailSignature.update({
				where: { userId: actor },
				data: {
					document: original.document as Prisma.InputJsonValue,
					version: original.version,
					updatedAt: original.updatedAt,
				},
			});
		}
		expect(await db.emailDraft.count({ where: { userId: actor } })).toBe(
			before,
		);
	});
});
