import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { EmailDraftService } from "../src/google/email-draft.service";

afterEach(() => mock.restore());

const content = new Uint8Array([1, 2, 3]);

function harness(
	options: {
		draft?: Record<string, unknown> | null;
		attachment?: Record<string, unknown> | null;
		sharedRead?: boolean;
		sourceDownload?: boolean;
	} = {},
) {
	const draft = {
		senderOwnerId: null,
		senderAccountId: null,
		originMessageId: null,
		threadId: null,
		inReplyTo: null,
		references: null,
		...(options.draft ?? {}),
	};
	const attachment = {
		filename: "notes.txt",
		mimeType: "text/plain",
		size: content.length,
		content,
		contentId: null,
		sourceMessageId: null,
		...(options.attachment ?? {}),
	};
	const draftFind = mock(async () => draft);
	const attachmentFind = mock(async () => attachment);
	const database = {
		member: { findUnique: mock(async () => ({ role: "owner" })) },
		user: { findUnique: mock(async () => ({ disabledAt: null })) },
		emailDraft: { findFirst: draftFind },
		emailDraftAttachment: { findFirst: attachmentFind },
		emailMessage: {
			findFirst: mock(async () => null),
			count: mock(async () => (options.sourceDownload === false ? 0 : 1)),
		},
		accessMailboxGrant: { findMany: mock(async () => []) },
	} as unknown as Db;
	const access = spyOn(AccessService.prototype, "assert").mockResolvedValue({
		enabled: true,
	} as never);
	spyOn(AccessService.prototype, "assertMailbox").mockImplementation(
		async () => {
			if (options.sharedRead === false) throw new ForbiddenException("revoked");
		},
	);
	spyOn(AccessService.prototype, "effective").mockResolvedValue({
		enabled: true,
	} as never);
	if (options.draft === null) draftFind.mockResolvedValue(null as never);
	if (options.attachment === null)
		attachmentFind.mockResolvedValue(null as never);
	const service = new EmailDraftService(database, {} as never, {} as never);
	return {
		service,
		draftFind,
		attachmentFind,
		access,
	};
}

describe("draft attachment content", () => {
	test("returns an owned attachment for an authenticated preview", async () => {
		const test = harness();
		const row = await test.service.attachmentContent(
			"draft",
			"attachment",
			"member",
			true,
		);
		expect(row).toEqual({
			filename: "notes.txt",
			mimeType: "text/plain",
			size: content.length,
			content,
		});
		expect(test.attachmentFind).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					id: "attachment",
					draftId: "draft",
					draft: { userId: "member" },
				},
			}),
		);
		expect(test.access).toHaveBeenCalledWith("member", "mail", "read");
	});

	test("requires download permission when preview is disabled", async () => {
		const test = harness();
		await test.service.attachmentContent(
			"draft",
			"attachment",
			"member",
			false,
		);
		expect(test.access).toHaveBeenCalledWith("member", "mail", "download");
	});

	test("does not reveal attachments of another user's draft", async () => {
		const test = harness({ draft: null });
		await expect(
			test.service.attachmentContent("draft", "attachment", "member", true),
		).rejects.toBeInstanceOf(NotFoundException);
		expect(test.attachmentFind).not.toHaveBeenCalled();
	});

	test("rejects an attachment outside the draft", async () => {
		const test = harness({ attachment: null });
		await expect(
			test.service.attachmentContent("draft", "attachment", "member", true),
		).rejects.toBeInstanceOf(NotFoundException);
	});

	test("rechecks read access to a shared sending mailbox", async () => {
		const test = harness({
			draft: { senderOwnerId: "owner" },
			sharedRead: false,
		});
		await expect(
			test.service.attachmentContent("draft", "attachment", "member", true),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(test.attachmentFind).not.toHaveBeenCalled();
	});

	test("rechecks download access to a copied source attachment", async () => {
		const test = harness({
			attachment: { sourceMessageId: "source" },
			sourceDownload: false,
		});
		await expect(
			test.service.attachmentContent("draft", "attachment", "member", true),
		).rejects.toBeInstanceOf(ForbiddenException);
	});
});
