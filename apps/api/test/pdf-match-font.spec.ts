import { createRequire } from "node:module";
import fontkit from "@pdf-lib/fontkit";
import subsetFont from "subset-font";
import {
	PDFDocument,
	PDFName,
	PDFDict,
	StandardFonts,
	degrees,
	beginText,
	endText,
	setCharacterSpacing,
	rgb,
} from "pdf-lib";
import { applyPdfEdits, pageObjects } from "../src/pdf-tools/engine";
import { textBlocks } from "../src/pdf-tools/engine/text-blocks";
import { matchFontPaths } from "./fixtures/pdf-tools/match-font-sample";
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { scanFont } from "../src/pdf-tools/engine/scan-font";
import { classifyFont } from "../src/pdf-tools/engine/source-font";
import { pdfFontRuns } from "@crm/db/pdf-tools-contracts";

const base = readFileSync(matchFontPaths.PDF_EDITOR_CJK_FONT_PATH);
const options = {
	fontBytes: base,
	maxPages: 8,
	acknowledgeSignatureLoss: false,
};
const overlay = {
	kind: "text",
	id: "new",
	page: 0,
	x: 10,
	y: 16,
	width: 220,
	height: 40,
	fontSize: 14,
	baseline: { x: 0, y: 18, angle: 0 },
	text: "合同 A25",
	color: "#27374b",
	fontFamily: "auto",
	detectedFamily: "serif",
	bold: false,
	letterSpacing: 1,
} as const;
async function withFonts(fn: () => Promise<void>) {
	const before = { ...process.env };
	Object.assign(process.env, matchFontPaths);
	try {
		await fn();
	} finally {
		for (const k of Object.keys(matchFontPaths))
			if (before[k] === undefined) delete process.env[k];
			else process.env[k] = before[k];
	}
}
async function paintedFonts(bytes: Uint8Array, page = 0) {
	const doc = await PDFDocument.load(bytes),
		{ blocks } = await textBlocks(doc, page);
	const fonts = doc
		.getPage(page)
		.node.Resources()!
		.lookup(PDFName.Font, PDFDict);
	return blocks.map((b) => ({
		...b,
		name: fonts
			.lookup(PDFName.of(b.resourceKey!), PDFDict)
			.lookup(PDFName.of("BaseFont"), PDFName)
			.decodeText(),
	}));
}
test("真实 Times 字体保留颜色、字号、字距和四向基线，保存后中西文可提取", () =>
	withFonts(async () => {
		const doc = await PDFDocument.create();
		const original = await doc.embedFont(StandardFonts.TimesRomanBold);
		for (const angle of [0, 90, 180, 270]) {
			const page = doc.addPage([250, 300]);
			page.setRotation(degrees(angle));
			page.pushOperators(beginText(), setCharacterSpacing(1.25), endText());
			page.drawText("Invoice", {
				x: 25,
				y: 150,
				font: original,
				size: 16,
				color: rgb(0.2, 0.4, 0.6),
			});
		}
		const bytes = await doc.save();
		const elements = [];
		const starts = [];
		for (let i = 0; i < 4; i++) {
			const row = (await pageObjects(bytes, i)).find((b) => b.kind === "text")!;
			expect(row).toMatchObject({
				fontFamily: "serif",
				bold: true,
				color: "#336699",
				fontSize: 16,
				letterSpacing: 1.25,
			});
			const { x, y, width, height, baseline } = row;
			starts.push(baseline);
			elements.push(
				{
					kind: "removeText" as const,
					blockId: row.blockId,
					id: "remove" + i,
					page: i,
					x,
					y,
					width,
					height,
				},
				{
					...overlay,
					id: "edit" + i,
					replaces: "remove" + i,
					page: i,
					x,
					y,
					width,
					height,
					baseline: {
						x: baseline.x - x,
						y: baseline.y - y,
						angle: baseline.angle,
					},
					fontSize: 16,
					bold: true,
					letterSpacing: row.letterSpacing,
				},
			);
		}
		const output = await applyPdfEdits(
			bytes,
			{ version: 1, elements },
			options,
		);
		for (let i = 0; i < 4; i++) {
			const blocks = await paintedFonts(output, i);
			expect(blocks.map((b) => b.text.trim()).join("")).toBe("合同A25");
			expect(blocks.map((b) => b.name)).toEqual([
				"NotoSerifSC-Bold",
				"Tinos-Bold",
			]);
			for (const k of ["x", "y", "angle"] as const)
				expect(blocks[0]!.baseline[k]).toBeCloseTo(starts[i]![k], 3);
			expect(blocks[1]!.letterSpacing).toBeCloseTo(1.25, 4);
			expect(blocks[0]!.sourceFont).toBeUndefined();
		}
	}));
test("完整字体覆盖全部新字时复用，子集和缺字回退到匹配字体", () =>
	withFonts(async () => {
		const full = readFileSync(
			createRequire(import.meta.url).resolve(
				"pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf",
			),
		);
		for (const subset of [false, true]) {
			const doc = await PDFDocument.create();
			doc.registerFontkit(fontkit);
			const bytesToEmbed = subset
				? await subsetFont(full, "OriginalRevised 25", {
						targetFormat: "truetype",
					})
				: full;
			const font = await doc.embedFont(bytesToEmbed, {
				subset: false,
				customName: subset ? "ABCDEF+LiberationSans" : "LiberationSans",
			});
			doc
				.addPage([300, 300])
				.drawText("Original", { font, size: 12, x: 10, y: 100 });
			const bytes = await doc.save();
			const row = (await pageObjects(bytes, 0)).find((o) => o.kind === "text")!;
			expect(!!row.sourceFont).toBe(!subset);
			for (const text of ["Revised 25", "合同 A25"]) {
				const output = await applyPdfEdits(
					bytes,
					{
						version: 1,
						elements: [
							{
								...overlay,
								detectedFamily: "sans",
								sourceFont: row.sourceFont,
								text,
							},
						],
					},
					options,
				);
				const blocks = (await paintedFonts(output)).slice(1);
				if (text.startsWith("合同"))
					expect(blocks.map((b) => b.name)).toEqual([
						"NotoSansSC-Regular",
						"Arimo-Regular",
					]);
				else
					expect(blocks[0]!.name).toBe(
						subset ? "Arimo-Regular" : fontkit.create(full).postscriptName!,
					);
			}
		}
	}));
test("可选字体缺失时，预览和保存共用基础黑体", () =>
	withFonts(async () => {
		const doc = await PDFDocument.create();
		doc.addPage([240, 300]);
		process.env.PDF_EDITOR_CJK_SERIF_FONT_PATH = join(
			import.meta.dir,
			"missing.ttf",
		);
		delete process.env.PDF_EDITOR_LATIN_SERIF_FONT_PATH;
		const { editorFace } = await import("../src/pdf-tools/engine/font");
		for (const key of ["cjk-serif", "latin-serif"])
			expect((await editorFace(key, base, false)).bytes).toBe(base);
		const output = await applyPdfEdits(
			await doc.save(),
			{ version: 1, elements: [overlay] },
			options,
		);
		const blocks = await paintedFonts(output);
		expect(blocks.every((b) => b.name === "NotoSansSC-Regular")).toBe(true);
		expect(
			blocks
				.map((b) => b.text.trim())
				.join("")
				.replaceAll(" ", ""),
		).toBe("合同A25");
	}));
const png = PNG.sync.read(
	readFileSync(
		join(import.meta.dir, "fixtures/pdf-tools/match-fonts/lines.png"),
	),
);
const raster = { ...png, channels: 4 };
for (const [index, label] of ["宋体", "黑体", "Tinos", "Arimo"].entries())
	for (const [weight, bold] of [false, true].entries())
		for (const [k, size] of [24, 36, 48].entries()) {
			test(label + " " + (bold ? "粗体" : "常规") + " " + size, () => {
				const style = scanFont(
					raster,
					{
						x: 0,
						y: ((index * 2 + weight) * 3 + k) * 68,
						width: 750,
						height: 68,
					},
					1,
				);
				expect(style.fontFamily).toBe(index % 2 ? "sans" : "serif");
				expect(style.bold).toBe(bold);
				expect(Math.abs(style.fontSize - size)).toBeLessThan(size * 0.12);
				for (const [i, expected] of [39, 55, 75].entries())
					expect(
						Math.abs(
							parseInt(style.color.slice(1 + i * 2, 3 + i * 2), 16) - expected,
						),
					).toBeLessThan(4);
			});
		}
test("字体名、描述符及中西文分段", () => {
	for (const name of [
		"SimSun",
		"宋体",
		"Song",
		"MingLiU",
		"Serif",
		"TimesNewRoman",
	])
		expect(classifyFont(name).fontFamily).toBe("serif");
	for (const name of [
		"SimHei",
		"黑体",
		"YaHei",
		"Arial",
		"Helvetica",
		"SansSerif",
	])
		expect(classifyFont(name).fontFamily).toBe("sans");
	for (const name of ["Bold", "Black", "Heavy", "粗"])
		expect(classifyFont(name).bold).toBe(true);
	expect(classifyFont("Unknown", 2, 700)).toEqual({
		fontFamily: "serif",
		bold: true,
	});
	expect(classifyFont("Unknown", 0, 0, 130).bold).toBe(true);
	expect(pdfFontRuns("合同 No.25，￥")).toEqual([
		{ text: "合同", latin: false },
		{ text: " No.25", latin: true },
		{ text: "，￥", latin: false },
	]);
});
