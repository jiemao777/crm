import JSZip from "jszip";
import { SaxesParser } from "saxes";
import { salesOrderPageBreakBoolean } from "./sales-order-document-row-breaks";

export async function normalizeSalesOrderDocumentPageBreakCounts(
	output: JSZip,
	paths: Iterable<string>,
) {
	for (const path of paths) {
		const xml = await output.file(path)?.async("string");
		if (!xml) throw new Error("Missing worksheet page break counts");
		const counts = new Map<string, { count: number; manual: number }>();
		let active: string | undefined;
		const parser = new SaxesParser({ xmlns: false });
		parser.on("doctype", () => {
			throw new Error("Unsupported worksheet declaration");
		});
		parser.on("opentag", (tag) => {
			const local = tag.name.split(":").at(-1);
			if (local === "rowBreaks" || local === "colBreaks") {
				if (counts.has(local))
					throw new Error("Duplicate page break collection");
				active = local;
				counts.set(local, { count: 0, manual: 0 });
			}
			if (local !== "brk" || !active) return;
			const count = counts.get(active);
			if (!count) throw new Error("Invalid page break collection");
			count.count++;
			count.manual += salesOrderPageBreakBoolean(tag.attributes.man);
		});
		parser.on("closetag", (tag) => {
			if (tag.name.split(":").at(-1) === active) active = undefined;
		});
		parser.write(xml).close();
		let updated = xml;
		for (const [name, count] of counts) {
			updated = updated.replace(new RegExp(`<${name}\\b[^>]*>`), (opening) => {
				const cleaned = opening.replace(
					/\s+(?:count|manualBreakCount)="[^"]*"/g,
					"",
				);
				return cleaned.replace(
					/\/?>(?=$)/,
					(closing) =>
						` count="${count.count}" manualBreakCount="${count.manual}"${closing}`,
				);
			});
		}
		if (updated !== xml) output.file(path, updated);
	}
}
