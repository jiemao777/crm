import { PDF_EDIT_MAX_IMAGE_BYTES } from "@crm/db/pdf-tools-contracts";
import { imageBytes, type ImageAsset } from "./editor-state";
import type { Box } from "./geometry";

export function imageDimensions(width: number, height: number, maxEdge = 2000) {
	const ratio = Math.min(1, maxEdge / Math.max(width, height));
	return {
		width: Math.max(1, Math.round(width * ratio)),
		height: Math.max(1, Math.round(height * ratio)),
	};
}

export function inkBounds(
	pixels: Uint8ClampedArray,
	width: number,
	height: number,
): Box | null {
	let left = width,
		right = -1,
		top = height,
		bottom = -1;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!pixels[(y * width + x) * 4 + 3]) continue;
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
	}
	return right < left
		? null
		: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

function encode(
	source: CanvasImageSource,
	crop: Box,
	type: "image/png" | "image/jpeg",
): ImageAsset {
	const canvas = document.createElement("canvas");
	let size = imageDimensions(crop.width, crop.height);
	for (;;) {
		canvas.width = size.width;
		canvas.height = size.height;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("canvas");
		context.drawImage(
			source,
			crop.x,
			crop.y,
			crop.width,
			crop.height,
			0,
			0,
			size.width,
			size.height,
		);
		const dataUrl = canvas.toDataURL(type, 0.85);
		if (!dataUrl.startsWith(`data:${type};base64,`)) throw new Error("encode");
		if (imageBytes(dataUrl) <= PDF_EDIT_MAX_IMAGE_BYTES)
			return { ...size, dataUrl };
		size = imageDimensions(
			size.width,
			size.height,
			Math.max(1, Math.floor(Math.max(size.width, size.height) * 0.75)),
		);
	}
}

export function signatureAsset(canvas: HTMLCanvasElement) {
	const context = canvas.getContext("2d");
	if (!context) return null;
	const bounds = inkBounds(
		context.getImageData(0, 0, canvas.width, canvas.height).data,
		canvas.width,
		canvas.height,
	);
	return bounds ? encode(canvas, bounds, "image/png") : null;
}

export async function uploadAsset(file: File, signature: boolean) {
	if (file.type !== "image/png" && file.type !== "image/jpeg")
		throw new Error("format");
	const bitmap = await createImageBitmap(file);
	try {
		return encode(
			bitmap,
			{ x: 0, y: 0, width: bitmap.width, height: bitmap.height },
			signature ? "image/png" : file.type,
		);
	} finally {
		bitmap.close();
	}
}
