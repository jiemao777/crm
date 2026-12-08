import { expect, test } from "bun:test";
import { recognizePages } from "../agent/lib/pdf-ocr";
import { openOcrPages } from "../agent/lib/pdf-ocr-render";
import { recognizeLines, visionModel } from "../agent/lib/pdf-ocr-model";

function textPdf() {
	const stream = "BT /F1 12 Tf 8 15 Td (Sample) Tj ET";
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
		"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 60] /Rotate 90 /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
		`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
	];
	let pdf = "%PDF-1.4\n";
	const offsets = [0];
	for (const [i, obj] of objects.entries()) {
		offsets.push(pdf.length);
		pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
	}
	const xref = pdf.length;
	pdf +=
		"xref\n0 6\n0000000000 65535 f \n" +
		offsets
			.slice(1)
			.map((n) => String(n).padStart(10, "0") + " 00000 n \n")
			.join("") +
		`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
	return new TextEncoder().encode(pdf);
}
test("the agent renderer skips an existing text layer and force renders the rotated PDF as JPEG", async () => {
	const document = await openOcrPages(textPdf());
	try {
		const signal = new AbortController().signal;
		expect(await document.render(0, false, signal)).toBeNull();
		const rendered = await document.render(0, true, signal);
		expect(rendered?.width).toBe(60);
		expect(rendered?.height).toBe(100);
		expect(rendered?.image.slice(0, 2)).toEqual(new Uint8Array([255, 216]));
	} finally {
		await document.close();
	}
});
const request = {
	fileId: "file",
	baseSha256: "a".repeat(64),
	start: 0,
	end: 1,
	force: false,
	acknowledgeSignatureLoss: false,
};
const image = { image: new Uint8Array([1]), width: 100, height: 200 };
const lines = [{ text: "中文", x: 10, y: 12, width: 60, height: 10 }];
const pages = { render: async () => image };
test("vision configuration requires a model and matching credentials", () => {
	expect(visionModel({})).toBeNull();
	expect(
		visionModel({ PDF_OCR_MODEL: "zai/vision", AI_GATEWAY_API_KEY: "fake" }),
	).toBeNull();
	expect(visionModel({ PDF_OCR_MODEL: "vendor/vision" })).toBeNull();
	expect(
		visionModel({
			PDF_OCR_MODEL: "zai/vision",
			ZAI_API_BASE_URL: "http://localhost:1",
			ZAI_API_KEY: "fake",
		})?.modelId,
	).toBe("vision");
});
test("the configured vision adapter sends a page image and rejects malformed structured output", async () => {
	const keys = ["PDF_OCR_MODEL", "ZAI_API_KEY", "ZAI_API_BASE_URL"] as const;
	const saved = keys.map((key) => process.env[key]);
	let malformed = false;
	const received: unknown[] = [];
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(request) {
			received.push(await request.json());
			return Response.json({
				id: "local",
				object: "chat.completion",
				created: 0,
				model: "vision",
				choices: [
					{
						index: 0,
						finish_reason: "stop",
						message: {
							role: "assistant",
							content: JSON.stringify(
								malformed ? { lines: [{ text: "broken" }] } : { lines },
							),
						},
					},
				],
			});
		},
	});
	try {
		process.env.PDF_OCR_MODEL = "zai/vision";
		process.env.ZAI_API_KEY = "local-fixture";
		process.env.ZAI_API_BASE_URL = server.url.origin + "/v1";
		const doc = await openOcrPages(textPdf());
		try {
			const signal = new AbortController().signal;
			const rendered = await doc.render(0, true, signal);
			if (!rendered) throw new Error("missing test page");
			expect(await recognizeLines(rendered, signal)).toEqual({ lines });
			expect(JSON.stringify(received[0])).toContain("data:image/jpeg;base64,");
			malformed = true;
			await expect(recognizeLines(rendered, signal)).rejects.toThrow(
				"OCR_INVALID_RESULT",
			);
		} finally {
			await doc.close();
		}
	} finally {
		await server.stop(true);
		for (const [i, key] of keys.entries()) {
			if (saved[i] === undefined) delete process.env[key];
			else process.env[key] = saved[i];
		}
	}
});
test("invalid model structure and off-page boxes fail the job", async () => {
	for (const output of [{ bogus: 1 }, { lines: [{ ...lines[0], x: 99 }] }]) {
		await expect(
			recognizePages(
				request,
				pages,
				async () => {},
				new AbortController().signal,
				async () => output as { lines: typeof lines },
			),
		).rejects.toThrow("OCR_INVALID_RESULT");
	}
});
test("cancel during recognition discards the page and prevents further model calls", async () => {
	const controller = new AbortController();
	let calls = 0;
	await expect(
		recognizePages(
			request,
			pages,
			async () => {},
			controller.signal,
			async () => {
				calls++;
				controller.abort();
				return { lines };
			},
		),
	).rejects.toThrow();
	expect(calls).toBe(1);
});
test("skipped pages advance progress without calling the model", async () => {
	const visited: number[] = [];
	let calls = 0;
	const result = await recognizePages(
		request,
		{ render: async (n) => (n === 0 ? null : image) },
		async (n) => {
			visited.push(n);
		},
		new AbortController().signal,
		async () => {
			calls++;
			return { lines };
		},
	);
	expect(visited).toEqual([0, 1]);
	expect(calls).toBe(1);
	expect(result).toEqual([
		{ page: 0, lines: [] },
		{ page: 1, lines },
	]);
});
