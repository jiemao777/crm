import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

export const detector = {
	name: "PP-OCRv5_mobile_det.onnx",
	size: 4826518,
	sha256: "a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d",
	url: "https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_det_onnx/resolve/e6f4fa85f00e168c862bc462aebca69eef9b3d3d/inference.onnx",
};
export const recognizer = {
	name: "PP-OCRv5_mobile_rec.onnx",
	size: 16534782,
	sha256: "da72dc72ca4dc220df0dfde68c1dedc31c58d3e76a25871122e5056227d50092",
	url: "https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/resolve/ed152b8b495f84de93cda5709d768548a9127622/inference.onnx",
};
export const dictionary = {
	name: "ppocrv5_dict.txt",
	size: 74012,
	sha256: "d1979e9f794c464c0d2e0b70a7fe14dd978e9dc644c0e71f14158cdf8342af1b",
	url: "https://raw.githubusercontent.com/PaddlePaddle/PaddleOCR/a38c087bcb2579f9ccc2068aea02ec893b1c2311/ppocr/utils/dict/ppocrv5_dict.txt",
};
export const modelName = detector.name,
	modelSize = detector.size;
export function validModel(bytes: Uint8Array, file: typeof detector) {
	return (
		bytes.length === file.size &&
		createHash("sha256").update(bytes).digest("hex") === file.sha256
	);
}
export async function readLayoutModel(dir: string, file = detector) {
	const path = join(dir, file.name);
	if ((await stat(path)).size !== file.size) return null;
	const bytes = await readFile(path);
	return validModel(bytes, file) ? bytes : null;
}
