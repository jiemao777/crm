import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

export const modelName = "PP-OCRv5_mobile_det.onnx";
export const modelUrl =
	"https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/resolve/e6f4fa85f00e168c862bc462aebca69eef9b3d3d/inference.onnx";
export const modelSize = 4826518;
export const validModel = (bytes: Uint8Array) =>
	bytes.length === modelSize &&
	createHash("sha256").update(bytes).digest("hex") ===
		"a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d";

export async function readLayoutModel(dir: string) {
	const path = join(dir, modelName);
	if ((await stat(path)).size !== modelSize) return null;
	const bytes = await readFile(path);
	return validModel(bytes) ? bytes : null;
}
