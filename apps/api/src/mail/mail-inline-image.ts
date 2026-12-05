import { BadRequestException } from "@nestjs/common";

export function decodeMailAsset(value: string): Buffer {
	const normalized = value.trim();
	if (
		!normalized ||
		normalized.length % 4 === 1 ||
		!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized) ||
		(normalized.includes("=") && !/=+$/.test(normalized))
	)
		throw new BadRequestException(
			"The attachment content is not valid base64.",
		);
	const content = Buffer.from(normalized, "base64");
	if (
		content.toString("base64").replace(/=+$/, "") !==
		normalized.replace(/=+$/, "")
	)
		throw new BadRequestException(
			"The attachment content is not valid base64.",
		);
	return content;
}

export function assertInlineImage(
	content: Uint8Array,
	mimeType: string | null | undefined,
) {
	const bytes = Buffer.from(content);
	const valid =
		mimeType === "image/png"
			? bytes.length >= 33 &&
				bytes
					.subarray(0, 8)
					.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
				bytes.toString("ascii", 12, 16) === "IHDR"
			: mimeType === "image/jpeg"
				? bytes.length >= 4 &&
					bytes[0] === 255 &&
					bytes[1] === 216 &&
					bytes.at(-2) === 255 &&
					bytes.at(-1) === 217
				: mimeType === "image/gif"
					? bytes.length >= 13 &&
						["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6))
					: mimeType === "image/webp"
						? bytes.length >= 20 &&
							bytes.toString("ascii", 0, 4) === "RIFF" &&
							bytes.toString("ascii", 8, 12) === "WEBP" &&
							bytes.readUInt32LE(4) + 8 === bytes.length
						: false;
	if (!valid)
		throw new BadRequestException(
			"Inline images must have matching PNG, JPEG, GIF or WebP content. SVG and remote images are not supported.",
		);
}
