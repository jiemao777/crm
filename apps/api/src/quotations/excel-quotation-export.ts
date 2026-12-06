import { createHash } from "node:crypto";
import { posix } from "node:path";
import { Prisma } from "@crm/db";
import { UnprocessableEntityException } from "@nestjs/common";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import { utils } from "xlsx";
import { parseExcelQuotation } from "./excel-quotation";
import {
	columnFields,
	type ExcelItem,
	type Mapping,
} from "./excel-quotation.contracts";

const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const rel =
	"http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const xml = new XMLSerializer();
function unsupported(reason: string): never {
	throw new UnprocessableEntityException(`${reason}，请改用 PDF 或正文报价表`);
}
type ExportItem = Omit<ExcelItem, "sheetName" | "rowIndex"> & {
	location: { sheetName: string; rowIndex: number } | null;
};
export type ExportQuote = {
	items: ExportItem[];
	currency: string;
	incoterm: string | null;
	quotationDate: string | null;
	number: string | null;
	mapping?: Mapping;
	unsupportedTerms?: boolean;
};
async function part(zip: JSZip, path: string) {
	const value = await zip.file(path)?.async("string");
	if (!value || /<!DOCTYPE/i.test(value)) unsupported("工作簿结构不受支持");
	return new DOMParser().parseFromString(value, "application/xml");
}
async function objects(zip: JSZip) {
	const parts = Object.keys(zip.files)
		.filter(
			(n) =>
				/^(xl\/(media|drawings|charts)\/|xl\/worksheets\/_rels\/)/.test(n) &&
				!zip.files[n]?.dir,
		)
		.sort();
	return Promise.all(
		parts.map(async (n) => {
			const entry = zip.file(n);
			if (!entry) unsupported("工作簿结构不受支持");
			const bytes = await entry.async("nodebuffer");
			if (
				n.startsWith("xl/drawings/") &&
				(/\.vml$/i.test(n) ||
					/<(?:\w+:)?(?:sp|grpSp|graphicFrame|cxnSp|contentPart)\b/.test(
						bytes.toString("utf8"),
					))
			)
				unsupported("模板含文本框、图表或其他不支持回填的绘图对象");
			return `${n}:${createHash("sha256").update(bytes).digest("hex")}`;
		}),
	);
}
const descendants = (parent: Element | Document, tag: string) =>
	Array.from(parent.getElementsByTagNameNS(ns, tag));
function reset(
	cell: Element,
	doc: Document,
	value: string | null,
	number: boolean,
	formulaResult = false,
) {
	const formula = descendants(cell, "f")[0];
	if (formula && !formulaResult) unsupported("目标单元格包含原有公式");
	for (const node of Array.from(cell.childNodes)) {
		if (node !== formula) cell.removeChild(node);
	}
	cell.removeAttribute("t");
	if (value === null || value === "") return;
	if (number) {
		const v = doc.createElementNS(ns, "v");
		v.appendChild(doc.createTextNode(value));
		cell.appendChild(v);
		return;
	}
	cell.setAttribute("t", "inlineStr");
	const inline = doc.createElementNS(ns, "is"),
		t = doc.createElementNS(ns, "t");
	t.setAttribute("xml:space", "preserve");
	t.appendChild(doc.createTextNode(value));
	inline.appendChild(t);
	cell.appendChild(inline);
}
export async function exportExcelQuotation(
	name: string,
	bytes: Buffer,
	quote: ExportQuote,
) {
	if (!/\.xlsx$/i.test(name)) unsupported("旧版 .xls 不支持原样回填");
	if (quote.unsupportedTerms) unsupported("修改的贸易字段没有可验证的模板坐标");
	const parsed = await parseExcelQuotation(name, bytes, quote.mapping);
	if (parsed.unreconciledTotals.length)
		unsupported("模板合计与明细金额无法核对");
	const zip = await JSZip.loadAsync(bytes);
	const before = await objects(zip);
	const workbook = await part(zip, "xl/workbook.xml");
	const links = await part(zip, "xl/_rels/workbook.xml.rels");
	const perRow = new Map(
		quote.items
			.filter(
				(x): x is typeof x & { location: NonNullable<typeof x.location> } =>
					Boolean(x.location),
			)
			.map((x) => [
				JSON.stringify([x.location.sheetName, x.location.rowIndex]),
				x,
			]),
	);
	const added = quote.items.filter((x) => !x.location);
	if (added.length && parsed.mappings.length !== 1)
		unsupported("多工作表新增行的位置无法确定");
	if (quote.incoterm !== (parsed.incoterm ?? null))
		unsupported("贸易条款缺少独立模板单元格");
	if (quote.currency !== (parsed.currency ?? "USD"))
		unsupported("更改币种涉及多个金额及单位表头");
	for (const mapping of parsed.mappings) {
		const { sheetName, columns } = mapping;
		const original = parsed.items.filter((x) => x.sheetName === sheetName);
		const sheet = descendants(workbook, "sheet").find(
			(e) => e.getAttribute("name") === sheetName,
		);
		const id = sheet?.getAttributeNS(rel, "id");
		const target = Array.from(links.documentElement.childNodes).find(
			(n) => n.nodeType === 1 && (n as Element).getAttribute("Id") === id,
		) as Element | undefined;
		const dest = target?.getAttribute("Target");
		if (!dest) unsupported("无法定位工作表");
		const path = dest.startsWith("/") ? dest.slice(1) : posix.join("xl", dest);
		const doc = await part(zip, path);
		const cells = new Map(
			descendants(doc, "c").map((c) => [c.getAttribute("r"), c]),
		);
		const rows = new Map(
			descendants(doc, "row").map((r) => [Number(r.getAttribute("r")), r]),
		);
		const merges = descendants(doc, "mergeCell").map((el) =>
			utils.decode_range(el.getAttribute("ref") ?? unsupported("合并范围无效")),
		);
		const locate = (address: string) => {
			const p = utils.decode_cell(address);
			if (
				merges.some(
					(m) =>
						m.s.r <= p.r &&
						p.r <= m.e.r &&
						m.s.c <= p.c &&
						p.c <= m.e.c &&
						(p.r !== m.s.r || p.c !== m.s.c),
				)
			)
				unsupported("目标坐标位于合并单元格内部");
			const existing = cells.get(address);
			if (existing) return existing;
			const row = rows.get(p.r + 1);
			if (!row) unsupported("模板缺少目标行");
			const c = doc.createElementNS(ns, "c");
			c.setAttribute("r", address);
			const next = descendants(row, "c").find(
				(other) =>
					utils.decode_cell(
						other.getAttribute("r") ?? unsupported("行坐标无效"),
					).c > p.c,
			);
			row.insertBefore(c, next ?? null);
			cells.set(address, c);
			return c;
		};
		const totals = new Map<number, Prisma.Decimal>();
		for (const old of original) {
			const current = perRow.get(JSON.stringify([sheetName, old.rowIndex]));
			const amount = current
				? new Prisma.Decimal(current.quantity)
						.times(current.unitPrice)
						.toDecimalPlaces(4)
				: new Prisma.Decimal(0);
			totals.set(old.rowIndex, amount);
			for (const field of columnFields) {
				const prev = field === "lineTotal" ? old.lineTotal : old[field];
				const next = current
					? field === "lineTotal"
						? amount.toString()
						: current[field]
					: null;
				const isNumber = ["quantity", "unitPrice", "lineTotal"].includes(field);
				if (
					prev === next ||
					(isNumber &&
						prev != null &&
						next != null &&
						new Prisma.Decimal(prev).eq(next))
				)
					continue;
				if (field === "specification" && old.specCells.length > 1) {
					const parts = (next ?? "").split("\n");
					const tooMany = parts.length > old.specCells.length;
					for (const [i, address] of old.specCells.entries()) {
						reset(
							locate(address),
							doc,
							tooMany ? (i === 0 ? next : null) : (parts[i] ?? null),
							false,
						);
					}
					continue;
				}
				const address = old.cells[field];
				if (!address) {
					if (current && next !== null) unsupported("所改字段没有模板坐标");
					continue;
				}
				if (!current && !cells.has(address)) continue;
				const cell = locate(address);
				if (field === "lineTotal" && descendants(cell, "f").length) {
					const f = descendants(cell, "f")[0]
						?.textContent?.replace(/[\s$]/g, "")
						.toUpperCase();
					const direct = [
						`${old.cells.quantity}*${old.cells.unitPrice}`,
						`${old.cells.unitPrice}*${old.cells.quantity}`,
					].includes(f ?? "");
					reset(cell, doc, direct ? amount.toString() : null, true, true);
				} else reset(cell, doc, next, isNumber);
			}
		}
		for (const g of parsed.groups.filter((g) => g.sheetName === sheetName)) {
			const changed = g.rows.some(
				(r) =>
					!totals.get(r)?.eq(original.find((x) => x.rowIndex === r)!.lineTotal),
			);
			if (!changed) continue;
			const sum = g.rows.reduce(
				(n, r) => n.plus(totals.get(r) ?? 0),
				new Prisma.Decimal(0),
			);
			reset(locate(g.address), doc, sum.toString(), true, true);
		}
		for (const header of parsed.headers.filter(
			(h) => h.sheetName === sheetName,
		)) {
			const value =
				header.field === "quotationDate"
					? quote.quotationDate
					: header.field === "originalQuoteNumber"
						? quote.number
						: null;
			if (header.field !== "currency" && value !== parsed[header.field])
				reset(locate(header.address), doc, value, false);
		}
		if (added.length) {
			const last = original.at(-1);
			const row = last && rows.get(last.rowIndex);
			if (
				!row ||
				!last ||
				merges.length ||
				parsed.groups.length ||
				[...rows.keys()].some((n) => n > last.rowIndex) ||
				before.length
			)
				unsupported("新增行会移动合并区域、绘图或表尾内容");
			for (const [i, line] of added.entries()) {
				const index = last.rowIndex + i + 1;
				const clone = row.cloneNode(true) as Element;
				clone.setAttribute("r", String(index));
				row.parentNode!.appendChild(clone);
				rows.set(index, clone);
				for (const cell of descendants(clone, "c")) {
					const col = (
						cell.getAttribute("r") ?? unsupported("行坐标无效")
					).replace(/\d+/g, "");
					cell.setAttribute("r", col + index);
					cells.set(col + index, cell);
					const f = descendants(cell, "f")[0];
					if (f) {
						const qty = columns.quantity + String(last.rowIndex);
						const price = columns.unitPrice + String(last.rowIndex);
						const expr = f.textContent?.replace(/\s/g, "").toUpperCase();
						if (
							col !== columns.lineTotal ||
							(expr !== `${qty}*${price}` && expr !== `${price}*${qty}`)
						)
							unsupported("新增行中包含无法重定位的公式");
						f.textContent =
							columns.quantity +
							String(index) +
							"*" +
							columns.unitPrice +
							index;
					}
					reset(cell, doc, null, false, !!f);
				}
				for (const field of columnFields) {
					const col = columns[field];
					const value =
						field === "lineTotal"
							? new Prisma.Decimal(line.quantity)
									.times(line.unitPrice)
									.toDecimalPlaces(4)
									.toString()
							: line[field];
					if (!col) {
						if (
							value &&
							field !== "lineTotal" &&
							!(field === "productName" && value === line.sku)
						)
							unsupported("新增字段没有模板坐标");
						continue;
					}
					const cell = locate(col + index);
					reset(
						cell,
						doc,
						value,
						["quantity", "unitPrice", "lineTotal"].includes(field),
						descendants(cell, "f").length > 0,
					);
				}
			}
			const dimension = descendants(doc, "dimension")[0];
			if (dimension) {
				const range = utils.decode_range(
					dimension.getAttribute("ref") ?? unsupported("模板范围无效"),
				);
				range.e.r = last.rowIndex + added.length - 1;
				dimension.setAttribute("ref", utils.encode_range(range));
			}
		}
		zip.file(path, xml.serializeToString(doc));
	}
	let calc = descendants(workbook, "calcPr")[0];
	if (!calc) {
		calc = workbook.createElementNS(ns, "calcPr");
		workbook.documentElement.appendChild(calc);
	}
	calc.setAttribute("fullCalcOnLoad", "1");
	calc.setAttribute("forceFullCalc", "1");
	calc.setAttribute("calcMode", "auto");
	zip.file("xl/workbook.xml", xml.serializeToString(workbook));
	const output = await zip.generateAsync({
		type: "nodebuffer",
		compression: "DEFLATE",
	});
	if (
		JSON.stringify(before) !==
		JSON.stringify(await objects(await JSZip.loadAsync(output)))
	)
		unsupported("回填后图片或绘图对象发生变化");
	return output;
}
