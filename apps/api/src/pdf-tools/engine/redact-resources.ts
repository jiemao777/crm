import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFName,
	type PDFObject,
	type PDFPage,
	PDFRawStream,
	PDFStream,
} from "pdf-lib";
import { PdfToolError } from "./errors";

function contentStreams(page: PDFPage) {
	const contents = page.node.Contents();
	if (contents instanceof PDFStream) return [contents];
	return (contents?.asArray() ?? [])
		.map((ref) => page.doc.context.lookup(ref))
		.filter((obj): obj is PDFStream => obj instanceof PDFStream);
}

function resourceNames(page: PDFPage) {
	const resources = page.node.Resources();
	if (!resources) return new Set<string>();
	const xobjects = resources.lookupMaybe(PDFName.of("XObject"), PDFDict);
	if (!xobjects) return new Set<string>();
	if (
		page.node.Annots()?.size() ||
		resources.lookupMaybe(PDFName.of("Pattern"), PDFDict)?.keys().length ||
		resources.lookupMaybe(PDFName.of("ExtGState"), PDFDict)?.keys().length
	)
		return null;
	const fonts = resources.lookupMaybe(PDFName.of("Font"), PDFDict);
	if (
		fonts?.values().some((ref) => {
			const font = page.doc.context.lookup(ref);
			return (
				font instanceof PDFDict &&
				font.get(PDFName.of("Subtype")) === PDFName.of("Type3")
			);
		})
	)
		return null;
	if (
		xobjects.values().some((ref) => {
			const obj = page.doc.context.lookup(ref);
			return (
				obj instanceof PDFStream &&
				obj.dict.get(PDFName.of("Subtype")) === PDFName.of("Form") &&
				!obj.dict.has(PDFName.Resources)
			);
		})
	)
		return null;
	const names = new Set<string>();
	for (const stream of contentStreams(page)) {
		if (!(stream instanceof PDFRawStream)) return null;
		try {
			const code = Buffer.from(decodePDFRawStream(stream).decode()).toString(
				"latin1",
			);
			for (const match of code
				.replaceAll("\0", " ")
				.matchAll(/\/([^\t\n\f\r ()<>[\]{}/%]+)/g)) {
				names.add(
					match[1]!.replace(/#([0-9a-f]{2})/gi, (_, hex: string) =>
						String.fromCharCode(parseInt(hex, 16)),
					),
				);
			}
		} catch {
			return null;
		}
	}
	return names;
}

function trimPageResources(page: PDFPage) {
	const resources = page.node.Resources();
	const xobjects = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
	if (!resources || !xobjects) return;
	const names = resourceNames(page);
	if (!names) return;
	const retained = xobjects.clone();
	for (const key of retained.keys()) {
		if (!names.has(key.decodeText())) retained.delete(key);
	}
	const dict = resources.clone();
	dict.set(PDFName.of("XObject"), retained);
	page.node.set(PDFName.Resources, dict);
}

export function protectRedactedResources(
	doc: PDFDocument,
	masked: ReadonlySet<number>,
) {
	const marker = PDFName.of(crypto.randomUUID());
	const visited = new Set<PDFObject>();
	const markImageOrForm = (ref: PDFObject) => {
		const stream = doc.context.lookup(ref);
		if (!(stream instanceof PDFStream) || visited.has(stream)) return;
		visited.add(stream);
		stream.dict.set(marker, PDFName.of("Private"));
		const nested = stream.dict
			.lookupMaybe(PDFName.Resources, PDFDict)
			?.lookupMaybe(PDFName.of("XObject"), PDFDict);
		for (const child of nested?.values() ?? []) markImageOrForm(child);
	};
	for (const [index, page] of doc.getPages().entries()) {
		trimPageResources(page);
		if (!masked.has(index)) continue;
		const objects = page.node
			.Resources()
			?.lookupMaybe(PDFName.of("XObject"), PDFDict);
		for (const ref of objects?.values() ?? []) markImageOrForm(ref);
		for (const stream of contentStreams(page)) {
			if (
				stream instanceof PDFRawStream &&
				/^[\sQq]*$/.test(
					Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1"),
				)
			)
				continue;
			stream.dict.set(marker, PDFName.of("Private"));
		}
		for (const ref of page.node.Annots()?.asArray() ?? []) {
			const annot = doc.context.lookup(ref);
			if (annot instanceof PDFDict) annot.set(marker, PDFName.of("Private"));
		}
	}
	return (output: PDFDocument) => {
		const seen = new Set<PDFObject>();
		const check = (obj: PDFObject) => {
			if (seen.has(obj)) return;
			seen.add(obj);
			const dict = obj instanceof PDFStream ? obj.dict : obj;
			if (dict instanceof PDFDict) {
				if (dict.has(marker)) throw new PdfToolError("REDACTION_UNAVAILABLE");
				for (const child of dict.values()) check(child);
			} else if (obj instanceof PDFArray) {
				for (const child of obj.asArray()) check(child);
			}
		};
		for (const [, obj] of output.context.enumerateIndirectObjects()) check(obj);
	};
}
