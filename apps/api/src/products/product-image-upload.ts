import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import busboy from "busboy";

const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export type ProductImageUploadLimits = {
	maxFullBytes: number;
	maxThumbBytes: number;
};

export async function receiveProductImageUpload(
	request: Readable,
	headers: Record<string, string | string[] | undefined>,
	limits: ProductImageUploadLimits,
	signal?: AbortSignal,
) {
	const parser = busboy({
		headers,
		defParamCharset: "utf8",
		limits: { files: 2, fields: 0, parts: 3 },
	});
	let full: Uint8Array | undefined;
	let thumb: Uint8Array | undefined;
	let failure: unknown;
	const transfers: Promise<void>[] = [];
	const collect = (
		field: "full" | "thumb",
		stream: Readable,
		maxBytes: number,
	) => {
		transfers.push(
			(async () => {
				const chunks: Buffer[] = [];
				let size = 0;
				for await (const chunk of stream) {
					const bytes = Buffer.from(chunk);
					size += bytes.length;
					if (size > maxBytes) throw new Error("Image exceeds upload limit");
					chunks.push(bytes);
				}
				if (size === 0) throw new Error("Image upload is empty");
				const value = new Uint8Array(Buffer.concat(chunks));
				if (field === "full") full = value;
				else thumb = value;
			})().catch((error: unknown) => {
				failure = error;
			}),
		);
	};
	parser.on("file", (field, stream, information) => {
		if (field !== "file" && field !== "thumb") {
			failure = new Error("Unexpected image upload field");
			stream.resume();
			return;
		}
		if (!allowedTypes.has(information.mimeType)) {
			failure = new Error("Unsupported image type");
			stream.resume();
			return;
		}
		stream.on("limit", () => {
			failure = new Error("Image exceeds upload limit");
		});
		collect(
			field === "file" ? "full" : "thumb",
			stream,
			field === "file" ? limits.maxFullBytes : limits.maxThumbBytes,
		);
	});
	parser.on("filesLimit", () => {
		failure = new Error("Upload at most one image and one thumbnail");
	});
	parser.on("fieldsLimit", () => {
		failure = new Error("Image upload fields are not accepted");
	});
	parser.on("partsLimit", () => {
		failure = new Error("Upload at most one image and one thumbnail");
	});
	await pipeline(request, parser, { signal });
	await Promise.all(transfers);
	if (failure) throw failure;
	if (!full) throw new Error("Image upload is missing");
	return { full, thumb };
}
