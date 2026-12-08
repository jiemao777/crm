import {
	decodePDFRawStream,
	PDFArray,
	PDFBool,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	PDFRawStream,
} from "pdf-lib";
import { PdfToolError } from "./errors";
import { Phase3EngineError } from "./export-images";
import { openPdf } from "./inspect";
import { inventory } from "./page-images";

export type CompressPdfLevel = "low" | "medium" | "high";

export type CompressPdfOptions = {
	level: CompressPdfLevel;
};

export type CompressPdfResult = {
	bytes: Uint8Array;
	originalBytes: number;
	compressedBytes: number;
	savedBytes: number;
	imagesReencoded: number;
};

type Preset = {
	maxDpi: number;
	maxEdge: number;
	quality: number;
};

const PRESETS: Record<CompressPdfLevel, Preset> = {
	low: { maxDpi: 200, maxEdge: 2200, quality: 82 },
	medium: { maxDpi: 150, maxEdge: 1600, quality: 70 },
	high: { maxDpi: 110, maxEdge: 1200, quality: 55 },
};

type Display = { width: number; height: number };

function imageSize(stream: PDFRawStream) {
	const width = stream.dict
		.lookupMaybe(PDFName.of("Width"), PDFNumber)
		?.asNumber();
	const height = stream.dict
		.lookupMaybe(PDFName.of("Height"), PDFNumber)
		?.asNumber();
	if (
		width === undefined ||
		height === undefined ||
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		width <= 0 ||
		height <= 0
	)
		return null;
	return { width, height };
}

function targetSize(
	width: number,
	height: number,
	display: Display | undefined,
	preset: Preset,
) {
	let scale = Math.min(1, preset.maxEdge / Math.max(width, height));
	if (display && display.width > 0 && display.height > 0) {
		const dpi = preset.maxDpi / 72;
		scale = Math.min(
			scale,
			(dpi * display.width) / width,
			(dpi * display.height) / height,
		);
	}
	return {
		width: Math.max(1, Math.floor(width * scale)),
		height: Math.max(1, Math.floor(height * scale)),
	};
}

function flateImage(
	doc: PDFDocument,
	stream: PDFRawStream,
	width: number,
	height: number,
	colorSpace: string,
) {
	const params = stream.dict.lookup(PDFName.of("DecodeParms"));
	const predictors: unknown[] = [];
	const collect = (value: unknown) => {
		if (value instanceof PDFDict) {
			const predictor = value.lookup(PDFName.of("Predictor"));
			if (predictor) predictors.push(predictor);
		} else predictors.push(value);
	};
	if (params instanceof PDFArray)
		for (const value of params.asArray()) collect(doc.context.lookup(value));
	else if (params) collect(params);
	if (
		predictors.some(
			(value) => !(value instanceof PDFNumber) || value.asNumber() > 1,
		)
	)
		return null;
	let decoded: Uint8Array;
	try {
		decoded = decodePDFRawStream(stream).decode();
	} catch {
		return null;
	}
	const components = colorSpace === "DeviceRGB" ? 3 : 1;
	const expected = width * height * components;
	if (decoded.length < expected) return null;
	const rgba = new Uint8ClampedArray(width * height * 4);
	for (let i = 0, j = 0; i < expected; i += components, j += 4) {
		const value = decoded[i] ?? 0;
		rgba[j] = value;
		rgba[j + 1] = components === 3 ? (decoded[i + 1] ?? value) : value;
		rgba[j + 2] = components === 3 ? (decoded[i + 2] ?? value) : value;
		rgba[j + 3] = 255;
	}
	return rgba;
}

function displayMap(doc: PDFDocument) {
	const displays = new Map<PDFRawStream, Display>();
	try {
		for (const drawings of inventory(doc))
			for (const drawing of drawings) {
				if (!drawing.target) continue;
				const current = displays.get(drawing.target) ?? {
					width: 0,
					height: 0,
				};
				current.width = Math.max(current.width, drawing.width);
				current.height = Math.max(current.height, drawing.height);
				displays.set(drawing.target, current);
			}
	} catch {
		return displays;
	}
	return displays;
}

export async function compressPdf(
	bytes: Uint8Array,
	options: CompressPdfOptions,
): Promise<CompressPdfResult> {
	const preset = PRESETS[options.level];
	if (!preset) throw new Phase3EngineError("INVALID_OPTIONS", "压缩级别无效");
	if (!bytes.length) throw new Phase3EngineError("PDF_DAMAGED", "PDF 文件为空");
	let canvas: typeof import("@napi-rs/canvas") | undefined;
	try {
		canvas = await import("@napi-rs/canvas");
	} catch {
		throw new Phase3EngineError("COMPRESSION_UNAVAILABLE", "压缩引擎不可用");
	}
	const { createCanvas, loadImage, ImageData } = canvas;
	let doc: PDFDocument;
	try {
		doc = (await openPdf(bytes)).doc;
	} catch (error) {
		if (error instanceof PdfToolError)
			throw new Phase3EngineError(
				error.code === "PDF_ENCRYPTED" ? "PDF_ENCRYPTED" : "PDF_DAMAGED",
				error.code === "PDF_ENCRYPTED" ? "PDF 文件已加密" : "无法读取 PDF 文件",
			);
		throw new Phase3EngineError("PDF_DAMAGED", "无法读取 PDF 文件");
	}
	const displays = displayMap(doc);
	const seen = new Set<PDFRawStream>();
	let imagesReencoded = 0;
	for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
		if (!(object instanceof PDFRawStream)) continue;
		const stream = object;
		if (seen.has(stream)) continue;
		seen.add(stream);
		if (stream.dict.get(PDFName.of("Subtype")) !== PDFName.of("Image"))
			continue;
		if (
			stream.dict.has(PDFName.of("SMask")) ||
			stream.dict.has(PDFName.of("Mask")) ||
			stream.dict.has(PDFName.of("Decode"))
		)
			continue;
		const mask = stream.dict.lookup(PDFName.of("ImageMask"));
		if (mask instanceof PDFBool && mask.asBoolean()) continue;
		const size = imageSize(stream);
		if (!size) continue;
		const bits = stream.dict.lookupMaybe(
			PDFName.of("BitsPerComponent"),
			PDFNumber,
		);
		if (bits?.asNumber() !== 8) continue;
		const colorSpaceObject = stream.dict.lookup(PDFName.of("ColorSpace"));
		if (!(colorSpaceObject instanceof PDFName)) continue;
		const colorSpace = colorSpaceObject.asString().slice(1);
		if (colorSpace !== "DeviceRGB" && colorSpace !== "DeviceGray") continue;
		const filter = stream.dict.lookup(PDFName.of("Filter"));
		const jpeg = filter === PDFName.of("DCTDecode");
		if (!jpeg && filter !== undefined && filter !== PDFName.of("FlateDecode"))
			continue;
		let source: Awaited<ReturnType<typeof loadImage>> | undefined;
		let rgba: Uint8ClampedArray | null = null;
		if (jpeg) {
			try {
				source = await loadImage(Buffer.from(stream.contents));
			} catch {
				continue;
			}
		} else {
			rgba = flateImage(doc, stream, size.width, size.height, colorSpace);
			if (!rgba) continue;
		}
		const sourceWidth = source?.width ?? size.width;
		const sourceHeight = source?.height ?? size.height;
		if (sourceWidth <= 0 || sourceHeight <= 0) continue;
		const target = targetSize(
			sourceWidth,
			sourceHeight,
			displays.get(stream),
			preset,
		);
		let encoded: Uint8Array;
		try {
			const targetCanvas = createCanvas(target.width, target.height);
			try {
				const context = targetCanvas.getContext("2d");
				context.fillStyle = "#ffffff";
				context.fillRect(0, 0, target.width, target.height);
				if (source) {
					context.drawImage(source, 0, 0, target.width, target.height);
				} else if (rgba) {
					const sourceCanvas = createCanvas(sourceWidth, sourceHeight);
					try {
						sourceCanvas
							.getContext("2d")
							.putImageData(
								new ImageData(rgba, sourceWidth, sourceHeight),
								0,
								0,
							);
						context.drawImage(sourceCanvas, 0, 0, target.width, target.height);
					} finally {
						sourceCanvas.width = 1;
						sourceCanvas.height = 1;
					}
				}
				encoded = Uint8Array.from(
					await targetCanvas.encode("jpeg", preset.quality),
				);
			} finally {
				targetCanvas.width = 1;
				targetCanvas.height = 1;
			}
		} catch {
			continue;
		}
		if (encoded.length >= stream.contents.length) continue;
		const replacement = doc.context.stream(encoded, {
			Type: "XObject",
			Subtype: "Image",
			Width: target.width,
			Height: target.height,
			ColorSpace: colorSpace,
			BitsPerComponent: 8,
			Filter: "DCTDecode",
		});
		doc.context.assign(ref, replacement);
		imagesReencoded += 1;
	}
	let output: Uint8Array;
	try {
		output = await doc.save({ useObjectStreams: true });
	} catch {
		throw new Phase3EngineError("COMPRESSION_FAILED", "PDF 压缩失败");
	}
	if (output.length >= bytes.length)
		return {
			bytes,
			originalBytes: bytes.length,
			compressedBytes: bytes.length,
			savedBytes: 0,
			imagesReencoded: 0,
		};
	return {
		bytes: output,
		originalBytes: bytes.length,
		compressedBytes: output.length,
		savedBytes: bytes.length - output.length,
		imagesReencoded,
	};
}
