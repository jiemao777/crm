import { posix } from "node:path";
import type ExcelJS from "exceljs";
import JSZip from "jszip";
import { SaxesParser, type SaxesTagPlain } from "saxes";

export function salesOrderPageBreakBoolean(value: string | undefined) {
	if (value === undefined || value === "false" || value === "0") return 0;
	if (value === "true" || value === "1") return 1;
	throw new Error("Invalid worksheet page break flag");
}

function parse(xml: string, visit: (tag: SaxesTagPlain) => void) {
	const parser = new SaxesParser({ xmlns: false });
	parser.on("doctype", () => {
		throw new Error("Unsupported workbook XML declaration");
	});
	parser.on("opentag", visit);
	parser.write(xml).close();
}

export async function restoreSalesOrderDocumentRowBreaks(
	workbook: ExcelJS.Workbook,
	bytes: Buffer,
) {
	const zip = await JSZip.loadAsync(bytes);
	const relationships = new Map<string, string>();
	const sheets: { name: string; relation: string }[] = [];
	const relationshipsXml = await zip
		.file("xl/_rels/workbook.xml.rels")
		?.async("string");
	const workbookXml = await zip.file("xl/workbook.xml")?.async("string");
	if (!relationshipsXml || !workbookXml)
		throw new Error("Missing workbook relationships");
	parse(relationshipsXml, (tag) => {
		if (
			tag.name.split(":").at(-1) === "Relationship" &&
			tag.attributes.TargetMode !== "External"
		) {
			const target = tag.attributes.Target;
			if (target && tag.attributes.Id)
				relationships.set(
					tag.attributes.Id,
					target.startsWith("/")
						? target.slice(1)
						: posix.normalize(posix.join("xl", target)),
				);
		}
	});
	parse(workbookXml, (tag) => {
		if (
			tag.name.split(":").at(-1) === "sheet" &&
			tag.attributes.name &&
			tag.attributes["r:id"]
		)
			sheets.push({
				name: tag.attributes.name,
				relation: tag.attributes["r:id"],
			});
	});
	for (const item of sheets) {
		const path = relationships.get(item.relation);
		if (!path?.startsWith("xl/worksheets/") || !path.endsWith(".xml")) continue;
		const xml = await zip.file(path)?.async("string");
		const sheet = workbook.getWorksheet(item.name);
		if (!xml || !sheet) throw new Error("Missing worksheet for page breaks");
		const breaks: {
			id: number;
			min: number;
			max: number;
			man: number;
			pt?: number;
		}[] = [];
		let rowBreaks = false;
		const parser = new SaxesParser({ xmlns: false });
		parser.on("doctype", () => {
			throw new Error("Unsupported worksheet XML declaration");
		});
		parser.on("opentag", (tag) => {
			const name = tag.name.split(":").at(-1);
			if (name === "rowBreaks") rowBreaks = true;
			if (name !== "brk" || !rowBreaks) return;
			const entry = {
				id: Number(tag.attributes.id),
				min: Number(tag.attributes.min ?? 0),
				max: Number(tag.attributes.max ?? 16383),
				man: salesOrderPageBreakBoolean(tag.attributes.man),
				...(tag.attributes.pt !== undefined
					? { pt: salesOrderPageBreakBoolean(tag.attributes.pt) }
					: {}),
			};
			if (
				!Object.values(entry).every(Number.isInteger) ||
				entry.id < 0 ||
				entry.id > 1048575 ||
				entry.min < 0 ||
				entry.max > 4294967295 ||
				entry.max < entry.min ||
				![0, 1].includes(entry.man) ||
				breaks.length >= 10000
			)
				throw new Error("Invalid worksheet page breaks");
			breaks.push(entry);
		});
		parser.on("closetag", (tag) => {
			if (tag.name.split(":").at(-1) === "rowBreaks") rowBreaks = false;
		});
		parser.write(xml).close();
		Reflect.set(sheet, "rowBreaks", breaks);
	}
}
