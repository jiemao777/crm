import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pdfEditDocument } from "@crm/db/pdf-tools-contracts";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument } from "pdf-lib";
import { applyPdfEdits } from "../src/pdf-tools/engine";

async function fixture() {
	const doc = await PDFDocument.create();
	const canvas = createCanvas(1654, 2339);
	const ctx = canvas.getContext("2d");
	for (let i = 0; i < 30; i++) {
		ctx.fillStyle = "#faf8f2";
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = "#20232a";
		ctx.font = "24px sans-serif";
		for (let line = 0; line < 44; line++) {
			ctx.fillText(
				"Scanned invoice   " +
					(i + 1) +
					"     " +
					(line + 1) +
					"     Quantity    12     Amount    36.00",
				85,
				100 + line * 47,
			);
		}
		ctx.fillStyle = "#995544";
		ctx.fillRect(1100, 165, 260, 75);
		const image = await doc.embedJpg(
			Uint8Array.from(await canvas.encode("jpeg", 85)),
		);
		doc
			.addPage([595.28, 841.89])
			.drawImage(image, { x: 0, y: 0, width: 595.28, height: 841.89 });
	}
	return doc.save();
}

async function measure(path: string) {
	const input = await readFile(path);
	const fontBytes = await readFile(
		join(
			import.meta.dir,
			"../test/fixtures/pdf-tools/NotoSansSC-test-subset.ttf",
		),
	);
	const edits = pdfEditDocument.parse({
		version: 1,
		elements: [0, 14, 29].map((page) => ({
			id: String(page),
			page,
			kind: "redact",
			x: 390,
			y: 50,
			width: 110,
			height: 55,
		})),
	});
	const baselineRSS = process.memoryUsage().rss;
	const start = performance.now();
	const output = await applyPdfEdits(input, edits, {
		fontBytes,
		maxPages: 2000,
		acknowledgeSignatureLoss: false,
		redactDpi: 200,
	});
	const elapsedMs = performance.now() - start;
	const peakRSS = process.resourceUsage().maxRSS * 1024;
	if ((await PDFDocument.load(output)).getPageCount() !== 30)
		throw new Error("Unexpected output page count");
	console.log(
		JSON.stringify({
			elapsedMs,
			baselineRSS,
			peakRSS,
			inputBytes: input.length,
			outputBytes: output.length,
		}),
	);
}

if (process.argv[2]) {
	await measure(process.argv[2]);
} else {
	const dir = await mkdtemp(join(tmpdir(), "pdf-redaction-bench-"));
	try {
		const path = join(dir, "scan.pdf");
		await writeFile(path, await fixture());
		for (let run = 0; run < 3; run++) {
			const child = Bun.spawn([process.execPath, import.meta.path, path], {
				stdout: "inherit",
				stderr: "inherit",
			});
			if ((await child.exited) !== 0) throw new Error("Benchmark failed");
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
