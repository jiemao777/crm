import {
	PDFArray,
	PDFDict,
	type PDFDocument,
	PDFHexString,
	PDFName,
	PDFNull,
	PDFNumber,
	type PDFObject,
	PDFObjectCopier,
	type PDFPage,
	PDFRef,
	PDFStream,
	PDFString,
} from "pdf-lib";

function registerFields(
	doc: PDFDocument,
	source: PDFDocument,
	pages: PDFPage[],
) {
	const fieldNodes = new Set<PDFDict>();
	const roots = new Set<PDFRef>();
	for (const page of pages) {
		for (const annot of page.node.Annots()?.asArray() ?? []) {
			let ref = annot;
			let dict = doc.context.lookup(ref);
			if (
				!(dict instanceof PDFDict) ||
				dict.get(PDFName.of("Subtype")) !== PDFName.of("Widget")
			)
				continue;
			dict.set(PDFName.of("P"), page.ref);
			const visited = new Set<PDFObject>();
			while (dict instanceof PDFDict && !visited.has(dict)) {
				visited.add(dict);
				fieldNodes.add(dict);
				const parent = dict.get(PDFName.Parent);
				if (!parent) {
					if (ref instanceof PDFRef) roots.add(ref);
					break;
				}
				ref = parent;
				dict = doc.context.lookup(ref);
			}
		}
	}
	if (!roots.size) return;
	const form = doc.catalog.getOrCreateAcroForm();
	const original = source.catalog.AcroForm();
	const copier = PDFObjectCopier.for(source.context, doc.context);
	const defaults = original
		?.lookupMaybe(PDFName.of("DR"), PDFDict)
		?.lookupMaybe(PDFName.Font, PDFDict);
	const aliases = new Map<string, string>();
	if (defaults) {
		const resources =
			form.dict.lookupMaybe(PDFName.of("DR"), PDFDict) ?? doc.context.obj({});
		const fonts =
			resources.lookupMaybe(PDFName.Font, PDFDict) ?? doc.context.obj({});
		for (const [key, value] of defaults.entries()) {
			const dest = fonts.has(key) ? fonts.uniqueKey("FieldFont") : key;
			fonts.set(dest, copier.copy(value));
			aliases.set(key.toString(), dest.toString());
		}
		resources.set(PDFName.Font, fonts);
		form.dict.set(PDFName.of("DR"), resources);
	}
	const fields = form.normalizedEntries().Fields;
	const title = PDFName.of("T");
	const names = new Set(
		form.getFields().map(([field]) => field.getPartialName()),
	);
	for (const ref of roots) {
		const root = doc.context.lookup(ref, PDFDict);
		const name = root.lookupMaybe(title, PDFString, PDFHexString)?.decodeText();
		if (name) {
			let unique = name;
			for (let index = 2; names.has(unique); index++)
				unique = name + " (" + index + ")";
			if (unique !== name) root.set(title, PDFHexString.fromText(unique));
			names.add(unique);
		}
		for (const key of [PDFName.of("DA"), PDFName.of("Q")]) {
			const fallback = original?.get(key);
			if (!root.has(key) && fallback) root.set(key, copier.copy(fallback));
		}
		fields.push(ref);
	}
	for (const field of fieldNodes) {
		const key = PDFName.of("DA");
		const appearance = field.lookupMaybe(key, PDFString, PDFHexString);
		if (!appearance || !aliases.size) continue;
		const text = Buffer.from(appearance.asBytes()).toString("latin1");
		const mapped = text.replace(
			/\/[^\s/]+(?=\s+[+\d.-]+\s+Tf\b)/g,
			(name) => aliases.get(name) ?? name,
		);
		if (text !== mapped)
			field.set(
				key,
				PDFHexString.of(Buffer.from(mapped, "latin1").toString("hex")),
			);
	}
}

export async function copySelectedPages(
	target: PDFDocument,
	source: PDFDocument,
	indices: number[],
	replacements = new Map<number, PDFRef>(),
) {
	const pages = source.getPages();
	const included = new Set<PDFObject>();
	const parents = new Set<PDFDict>();
	for (const i of indices) {
		for (let child of pages[i]!.node.Annots()?.asArray() ?? []) {
			while (!included.has(child)) {
				included.add(child);
				const dict = source.context.lookup(child);
				if (!(dict instanceof PDFDict)) break;
				const parent = dict.get(PDFName.Parent);
				if (!parent) break;
				const field = source.context.lookup(parent);
				if (field instanceof PDFDict) parents.add(field);
				child = parent;
			}
		}
	}
	const kids = PDFName.of("Kids");
	const originalKids = new Map<PDFDict, PDFObject>();
	const marker = PDFName.of(crypto.randomUUID());
	const firstRef = target.context.largestObjectNumber;
	try {
		for (const parent of parents) {
			const list = parent.lookupMaybe(kids, PDFArray);
			if (!list) continue;
			originalKids.set(parent, parent.get(kids)!);
			parent.set(
				kids,
				source.context.obj(list.asArray().filter((ref) => included.has(ref))),
			);
		}
		for (const [i, page] of pages.entries()) {
			const placeholder = source.context.obj({});
			placeholder.set(marker, PDFNumber.of(i));
			source.context.assign(page.ref, placeholder);
		}
		const copies = await target.copyPages(source, indices);
		const destinations = new Map(replacements);
		for (const [n, index] of indices.entries())
			destinations.set(index, copies[n]!.ref);
		const created = target.context
			.enumerateIndirectObjects()
			.filter(([ref]) => ref.objectNumber > firstRef);
		const fix = (object: PDFObject): PDFObject => {
			if (object instanceof PDFRef) {
				const dict = target.context.lookup(object);
				const index =
					dict instanceof PDFDict && dict.lookupMaybe(marker, PDFNumber);
				return index ? (destinations.get(index.asNumber()) ?? PDFNull) : object;
			}
			const dict = object instanceof PDFStream ? object.dict : object;
			if (dict instanceof PDFDict) {
				for (const [key, value] of dict.entries()) dict.set(key, fix(value));
			} else if (dict instanceof PDFArray) {
				for (const [i, value] of dict.asArray().entries())
					dict.set(i, fix(value));
			}
			return object;
		};
		for (const [, object] of created) fix(object);
		for (const [ref, object] of created) {
			if (object instanceof PDFDict && object.has(marker))
				target.context.delete(ref);
		}
		registerFields(target, source, copies);
		return copies;
	} finally {
		for (const page of pages) source.context.assign(page.ref, page.node);
		for (const [parent, list] of originalKids) parent.set(kids, list);
	}
}
