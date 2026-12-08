import { dictionary, readLayoutModel, recognizer } from "./layout-model-file";
import { detectLayout } from "./pdf-layout";
import { ocrRenderer } from "./pdf-ocr-render";
import type { OcrImage } from "./pdf-ocr-model";

async function open(dir: string) {
	const [bytes, dict] = await Promise.all([
		readLayoutModel(dir, recognizer),
		readLayoutModel(dir, dictionary),
	]);
	if (!bytes || !dict) return null;
	const ort = await import("onnxruntime-node");
	const session = await ort.InferenceSession.create(bytes, {
		executionProviders: ["cpu"],
		intraOpNumThreads: 2,
		interOpNumThreads: 1,
	});
	return {
		ort,
		session,
		alphabet: ["", ...dict.toString("utf8").trimEnd().split(/\r?\n/), " "],
	};
}
let model: ReturnType<typeof open> | undefined, directory: string | undefined;
export function recognitionModel(
	dir = process.env.PDF_LAYOUT_MODEL_DIR?.trim(),
) {
	if (!dir) return null;
	if (directory !== dir || !model) {
		directory = dir;
		model = open(dir).catch(() => null);
	}
	return model;
}

export function decodeCtc(
	scores: Float32Array,
	classes: number,
	alphabet: string[],
) {
	if (classes !== alphabet.length || scores.length % classes)
		throw Error("OCR_INVALID_RESULT");
	let text = "",
		previous = -1,
		confidence = 0,
		count = 0;
	for (let start = 0; start < scores.length; start += classes) {
		let best = 0;
		for (let i = 1; i < classes; i++)
			if (scores[start + i]! > scores[start + best]!) best = i;
		if (best && best !== previous) {
			text += alphabet[best];
			confidence += scores[start + best]!;
			count++;
		}
		previous = best;
	}
	return count && confidence / count >= 0.5 ? text.trim().slice(0, 1000) : "";
}

export async function recognizeGray(
	gray: Uint8Array,
	width: number,
	height: number,
) {
	const runtime = await recognitionModel();
	if (!runtime) return null;
	const w = Math.max(8, Math.min(1600, Math.ceil((width * 48) / height)));
	const stride = Math.max(320, Math.ceil(w / 8) * 8),
		plane = 48 * stride;
	const input = new Float32Array(3 * plane);
	for (let y = 0; y < 48; y++)
		for (let x = 0; x < w; x++) {
			const pixel =
				gray[
					Math.min(height - 1, Math.floor(((y + 0.5) * height) / 48)) * width +
						Math.min(width - 1, Math.floor(((x + 0.5) * width) / w))
				]!;
			const v = pixel / 127.5 - 1,
				i = y * stride + x;
			input[i] = input[i + plane] = input[i + 2 * plane] = v;
		}
	const tensor = new runtime.ort.Tensor("float32", input, [1, 3, 48, stride]);
	try {
		const output = await runtime.session.run({
			[runtime.session.inputNames[0]!]: tensor,
		});
		try {
			const logits = output[runtime.session.outputNames[0]!]!;
			if (!(logits.data instanceof Float32Array))
				throw Error("OCR_INVALID_RESULT");
			return decodeCtc(logits.data, logits.dims[2]!, runtime.alphabet);
		} finally {
			for (const value of Object.values(output)) value.dispose();
		}
	} finally {
		tensor.dispose();
	}
}

let active = 0;
export async function recognizeLineRoute(request: Request) {
	const w = Number(request.headers.get("x-line-width")),
		h = Number(request.headers.get("x-line-height"));
	if (
		![w, h].every((n) => Number.isInteger(n) && n > 0 && n <= 4096) ||
		w * h > 1_000_000 ||
		Number(request.headers.get("content-length")) !== w * h
	)
		return new Response(null, { status: 400 });
	if (active >= 2) return new Response(null, { status: 503 });
	active++;
	try {
		const gray = new Uint8Array(await request.arrayBuffer());
		if (gray.length !== w * h) return new Response(null, { status: 400 });
		return Response.json({ text: await recognizeGray(gray, w, h) });
	} catch {
		return new Response(null, { status: 503 });
	} finally {
		active--;
	}
}

export async function recognizeLocalPage(input: OcrImage, signal: AbortSignal) {
	const renderer = await ocrRenderer();
	if (!renderer) throw Error("OCR_UNAVAILABLE");
	const image = await renderer.loadImage(Buffer.from(input.image));
	const { width, height } = image;
	const canvas = renderer.createCanvas(width, height);
	try {
		const context = canvas.getContext("2d");
		context.drawImage(image, 0, 0);
		const rgba = context.getImageData(0, 0, width, height).data;
		const gray = new Uint8Array(width * height);
		for (let i = 0; i < gray.length; i++)
			gray[i] =
				(77 * rgba[i * 4]! + 150 * rgba[i * 4 + 1]! + 29 * rgba[i * 4 + 2]!) >>
				8;
		const boxes = await detectLayout(gray, width, height);
		if (!boxes) throw Error("OCR_UNAVAILABLE");
		if (boxes.length > 400) throw Error("OCR_INVALID_RESULT");
		const lines = [];
		for (const box of boxes.sort((a, b) => a.y - b.y || a.x - b.x)) {
			signal.throwIfAborted();
			const x = Math.max(0, Math.floor(box.x)),
				y = Math.max(0, Math.floor(box.y));
			const w = Math.min(width - x, Math.ceil(box.width)),
				h = Math.min(height - y, Math.ceil(box.height));
			if (!w || !h) continue;
			const crop = new Uint8Array(w * h);
			for (let row = 0; row < h; row++)
				crop.set(
					gray.subarray((y + row) * width + x, (y + row) * width + x + w),
					row * w,
				);
			const text = await recognizeGray(crop, w, h);
			if (text === null) throw Error("OCR_UNAVAILABLE");
			if (text)
				lines.push({
					text,
					x: (x / width) * input.width,
					y: (y / height) * input.height,
					width: (w / width) * input.width,
					height: (h / height) * input.height,
				});
		}
		return { lines };
	} finally {
		canvas.width = canvas.height = 1;
	}
}
