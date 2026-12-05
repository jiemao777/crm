import { posix } from "node:path";
import JSZip from "jszip";
import { SaxesParser } from "saxes";
import { normalizeSalesOrderDocumentPageBreakCounts } from "./sales-order-document-page-break-counts";
import { salesOrderPageBreakBoolean } from "./sales-order-document-row-breaks";
import type { SalesOrderDocumentStructureOperation } from "./sales-order-document-structure.contracts";
import { salesOrderDocumentShiftBoundary } from "./sales-order-document-structure-bindings";

export async function salesOrderDocumentSheetPaths(zip: JSZip) {
	const paths = new Map<string, string>();
	const relations = new Map<string, string>();
	for (const [path, visit] of [
		[
			"xl/_rels/workbook.xml.rels",
			(attributes: Record<string, string>) => {
				if (
					attributes.TargetMode === "External" ||
					!attributes.Id ||
					!attributes.Target
				)
					return;
				relations.set(
					attributes.Id,
					attributes.Target.startsWith("/")
						? attributes.Target.slice(1)
						: posix.normalize(posix.join("xl", attributes.Target)),
				);
			},
		],
		[
			"xl/workbook.xml",
			(attributes: Record<string, string>) => {
				const target = relations.get(attributes["r:id"] ?? "");
				if (
					attributes.name &&
					target?.startsWith("xl/worksheets/") &&
					target.endsWith(".xml")
				)
					paths.set(attributes.name, target);
			},
		],
	] as const) {
		const xml = await zip.file(path)?.async("string");
		if (!xml) throw new Error("Missing workbook page break relationships");
		const parser = new SaxesParser({ xmlns: false });
		parser.on("doctype", () => {
			throw new Error("Unsupported workbook declaration");
		});
		parser.on("opentag", (tag) => {
			const name = tag.name.split(":").at(-1);
			if (name === "Relationship" || name === "sheet") visit(tag.attributes);
		});
		parser.write(xml).close();
	}
	return paths;
}

export async function preserveSalesOrderDocumentColumnBreaks(
	output: JSZip,
	bytes: Buffer,
	operations: SalesOrderDocumentStructureOperation[] = [],
) {
	const source = await JSZip.loadAsync(bytes);
	const sourcePaths = await salesOrderDocumentSheetPaths(source);
	const outputPaths = await salesOrderDocumentSheetPaths(output);
	for (const [name, path] of sourcePaths) {
		const xml = await source.file(path)?.async("string");
		if (!xml) throw new Error("Missing worksheet page breaks");
		const entries: string[] = [];
		let active = false;
		const parser = new SaxesParser({ xmlns: false });
		parser.on("doctype", () => {
			throw new Error("Unsupported worksheet declaration");
		});
		parser.on("opentag", (tag) => {
			const local = tag.name.split(":").at(-1);
			if (local === "colBreaks") active = true;
			if (local !== "brk" || !active) return;
			const values = {
				id: Number(tag.attributes.id),
				min: Number(tag.attributes.min ?? 0),
				max: Number(tag.attributes.max ?? 1048575),
				man: salesOrderPageBreakBoolean(tag.attributes.man),
				pt: salesOrderPageBreakBoolean(tag.attributes.pt),
			};
			if (
				!Object.values(values).every(Number.isInteger) ||
				values.id < 0 ||
				values.id > 16383 ||
				values.min < 0 ||
				values.max < values.min ||
				values.max > 4294967295 ||
				![0, 1].includes(values.man) ||
				![0, 1].includes(values.pt) ||
				entries.length >= 10000
			)
				throw new Error("Invalid column page breaks");
			for (const operation of operations) {
				if (operation.sheet !== name) continue;
				if (operation.axis === "COLUMN")
					values.id = salesOrderDocumentShiftBoundary(values.id, operation);
				else if (!(values.min === 0 && values.max >= 1048575)) {
					values.min = salesOrderDocumentShiftBoundary(values.min, operation);
					values.max =
						salesOrderDocumentShiftBoundary(values.max + 1, operation) - 1;
				}
			}
			if (values.id > 16383)
				throw new Error("Column page break exceeds Excel bounds");
			if (values.max < values.min) return;
			entries.push(
				`<brk id="${values.id}" min="${values.min}" max="${values.max}" man="${values.man}" pt="${values.pt}"/>`,
			);
		});
		parser.on("closetag", (tag) => {
			if (tag.name.split(":").at(-1) === "colBreaks") active = false;
		});
		parser.write(xml).close();
		if (!entries.length) continue;
		const target = outputPaths.get(name);
		const rendered = target
			? await output.file(target)?.async("string")
			: undefined;
		if (!target || !rendered)
			throw new Error("Missing output worksheet page breaks");
		const manual = entries.filter((entry) => entry.includes('man="1"')).length;
		const block = `<colBreaks count="${entries.length}" manualBreakCount="${manual}">${entries.join("")}</colBreaks>`;
		const boundary =
			/<(?:drawing|legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b|<\/worksheet>/;
		if (!boundary.test(rendered)) throw new Error("Missing worksheet boundary");
		output.file(
			target,
			rendered.replace(boundary, (match) => `${block}${match}`),
		);
	}
	await normalizeSalesOrderDocumentPageBreakCounts(
		output,
		outputPaths.values(),
	);
}
