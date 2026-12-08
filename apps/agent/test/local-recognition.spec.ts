import { expect, test } from "bun:test";
import {
	decodeCtc,
	recognitionModel,
	recognizeLineRoute,
} from "../agent/lib/local-recognition";

test("CTC removes repeated predictions and blanks, allowing repeated Chinese characters separated by blanks", () => {
	const alphabet = ["", "中", "A", "，"],
		labels = [0, 1, 1, 0, 1, 2, 2, 3];
	const scores = Float32Array.from(
		labels.flatMap((l) => alphabet.map((_, i) => (i === l ? 0.98 : 0.005))),
	);
	expect(decodeCtc(scores, 4, alphabet)).toBe("中中A，");
	expect(decodeCtc(new Float32Array([0.32, 0.35, 0.33, 0]), 4, alphabet)).toBe(
		"",
	);
	expect(() => decodeCtc(scores, 3, alphabet)).toThrow("OCR_INVALID_RESULT");
});
test("a missing recognition directory disables the capability and malformed line crops are rejected", async () => {
	expect(await recognitionModel("")).toBeNull();
	const request = new Request("http://localhost", {
		method: "POST",
		body: "xx",
		headers: {
			"x-line-width": "1000",
			"x-line-height": "2000",
			"content-length": "2",
		},
	});
	expect((await recognizeLineRoute(request)).status).toBe(400);
});
