export type ComposeAttachmentSummary = {
	id: string;
	filename: string;
	mimeType: string | null;
	size: number;
	contentId?: string | null;
};

export function visibleComposeAttachments(
	attachments: readonly ComposeAttachmentSummary[],
	bodyAssetIds: ReadonlySet<string>,
) {
	return attachments.filter(
		(file) =>
			!file.contentId || !bodyAssetIds.has(file.contentId.split("@")[0] ?? ""),
	);
}

export function draftAttachmentUrl(draftId: string, attachmentId: string) {
	return `/api/mail/attachments/draft/${encodeURIComponent(draftId)}/attachment/${encodeURIComponent(attachmentId)}`;
}
