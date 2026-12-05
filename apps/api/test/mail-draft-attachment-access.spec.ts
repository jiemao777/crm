import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { assertMailDraftAttachmentSources } from "../src/google/mail-draft-attachment-access";
import { stripOwnMailTrackingPixels } from "../src/mail/mail-tracking-content";

afterEach(() => mock.restore());

const file = {
	filename: "invoice.pdf",
	size: 3,
	content: new Uint8Array([1, 2, 3]),
};
function fixture(original: Uint8Array | null, allowed: boolean) {
	spyOn(AccessService.prototype, "assert").mockResolvedValue({
		enabled: true,
	} as never);
	spyOn(AccessService.prototype, "assertMailbox").mockImplementation(
		async () => {
			if (!allowed) throw new ForbiddenException("revoked");
		},
	);
	spyOn(AccessService.prototype, "effective").mockResolvedValue({
		enabled: true,
	} as never);
	const count = mock(async () => (allowed ? 1 : 0));
	const database = {
		emailMessage: {
			findFirst: mock(async () => ({
				attachments: [{ ...file, content: original }],
			})),
			count,
		},
		accessMailboxGrant: { findMany: mock(async () => []) },
	} as unknown as Db;
	return { database, count };
}

describe("copied attachment authorization", () => {
	test("an old copied attachment cannot send after its download grant is revoked", async () => {
		const { database } = fixture(file.content, false);
		await expect(
			assertMailDraftAttachmentSources(database, "actor", {
				senderOwnerId: "owner",
				originMessageId: "source",
				composeMode: "FORWARD",
				attachments: [file],
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
	});
	test("missing original bytes fail closed using metadata", async () => {
		const { database } = fixture(null, false);
		await expect(
			assertMailDraftAttachmentSources(database, "actor", {
				senderOwnerId: "owner",
				originMessageId: "source",
				attachments: [file],
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
	});
	test("a different newly uploaded file can send without an unrelated source download grant", async () => {
		const { database, count } = fixture(file.content, false);
		await assertMailDraftAttachmentSources(database, "actor", {
			senderOwnerId: "owner",
			originMessageId: "source",
			attachments: [{ ...file, content: new Uint8Array([3, 2, 1]) }],
		});
		expect(count).not.toHaveBeenCalled();
	});
	test("explicit provenance is rechecked even if the origin field was removed", async () => {
		const { database, count } = fixture(file.content, false);
		await expect(
			assertMailDraftAttachmentSources(database, "actor", {
				attachments: [{ ...file, sourceMessageId: "deleted-source" }],
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(count).toHaveBeenCalledTimes(1);
	});
});

describe("local tracking cleanup", () => {
	test("removes only the submission's own token, preserving other images and the frozen input", () => {
		const html =
			'<p>hello</p><img src="https://old.example/api/mail-tracking/open/own.gif" /><img src="https://external.example/api/mail-tracking/open/other.gif" /><img src="https://images.example/photo.jpg" />';
		const clean = stripOwnMailTrackingPixels(html, ["own"]);
		expect(clean).not.toContain("open/own.gif");
		expect(clean).toContain("open/other.gif");
		expect(clean).toContain("photo.jpg");
		expect(html).toContain("open/own.gif");
	});
});
