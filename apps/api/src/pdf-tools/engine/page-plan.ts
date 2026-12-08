import {
	PDF_PAGE_PLAN_MAX_PAGES,
	type PdfToolPagePlan,
	type PdfToolSplitInput,
} from "@crm/db/pdf-tools-contracts";
import {
	concatTransformationMatrix,
	degrees,
	PDFArray,
	PDFDocument,
	PDFName,
	type PDFPage,
	popGraphicsState,
	pushGraphicsState,
	StandardFonts,
} from "pdf-lib";
import { color } from "./apply-edits";
import { copySelectedPages } from "./copy-pages";
import { PdfToolError } from "./errors";
import { embedTextFont } from "./font";
import { pageGeometry } from "./geometry";
import { openPdf } from "./inspect";

async function openSource(bytes: Uint8Array, acknowledged: boolean) {
	const { doc, inspection } = await openPdf(bytes);
	if (inspection.signed && !acknowledged) throw new PdfToolError("PDF_SIGNED");
	return doc;
}

function numberLabel(
	settings: NonNullable<PdfToolPagePlan["pageNumbers"]>,
	index: number,
	total: number,
) {
	const n = settings.startAt + index;
	switch (settings.format) {
		case "n":
			return String(n);
		case "n_of_total":
			return n + " / " + total;
		case "chinese_n_of_total":
			return "第 " + n + " 页 / 共 " + total + " 页";
	}
}

async function decorate(
	doc: PDFDocument,
	plan: PdfToolPagePlan,
	fontBytes: Uint8Array | null,
) {
	const { watermark, pageNumbers } = plan;
	if (!watermark && !pageNumbers) return;
	const pages = doc.getPages();
	const labels = pageNumbers
		? pages.map((_, i) => numberLabel(pageNumbers, i, pages.length))
		: [];
	const lines = watermark?.text.replace(/\r\n?/g, "\n").split("\n") ?? [];
	const text = lines.join("") + labels.join("");
	const font = await (async () => {
		if (/^[\x20-\x7e]*$/.test(text))
			return doc.embedFont(StandardFonts.Helvetica);
		if (!fontBytes) throw new PdfToolError("PDF_EDITING_UNAVAILABLE");
		return (await embedTextFont(doc, fontBytes, text)).font;
	})();
	for (const [i, page] of pages.entries()) {
		const { width, height, matrix } = pageGeometry(page);
		const contents = page.node.Contents();
		if (contents instanceof PDFArray)
			page.node.set(PDFName.Contents, contents.clone());
		page.pushOperators(
			pushGraphicsState(),
			concatTransformationMatrix(...matrix),
		);
		if (watermark) {
			const { angle, fontSize, opacity } = watermark;
			const radians = (angle * Math.PI) / 180;
			const ascent = font.heightAtSize(fontSize, { descender: false });
			const center = ascent - font.heightAtSize(fontSize) / 2;
			for (const [lineIndex, line] of lines.entries()) {
				const dx = font.widthOfTextAtSize(line, fontSize) / 2;
				const dy =
					center + (lineIndex - (lines.length - 1) / 2) * fontSize * 1.25;
				page.drawText(line, {
					x: width / 2 - dx * Math.cos(radians) + dy * Math.sin(radians),
					y: height / 2 - dx * Math.sin(radians) - dy * Math.cos(radians),
					rotate: degrees(angle),
					font,
					size: fontSize,
					color: color(watermark.color),
					opacity,
				});
			}
		}
		if (pageNumbers) {
			const { fontSize, position } = pageNumbers;
			const label = labels[i]!;
			const remaining = width - font.widthOfTextAtSize(label, fontSize);
			page.drawText(label, {
				x: position === "bottom-center" ? remaining / 2 : remaining - 12,
				y:
					position === "top-right"
						? height - 12 - font.heightAtSize(fontSize, { descender: false })
						: 12,
				font,
				size: fontSize,
			});
		}
		page.pushOperators(popGraphicsState());
	}
}
const saveOptions = { useObjectStreams: true, updateFieldAppearances: false };

export async function organizePdf(
	bytes: Iterable<Uint8Array> | AsyncIterable<Uint8Array>,
	plan: PdfToolPagePlan,
	fontBytes: Uint8Array | null,
) {
	if (!plan.pages.length || plan.pages.length > PDF_PAGE_PLAN_MAX_PAGES)
		throw new PdfToolError("PAGE_PLAN_INVALID");
	const target = await PDFDocument.create();
	const selections = plan.sources.map(() => new Map<number, number[]>());
	for (const [i, entry] of plan.pages.entries()) {
		if (entry.type === "blank") continue;
		const selected = selections[entry.source];
		if (!selected) throw new PdfToolError("PAGE_PLAN_INVALID");
		const positions = selected.get(entry.page) ?? [];
		positions.push(i);
		selected.set(entry.page, positions);
	}
	const copies = new Map<number, PDFPage>();
	let sourceIndex = 0;
	for await (const data of bytes) {
		const doc = await openSource(data, plan.acknowledgeSignatureLoss);
		const selected = selections[sourceIndex++];
		if (!selected) throw new PdfToolError("PAGE_PLAN_INVALID");
		const batches: { index: number; position: number }[][] = [];
		for (const [index, positions] of selected) {
			if (index < 0 || index >= doc.getPageCount())
				throw new PdfToolError("PAGE_PLAN_INVALID");
			for (const [k, position] of positions.entries()) {
				batches[k] ??= [];
				batches[k].push({ index, position });
			}
		}
		for (const batch of batches) {
			const pages = await copySelectedPages(
				target,
				doc,
				batch.map((p) => p.index),
			);
			for (const [i, p] of batch.entries()) copies.set(p.position, pages[i]!);
		}
	}
	if (sourceIndex !== plan.sources.length)
		throw new PdfToolError("PAGE_PLAN_INVALID");
	for (const [i, entry] of plan.pages.entries()) {
		if (entry.type === "blank") target.addPage([entry.width, entry.height]);
		else {
			const page = target.addPage(copies.get(i)!);
			page.setRotation(
				degrees(
					(((page.getRotation().angle + entry.rotate) % 360) + 360) % 360,
				),
			);
		}
	}
	await decorate(target, plan, fontBytes);
	return target.save(saveOptions);
}

export async function* splitPdf(
	bytes: Uint8Array,
	ranges: PdfToolSplitInput["ranges"],
) {
	const source = await openSource(bytes, false);
	for (const { start, end } of ranges) {
		if (
			start < 0 ||
			start > end ||
			end >= source.getPageCount() ||
			end - start + 1 > PDF_PAGE_PLAN_MAX_PAGES
		)
			throw new PdfToolError("PAGE_PLAN_INVALID");
	}
	for (const { start, end } of ranges) {
		const part = await PDFDocument.create();
		const indices = Array.from(
			{ length: end - start + 1 },
			(_, i) => start + i,
		);
		for (const page of await copySelectedPages(part, source, indices))
			part.addPage(page);
		yield await part.save(saveOptions);
	}
}
