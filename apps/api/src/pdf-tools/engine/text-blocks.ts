import { randomUUID } from "node:crypto";
import type { ObjectBox, PdfEditElement } from "@crm/db/pdf-tools-contracts";
import {
	PDFDict,
	PDFArray,
	PDFDocument,
	PDFName,
	PDFRawStream,
	decodePDFRawStream,
} from "pdf-lib";
import { contentOperations } from "./content-stream";
import { PdfToolError } from "./errors";
import { displayPoint, enclosingBox, pageGeometry } from "./geometry";
import { references } from "./page-images";
import { getRenderer, rendererOptions } from "./redact";

type Show = {
	start: number;
	end: number;
	color: string;
	safe: boolean;
	dependsOn?: number;
};
type Block = ObjectBox & {
	baseline: { x: number; y: number; angle: number };
	blockId: string;
	text: string;
	fontSize: number;
	color: string;
	fallback: boolean;
	shows: number[];
};
const showsText = new Set(["Tj", "TJ", "'", '"']);
const resets = new Set(["ET", "BT", "Tm", "Td", "TD", "T*"]);
function analyzeCode(code: string, prefix: string, shared: boolean) {
	const shows: Show[] = [];
	const chunks: string[] = [];
	let color = "#000000",
		offset = 0,
		pending: Show | undefined;
	const stack: string[] = [];
	const guarded = shared || /\/ActualText\b|\b(?:Tr|BDC)\b/.test(code);
	for (const op of contentOperations(code)) {
		const k = op.operator;
		if (resets.has(k)) pending = undefined;
		if (k === "q") stack.push(color);
		if (k === "Q") color = stack.pop() ?? "#000000";
		if (k === "rg" || k === "g" || k === "k") {
			const nums = op.operands.map((t) => Number(t.value));
			const rgb =
				k === "rg"
					? nums
					: k === "g"
						? Array(3).fill(nums[0])
						: nums.slice(0, 3).map((v) => 1 - Math.min(1, v + nums[3]!));
			color =
				"#" +
				rgb
					.map((v) =>
						Math.round(255 * Math.min(1, Math.max(0, v)))
							.toString(16)
							.padStart(2, "0"),
					)
					.join("");
		}
		if (!showsText.has(k)) continue;
		if (pending && k !== "'" && k !== '"') pending.dependsOn = shows.length;
		chunks.push(
			code.slice(offset, op.start),
			"/" + prefix + shows.length + " BMC ",
			code.slice(op.start, op.end),
			" EMC ",
		);
		offset = op.end;
		pending = {
			start: op.start,
			end: op.end,
			color,
			safe: !guarded && (k === "TJ" || k === "Tj"),
		};
		shows.push(pending);
		if (shows.length > 20_000) throw new PdfToolError("OBJECT_LIMIT");
	}
	chunks.push(code.slice(offset));
	return { shows, marked: chunks.join("") };
}

export async function textBlocks(doc: PDFDocument, index: number) {
	const page = doc.getPage(index),
		geometry = pageGeometry(page);
	const contents = page.node.Contents();
	const entries =
		contents instanceof PDFArray
			? contents.asArray()
			: contents
				? [contents]
				: [];
	let pos = 0;
	const parts = entries.map((entry) => {
		const stream = doc.context.lookup(entry);
		if (!(stream instanceof PDFRawStream))
			throw new PdfToolError("PDF_DAMAGED");
		const data = Buffer.from(decodePDFRawStream(stream).decode());
		const part = { stream, data, start: pos };
		pos += data.length + 1;
		return part;
	});
	const code = parts.map((p) => p.data.toString("latin1")).join("\n");
	const blocks: Block[] = [];
	const prefix = "Crm" + randomUUID().replaceAll("-", "") + "S";
	const counts = references(doc);
	const shared =
		doc.catalog.has(PDFName.of("StructTreeRoot")) ||
		(contents && (counts.get(contents) ?? 0) > 1) ||
		parts.some((p) => (counts.get(p.stream) ?? 0) > 1);
	const { shows, marked } = analyzeCode(code, prefix, !!shared);
	const xobjects = page.node
		.Resources()
		?.lookupMaybe(PDFName.of("XObject"), PDFDict);
	const forms = xobjects?.values().some((ref) => {
		const value = doc.context.lookup(ref);
		return (
			value instanceof PDFRawStream &&
			value.dict.get(PDFName.of("Subtype")) === PDFName.of("Form")
		);
	});
	if (shows.length || forms) {
		const runtime = await getRenderer();
		if (!runtime) throw new PdfToolError("REDACTION_UNAVAILABLE");
		const copy = await PDFDocument.create();
		const [one] = await copy.copyPages(doc, [index]);
		one!.node.set(
			PDFName.Contents,
			copy.context.register(
				copy.context.flateStream(Buffer.from(marked, "latin1")),
			),
		);
		copy.addPage(one!);
		const task = runtime.pdfjs.getDocument(rendererOptions(await copy.save()));
		try {
			const pdfPage = await (await task.promise).getPage(1);
			const { items, styles } = await pdfPage.getTextContent({
				includeMarkedContent: true,
			});
			const stack: (number | undefined)[] = [];
			let previousEnd: { x: number; y: number } | undefined;
			for (const item of items) {
				if (!("str" in item)) {
					if (item.type === "endMarkedContent") stack.pop();
					else {
						const tag = "tag" in item ? String(item.tag) : "";
						stack.push(
							tag.startsWith(prefix)
								? Number(tag.slice(prefix.length))
								: undefined,
						);
					}
					continue;
				}
				if (!item.str.trim()) continue;
				const [a, b, c, d, e, f] = item.transform as [
					number,
					number,
					number,
					number,
					number,
					number,
				];
				const len = Math.hypot(a, b),
					fontSize = Math.hypot(c, d);
				if (!len || !fontSize || !item.width) continue;
				const style = styles[item.fontName],
					ascent = style?.ascent ?? 0.8,
					descent = style?.descent ?? -0.2;
				const dx = (a / len) * item.width,
					dy = (b / len) * item.width;
				const point = (advance: number, height: number) =>
					displayPoint(
						geometry,
						e + advance * dx + height * c,
						f + advance * dy + height * d,
					);
				const box = enclosingBox([
					point(0, ascent),
					point(1, ascent),
					point(0, descent),
					point(1, descent),
				]);
				const n = stack.at(-1),
					op = n === undefined ? undefined : shows[n];
				const prev = blocks.at(-1);
				const size = Math.hypot(
					point(0, 1).x - point(0, 0).x,
					point(0, 1).y - point(0, 0).y,
				);
				const fallback = !op?.safe || !!style?.vertical;
				if (
					prev &&
					previousEnd &&
					prev.color === (op?.color ?? "#000000") &&
					prev.fallback === fallback &&
					Math.abs(prev.fontSize - size) < 0.1 &&
					Math.hypot(previousEnd.x - e, previousEnd.y - f) < fontSize * 0.55
				) {
					const gap = Math.hypot(previousEnd.x - e, previousEnd.y - f);
					prev.text += (gap > fontSize * 0.15 ? " " : "") + item.str;
					Object.assign(
						prev,
						enclosingBox([
							{ x: prev.x, y: prev.y },
							{ x: prev.x + prev.width, y: prev.y + prev.height },
							{ x: box.x, y: box.y },
							{ x: box.x + box.width, y: box.y + box.height },
						]),
					);
					if (n !== undefined && !prev.shows.includes(n)) prev.shows.push(n);
				} else
					blocks.push({
						...box,
						baseline: {
							...point(0, 0),
							angle:
								(Math.atan2(
									point(1, 0).y - point(0, 0).y,
									point(1, 0).x - point(0, 0).x,
								) *
									180) /
								Math.PI,
						},
						blockId: "text-" + blocks.length,
						text: item.str,
						fontSize: size,
						color: op?.color ?? "#000000",
						fallback,
						shows: n === undefined ? [] : [n],
					});
				previousEnd = item.hasEOL ? undefined : { x: e + dx, y: f + dy };
			}
		} finally {
			await task.destroy();
		}
	}
	const uses = new Map<number, number>();
	for (const block of blocks)
		for (const n of block.shows) uses.set(n, (uses.get(n) ?? 0) + 1);
	for (const block of blocks)
		block.fallback ||= block.shows.some(
			(n) =>
				uses.get(n)! > 1 ||
				(shows[n]!.dependsOn !== undefined &&
					!block.shows.includes(shows[n]!.dependsOn!)),
		);
	return { blocks, parts, shows };
}
export async function removeTextBlocks(
	doc: PDFDocument,
	edits: Extract<PdfEditElement, { kind: "removeText" }>[],
) {
	for (const page of new Set(edits.map((e) => e.page))) {
		if (page >= doc.getPageCount()) throw new PdfToolError("OBJECT_CHANGED");
		const { blocks, parts, shows } = await textBlocks(doc, page);
		const touched = new Set<(typeof parts)[number]>();
		for (const edit of edits.filter((e) => e.page === page)) {
			const block = blocks.find((b) => b.blockId === edit.blockId);
			if (
				!block ||
				block.fallback ||
				(["x", "y", "width", "height"] as const).some(
					(k) => Math.abs(block[k] - edit[k]) > 0.01,
				)
			)
				throw new PdfToolError("OBJECT_CHANGED");
			for (const n of block.shows) {
				const show = shows[n]!;
				for (const p of parts) {
					const start = Math.max(0, show.start - p.start),
						end = Math.min(p.data.length, show.end - p.start);
					if (end <= start) continue;
					p.data.fill(32, start, end);
					touched.add(p);
				}
			}
		}
		for (const p of touched) {
			const ref = doc.context.getObjectRef(p.stream);
			if (!ref) throw new PdfToolError("OBJECT_CHANGED");
			doc.context.assign(ref, doc.context.flateStream(p.data));
		}
	}
}
