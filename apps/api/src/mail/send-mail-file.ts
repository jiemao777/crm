import { ConflictException } from "@nestjs/common";
import type { Response } from "express";

const PREVIEWABLE =
	/^(image\/(png|jpeg|gif|webp|bmp|avif)|application\/pdf|text\/plain)$/i;
export function sendMailFile(
	row: {
		filename: string;
		mimeType: string | null;
		size: number | null;
		content: Uint8Array | null;
	},
	response: Response,
	preview: boolean,
) {
	if (
		row.content === null ||
		(row.size !== null && row.size !== row.content.byteLength)
	)
		throw new ConflictException(
			"Attachment content is unavailable or incomplete. Check the provider original.",
		);
	setMailFileHeaders(
		{
			filename: row.filename,
			mimeType: row.mimeType,
			size: row.content.byteLength,
		},
		response,
		preview,
	);
	response.send(Buffer.from(row.content));
}

export function setMailFileHeaders(
	row: { filename: string; mimeType: string | null; size: number },
	response: Response,
	preview: boolean,
) {
	const mime =
		row.mimeType &&
		/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(row.mimeType)
			? row.mimeType
			: "application/octet-stream";
	const inline = preview && PREVIEWABLE.test(mime);
	response.setHeader(
		"Content-Disposition",
		`${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.filename)}`,
	);
	response.setHeader("Content-Type", mime);
	response.setHeader("Content-Length", String(row.size));
	response.setHeader("Cache-Control", "private, no-store");
	response.setHeader("X-Content-Type-Options", "nosniff");
	response.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
}
