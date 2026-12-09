import { describe, expect, test } from "bun:test";
import {
	draftAttachmentUrl,
	visibleComposeAttachments,
} from "./mail-compose-attachments";

const attachment = (
	overrides: Partial<{
		id: string;
		filename: string;
		mimeType: string | null;
		size: number;
		contentId: string | null;
	}> = {},
) => ({
	id: "attachment",
	filename: "notes.txt",
	mimeType: "text/plain",
	size: 12,
	contentId: null,
	...overrides,
});

describe("compose attachment list", () => {
	test("keeps uploaded files and inline images that are not placed in the body", () => {
		const visible = visibleComposeAttachments(
			[
				attachment({ id: "uploaded", filename: "report.pdf" }),
				attachment({
					id: "unplaced",
					filename: "inline.png",
					contentId: "image-unplaced@crm.local",
				}),
				attachment({
					id: "placed",
					filename: "placed.png",
					contentId: "image-placed@crm.local",
				}),
			],
			new Set(["image-placed"]),
		);
		expect(visible.map((file) => file.id)).toEqual(["uploaded", "unplaced"]);
	});

	test("keeps an inline attachment when the body no longer references it", () => {
		const visible = visibleComposeAttachments(
			[attachment({ id: "removed", contentId: "image-removed@crm.local" })],
			new Set(),
		);
		expect(visible.map((file) => file.id)).toEqual(["removed"]);
	});
});

describe("draft attachment preview url", () => {
	test("targets the draft attachment route with encoded identifiers", () => {
		expect(draftAttachmentUrl("draft id", "attachment/id")).toBe(
			"/api/mail/attachments/draft/draft%20id/attachment/attachment%2Fid",
		);
	});
});
