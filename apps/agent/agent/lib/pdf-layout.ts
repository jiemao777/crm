import { dbBoxes } from "./layout-db";
import { readLayoutModel } from "./layout-model-file";

async function openModel(dir: string) {
	const bytes = await readLayoutModel(dir);
	if (!bytes) return null;
	const ort = await import("onnxruntime-node");
	const session = await ort.InferenceSession.create(bytes, {
		executionProviders: ["cpu"],
		intraOpNumThreads: 3,
		interOpNumThreads: 1,
	});
	return { ort, session };
}
let loaded: ReturnType<typeof openModel> | undefined,
	loadedDir: string | undefined;
export function layoutModel(dir = process.env.PDF_LAYOUT_MODEL_DIR?.trim()) {
	if (!dir) return null;
	if (!loaded || loadedDir !== dir) {
		loadedDir = dir;
		loaded = openModel(dir).catch(() => null);
	}
	return loaded;
}

export async function detectLayout(
	gray: Uint8Array,
	width: number,
	height: number,
) {
	const model = await layoutModel();
	if (!model) return null;
	const scale = Math.min(1, 1280 / Math.max(width, height));
	const w = Math.max(32, Math.round((width * scale) / 32) * 32);
	const h = Math.max(32, Math.round((height * scale) / 32) * 32);
	const size = w * h,
		input = new Float32Array(3 * size);
	const means = [0.485, 0.456, 0.406],
		std = [0.229, 0.224, 0.225];
	const tables = means.map((mean, c) =>
		Float32Array.from({ length: 256 }, (_, i) => (i / 255 - mean) / std[c]!),
	);
	for (let y = 0; y < h; y++) {
		const sy = Math.min(height - 1, ((y + 0.5) * height) / h),
			row = Math.floor(sy) * width;
		for (let x = 0; x < w; x++) {
			const v =
					gray[row + Math.min(width - 1, Math.floor(((x + 0.5) * width) / w))]!,
				index = y * w + x;
			for (let c = 0; c < 3; c++) input[c * size + index] = tables[c]![v]!;
		}
	}
	const tensor = new model.ort.Tensor("float32", input, [1, 3, h, w]);
	const outputs = await model.session.run({
		[model.session.inputNames[0]!]: tensor,
	});
	const out = outputs[model.session.outputNames[0]!]!;
	try {
		const [, , oh, ow] = out.dims;
		if (
			!ow ||
			!oh ||
			!(out.data instanceof Float32Array) ||
			out.data.length !== ow * oh
		)
			return null;
		return dbBoxes(out.data, ow, oh).map((b) => ({
			x: (b.x * width) / ow,
			y: (b.y * height) / oh,
			width: (b.width * width) / ow,
			height: (b.height * height) / oh,
		}));
	} finally {
		tensor.dispose();
		for (const value of Object.values(outputs)) value.dispose();
	}
}

let busy = false;
export async function layoutRoute(request: Request) {
	const width = Number(request.headers.get("x-layout-width")),
		height = Number(request.headers.get("x-layout-height"));
	if (
		![width, height].every(
			(n) => Number.isSafeInteger(n) && n > 0 && n <= 1800,
		) ||
		Number(request.headers.get("content-length")) !== width * height
	)
		return new Response(null, { status: 400 });
	if (!(await layoutModel()) || busy)
		return new Response(null, { status: 503 });
	busy = true;
	try {
		const gray = new Uint8Array(await request.arrayBuffer());
		if (gray.length !== width * height)
			return new Response(null, { status: 400 });
		const boxes = await detectLayout(gray, width, height);
		return boxes ? Response.json(boxes) : new Response(null, { status: 503 });
	} catch {
		return new Response(null, { status: 503 });
	} finally {
		busy = false;
	}
}
