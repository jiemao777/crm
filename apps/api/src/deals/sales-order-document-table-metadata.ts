import JSZip from "jszip";
import { SaxesParser } from "saxes";

async function tables(archive: JSZip) {
	const result = new Map<
		string,
		{
			path: string;
			xml: string;
			id: string;
			ref: string;
			openingStart: number;
			openingEnd: number;
		}
	>();
	for (const [path, file] of Object.entries(archive.files)) {
		if (!/^xl\/tables\/[^/]+\.xml$/.test(path) || file.dir) continue;
		const xml = await file.async("string");
		let root: Record<string, string> | undefined;
		let openingStart = 0;
		let openingEnd = 0;
		const parser = new SaxesParser({ xmlns: false });
		parser.on("doctype", () => {
			throw new Error("Unsupported table declaration");
		});
		parser.on("opentag", (tag) => {
			if (!root) {
				if (tag.name !== "table") throw new Error("Invalid table root");
				root = { ...tag.attributes };
				openingEnd = parser.position;
				openingStart = xml.lastIndexOf("<", openingEnd - 1);
			}
		});
		parser.write(xml).close();
		if (
			!root?.name ||
			!root.ref ||
			!root.id ||
			!/^\d+$/.test(root.id) ||
			result.has(root.name)
		)
			throw new Error("Invalid table metadata");
		result.set(root.name, {
			path,
			xml,
			id: root.id,
			ref: root.ref,
			openingStart,
			openingEnd,
		});
	}
	return result;
}

export async function preserveSalesOrderDocumentTableMetadata(
	output: JSZip,
	bytes: Buffer,
) {
	const source = await tables(await JSZip.loadAsync(bytes));
	const rendered = await tables(output);
	if (source.size !== rendered.size) throw new Error("Table metadata mismatch");
	for (const [name, input] of source) {
		const target = rendered.get(name);
		if (!target || target.ref !== input.ref)
			throw new Error("Table range changed unexpectedly");
		const opening = input.xml
			.slice(input.openingStart, input.openingEnd)
			.replace(/\s+id\s*=\s*(?:"[^"]*"|'[^']*')/, ` id="${target.id}"`);
		const xml =
			input.xml.slice(0, input.openingStart) +
			opening +
			input.xml.slice(input.openingEnd);
		output.file(target.path, xml);
	}
}
