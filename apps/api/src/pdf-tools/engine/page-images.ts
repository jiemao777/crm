import { createHash } from "node:crypto";
import type { PdfEditElement } from "@crm/db/pdf-tools-contracts";
import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFName,
	PDFNumber,
	type PDFObject,
	PDFRawStream,
	PDFStream,
} from "pdf-lib";
import { contentOperations } from "./content-stream";
import { PdfToolError } from "./errors";
import {
	displayPoint,
	enclosingBox,
	pageGeometry,
	type Matrix,
} from "./geometry";
import { openPdf } from "./inspect";

type Removal = Extract<PdfEditElement, { kind: "removeImage" }>;
type Reason = "shared" | "nested" | "inline";
type Part = { stream: PDFRawStream; start: number; end: number };
type Drawing = {
	imageId: string;
	x: number;
	y: number;
	width: number;
	height: number;
	coversPage: boolean;
	target?: PDFRawStream;
	dictionary?: PDFDict;
	key?: PDFName;
	parts: Part[];
	start: number;
	end: number;
	forms: PDFRawStream[];
	reason?: Reason;
};

const identity: Matrix = [1, 0, 0, 1, 0, 0];
function multiply(
	[a, b, c, d, e, f]: Matrix,
	[g, h, i, j, k, l]: Matrix,
): Matrix {
	return [
		a * g + c * h,
		b * g + d * h,
		a * i + c * j,
		b * i + d * j,
		a * k + c * l + e,
		b * k + d * l + f,
	];
}

function children(object: PDFObject) {
	const dict = object instanceof PDFStream ? object.dict : object;
	return dict instanceof PDFDict
		? dict.values()
		: dict instanceof PDFArray
			? dict.asArray()
			: [];
}

function references(doc: PDFDocument) {
	const counts = new Map<PDFObject, number>();
	const seen = new Set<PDFObject>();
	function visit(object: PDFObject) {
		if (seen.has(object)) return;
		seen.add(object);
		for (const child of children(object)) {
			const value = doc.context.lookup(child);
			if (!value) continue;
			counts.set(value, (counts.get(value) ?? 0) + 1);
			visit(value);
		}
	}
	for (const [, object] of doc.context.enumerateIndirectObjects())
		visit(object);
	return counts;
}

function coveredArea(
	points: { x: number; y: number }[],
	width: number,
	height: number,
) {
	for (const [axis, limit, sign] of [
		["x", 0, 1],
		["y", 0, 1],
		["x", width, -1],
		["y", height, -1],
	] as const) {
		const clipped: typeof points = [];
		for (const [i, p] of points.entries()) {
			const q = points[(i + 1) % points.length]!;
			const a = (p[axis] - limit) * sign,
				b = (q[axis] - limit) * sign;
			if (a >= 0) clipped.push(p);
			if (a < 0 !== b < 0) {
				const t = a / (a - b);
				clipped.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
			}
		}
		points = clipped;
	}
	return (
		Math.abs(
			points.reduce((sum, p, i) => {
				const q = points[(i + 1) % points.length]!;
				return sum + p.x * q.y - p.y * q.x;
			}, 0),
		) / 2
	);
}

function inventory(doc: PDFDocument) {
	const counts = references(doc);
	const uses = new Map<PDFRawStream, number>();
	const count = (s: PDFRawStream) => uses.set(s, (uses.get(s) ?? 0) + 1);
	const multiple = (s: PDFObject | undefined) =>
		!!s && (counts.get(s) ?? 0) > 1;
	const decoded = new Map<PDFRawStream, string>();
	let operations = 0;
	const pages = doc.getPages().map((page, pageIndex) => {
		const geometry = pageGeometry(page);
		const drawings: Drawing[] = [];
		function walk(
			streams: PDFRawStream[],
			resources: PDFDict | undefined,
			matrix: Matrix,
			path: string,
			forms: PDFRawStream[],
			sharedContainer: boolean,
		) {
			const stack: Matrix[] = [];
			const dictionary = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
			let offset = 0;
			const parts: Part[] = [];
			const code = streams
				.map((stream) => {
					let data = decoded.get(stream);
					if (data === undefined) {
						data = Buffer.from(decodePDFRawStream(stream).decode()).toString(
							"latin1",
						);
						decoded.set(stream, data);
					}
					count(stream);
					parts.push({ stream, start: offset, end: offset + data.length });
					offset += data.length + 1;
					return data;
				})
				.join("\n");
			for (const op of contentOperations(code)) {
				if (++operations > 5_000_000) throw new PdfToolError("PDF_DAMAGED");
				if (op.operator === "q") stack.push(matrix);
				else if (op.operator === "Q") matrix = stack.pop() ?? identity;
				else if (op.operator === "cm") {
					const values = op.operands.map((t) => Number(t.value));
					if (values.length !== 6 || !values.every(Number.isFinite))
						throw new PdfToolError("PDF_DAMAGED");
					matrix = multiply(matrix, values as Matrix);
				} else if (op.operator === "Do" || op.operator === "BI") {
					const name = op.operands.at(-1)?.value;
					const key = name?.startsWith("/")
						? PDFName.of(name.slice(1))
						: undefined;
					const target = key ? dictionary?.lookup(key) : undefined;
					const object = target instanceof PDFRawStream ? target : undefined;
					const kind = object?.dict.get(PDFName.of("Subtype"));
					const location = path + "/" + op.start;
					const sharedResources = multiple(resources) || multiple(dictionary);
					if (object && kind === PDFName.of("Form")) {
						if (forms.includes(object) || forms.length >= 64)
							throw new PdfToolError("PDF_DAMAGED");
						const m = object.dict
							.lookupMaybe(PDFName.of("Matrix"), PDFArray)
							?.asArray()
							.map((v) => doc.context.lookup(v, PDFNumber).asNumber());
						if (m && m.length !== 6) throw new PdfToolError("PDF_DAMAGED");
						walk(
							[object],
							object.dict.lookupMaybe(PDFName.Resources, PDFDict) ?? resources,
							multiply(matrix, (m as Matrix) ?? identity),
							location,
							[...forms, object],
							sharedContainer || sharedResources,
						);
					} else if (op.operator === "BI" || kind === PDFName.of("Image")) {
						if (object) count(object);
						const [a, b, c, d, e, f] = matrix;
						const points = [
							[0, 0],
							[1, 0],
							[1, 1],
							[0, 1],
						].map(([x, y]) =>
							displayPoint(geometry, a * x! + c * y! + e, b * x! + d * y! + f),
						);
						drawings.push({
							imageId: createHash("sha256").update(location).digest("hex"),
							...enclosingBox(points),
							coversPage:
								coveredArea(points, geometry.width, geometry.height) >=
								geometry.width * geometry.height * 0.8,
							dictionary,
							key,
							target: object,
							parts: parts.filter((p) => p.end > op.start && p.start < op.end),
							start: op.start,
							end: op.end,
							forms,
							reason: !op.certain
								? "inline"
								: sharedContainer || (object && sharedResources)
									? forms.length
										? "nested"
										: "shared"
									: undefined,
						});
					}
				}
			}
		}
		const contents = page.node.Contents();
		const entries =
			contents instanceof PDFArray
				? contents.asArray()
				: contents
					? [contents]
					: [];
		walk(
			entries.map((v) => {
				const stream = doc.context.lookup(v);
				if (!(stream instanceof PDFRawStream))
					throw new PdfToolError("PDF_DAMAGED");
				return stream;
			}),
			page.node.Resources(),
			identity,
			String(pageIndex),
			[],
			multiple(contents),
		);
		return drawings;
	});
	const shared = (s: PDFRawStream) => multiple(s) || (uses.get(s) ?? 0) > 1;
	for (const drawings of pages)
		for (const d of drawings) {
			if (d.forms.some(shared)) d.reason = "nested";
			else if (
				(d.target && shared(d.target)) ||
				d.parts.some((p) => shared(p.stream))
			)
				d.reason = "shared";
		}
	return pages;
}

export async function pageImages(bytes: Uint8Array) {
	const { doc } = await openPdf(bytes);
	return {
		pages: inventory(doc).map((drawings, page) => ({
			page,
			images: drawings.map(
				({ imageId, x, y, width, height, coversPage, reason }) => ({
					imageId,
					x,
					y,
					width,
					height,
					coversPage,
					deletable: !reason,
					...(reason && { reason }),
				}),
			),
		})),
	};
}

export function removeImages(doc: PDFDocument, removals: Removal[]) {
	const pages = inventory(doc);
	const ranges = new Map<PDFRawStream, Map<number, number>>();
	const removed = new Set<PDFObject>();
	for (const removal of removals) {
		const drawing = pages[removal.page]?.find(
			(d) => d.imageId === removal.imageId,
		);
		if (
			!drawing ||
			(["x", "y", "width", "height"] as const).some(
				(k) => Math.abs(drawing[k] - removal[k]) > 2,
			)
		)
			throw new PdfToolError("IMAGE_NOT_FOUND");
		if (drawing.reason) throw new PdfToolError("IMAGE_SHARED_CONTENT");
		for (const part of drawing.parts) {
			const offsets = ranges.get(part.stream) ?? new Map<number, number>();
			offsets.set(
				Math.max(0, drawing.start - part.start),
				Math.min(drawing.end, part.end) - part.start,
			);
			ranges.set(part.stream, offsets);
		}
		if (drawing.target && drawing.key && drawing.dictionary) {
			drawing.dictionary.delete(drawing.key);
			removed.add(drawing.target);
		}
	}
	for (const [stream, offsets] of ranges) {
		const data = Buffer.from(decodePDFRawStream(stream).decode());
		let start = 0;
		const chunks: Buffer[] = [];
		for (const [lo, hi] of [...offsets].sort(([a], [b]) => a - b)) {
			chunks.push(data.subarray(start, lo), Buffer.from(" "));
			start = hi;
		}
		chunks.push(data.subarray(start));
		const replacement = doc.context.flateStream(Buffer.concat(chunks));
		for (const [k, v] of stream.dict.entries())
			if (!["/Length", "/Filter", "/DecodeParms", "/DL"].includes(k.toString()))
				replacement.dict.set(k, v);
		const ref = doc.context.getObjectRef(stream);
		if (!ref) throw new PdfToolError("PDF_DAMAGED");
		doc.context.assign(ref, replacement);
	}
	const counts = references(doc);
	for (const object of removed) {
		if (counts.get(object)) continue;
		const ref = doc.context.getObjectRef(object);
		if (ref) doc.context.delete(ref);
		for (const child of children(object)) {
			const value = doc.context.lookup(child);
			if (!value) continue;
			const remaining = (counts.get(value) ?? 1) - 1;
			counts.set(value, remaining);
			if (!remaining) removed.add(value);
		}
	}
}
