import { Prisma } from "@crm/db";
import {
	BadRequestException,
	UnprocessableEntityException,
} from "@nestjs/common";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import JSZip from "jszip";
import { Open } from "unzipper";
import { utils } from "xlsx";
import {
	detectQuotationHeader,
	type ExcelSheet,
	parseQuotationSheets,
} from "./excel-quotation";
import {
	columnFields,
	excelBytesLimit,
	type Mapping,
} from "./excel-quotation.contracts";
import type { ExportQuote } from "./excel-quotation-export";

const ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const docxType =
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const children = (e: Element, name: string) =>
	Array.from(e.childNodes).filter(
		(x): x is Element =>
			x.nodeType === 1 &&
			(x as Element).namespaceURI === ns &&
			(x as Element).localName === name,
	);
const all = (e: Element, name: string) =>
	Array.from(e.getElementsByTagNameNS(ns, name));
const words = (e: Element) =>
	all(e, "t")
		.map((t) => t.textContent ?? "")
		.join("");
const numbered = (table: number) => `表 ${table}`;
function fallback(message: string): never {
	throw new UnprocessableEntityException(`${message}，请改用 PDF`);
}
const money = (v: string) => new Prisma.Decimal(v);
const totalPattern =
	/^\s*(?:grand\s+total|total|合计|总计)\s*[:：]?\s*(?:USD|CNY|EUR|GBP|JPY|[$¥€])?\s*([\d,]+(?:\.\d+)?)\s*$/i;
const numberPattern =
	/(?:P\/I|P\.?I\.?|quotation|quote|invoice|报价单)\s*(?:no\.?|#|号)\s*[:：]?\s*([\w./-]+)/i;
const datePattern =
	/(?:issue\s+date|quotation\s+date|date|报价日期)\s*[:：]\s*(\d{1,2}\s+[A-Za-z]{3,9},?\s+\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})/i;
async function openWord(bytes: Buffer, manual?: Mapping) {
	try {
		if (bytes.length > excelBytesLimit || bytes.readUInt32LE(0) !== 0x04034b50)
			throw Error();
		const index = await Open.buffer(bytes);
		let size = 0;
		if (index.files.length > 2000) throw Error();
		const names = new Set<string>();
		for (const file of index.files) {
			if (names.has(file.path) || /vbaProject\.bin$/i.test(file.path))
				throw Error();
			names.add(file.path);
			if (file.type === "Directory") continue;
			if (size + file.uncompressedSize > 64 * 1024 * 1024) throw Error();
			for await (const chunk of file.stream()) {
				size += chunk.length;
				if (size > 64 * 1024 * 1024) throw Error();
			}
		}
		const zip = await JSZip.loadAsync(bytes);
		const xml = await zip.file("word/document.xml")?.async("string");
		if (!xml || /<!DOCTYPE/i.test(xml)) throw Error();
		const doc = new DOMParser({
			errorHandler: {
				warning() {},
				error() {
					throw Error();
				},
				fatalError() {
					throw Error();
				},
			},
		}).parseFromString(xml, "application/xml");
		const body = doc.getElementsByTagNameNS(ns, "body")[0];
		if (!body) throw Error();
		const tables = children(body, "tbl"),
			paragraphs = children(body, "p");
		const totals: { table: number; row: number; col: number; value: string }[] =
			[];
		const freight = new Map<string, number>();
		const sheets = tables.map((table, i) => {
			const grid: ExcelSheet["grid"] = new Map();
			const rows = children(table, "tr");
			if (rows.length > 10000) throw Error();
			rows.forEach((row, r) => {
				const cells = children(row, "tc");
				if (cells.length > 256) throw Error();
				const values = new Map<string, string>();
				cells.forEach((c, j) => {
					const v = words(c).trim();
					if (v) values.set(utils.encode_col(j), v);
				});
				if (values.size) grid.set(r + 1, values);
			});
			const sheet = { name: numbered(i + 1), grid };
			const mapping =
				manual?.sheetName === sheet.name
					? manual
					: detectQuotationHeader(sheet);
			if (mapping) {
				for (const [r, cells] of grid) {
					if (r <= mapping.headerRow) continue;
					const entries = [...cells];
					const last = entries.at(-1);
					if (!last) continue;
					const total = last[1].match(totalPattern);
					if (total?.[1])
						totals.push({
							table: i + 1,
							row: r,
							col: utils.decode_col(last[0]),
							value: total[1],
						});
					if (
						entries.some(([, v]) => /^(freight|shipping|运费)$/i.test(v)) &&
						mapping.columns.lineTotal &&
						!cells.has(mapping.columns.lineTotal) &&
						/^\d+(\.\d+)?$/.test(last[1])
					) {
						freight.set(`${sheet.name}:${r}`, utils.decode_col(last[0]));
						cells.delete(last[0]);
						cells.set(mapping.columns.lineTotal, last[1]);
					}
				}
			}
			return sheet;
		});
		const draft = parseQuotationSheets(sheets, manual);
		const heading = paragraphs.map(words).join("\n");
		const rawDate = heading.match(datePattern)?.[1];
		const date = rawDate
			? new Date(
					/^\d{4}/.test(rawDate)
						? `${rawDate
								.replaceAll("/", "-")
								.split("-")
								.map((s) => s.padStart(2, "0"))
								.join("-")}T00:00:00Z`
						: `${rawDate} UTC`,
				)
			: null;
		const currencyText = [
			heading,
			...draft.mappings.map((m) =>
				[
					...(sheets
						.find((s) => s.name === m.sheetName)
						?.grid.get(m.headerRow)
						?.values() ?? []),
				].join(" "),
			),
		].join(" ");
		const currency =
			currencyText
				.match(/(?:\b|PRICE|TOTAL)(USD|EUR|CNY|GBP|JPY)\b/i)?.[1]
				?.toUpperCase() ?? null;
		const terms = heading
			.match(/\b(FOB|EXW|CIF|CFR|DDP|DAP)\b/i)?.[1]
			?.toUpperCase() as
			| "FOB"
			| "CIF"
			| "CFR"
			| "EXW"
			| "DDP"
			| "DAP"
			| undefined;
		for (const item of draft.items) {
			const m = draft.mappings.find((m) => m.sheetName === item.sheetName);
			const header = sheets
				.find((s) => s.name === item.sheetName)
				?.grid.get(m?.headerRow ?? 0)
				?.get(m?.columns.quantity ?? "");
			if (!item.unit && item.cells.quantity)
				item.unit = header?.match(/\(([^)]+)\)/)?.[1] ?? null;
			const col = freight.get(`${item.sheetName}:${item.rowIndex}`);
			if (col !== undefined)
				item.cells.unitPrice = item.cells.lineTotal =
					utils.encode_col(col) + item.rowIndex;
		}
		return {
			zip,
			doc,
			paragraphs,
			tables,
			totals,
			draft: {
				...draft,
				originalQuoteNumber: heading.match(numberPattern)?.[1] ?? null,
				quotationDate:
					date && !Number.isNaN(+date) ? date.toISOString().slice(0, 10) : null,
				currency,
				incoterm: terms ?? null,
			},
		};
	} catch (err) {
		if (err instanceof BadRequestException) throw err;
		throw new BadRequestException(
			"Word 文件内容无效，请上传有效的 .docx 报价单",
		);
	}
}
export async function parseWordQuotation(bytes: Buffer, manual?: Mapping) {
	return (await openWord(bytes, manual)).draft;
}
function rewrite(cell: Element, value: string) {
	if (
		[
			"drawing",
			"object",
			"fldChar",
			"fldSimple",
			"instrText",
			"pict",
			"vMerge",
		].some((tag) => all(cell, tag).length)
	)
		fallback("目标单元格包含合并、图片或域");
	const paragraphs = children(cell, "p");
	const [p] = paragraphs;
	if (!p || paragraphs.length !== 1 || children(cell, "tbl").length)
		fallback("目标单元格段落结构复杂");
	const doc = cell.ownerDocument;
	if (
		Array.from(p.childNodes).some(
			(n) =>
				n.nodeType === 1 && !["r", "pPr"].includes((n as Element).localName),
		)
	)
		fallback("目标单元格含特殊标记");
	const runs = children(p, "r");
	const first = runs[0] ?? p.appendChild(doc.createElementNS(ns, "w:r"));
	for (const run of runs.slice(1)) p.removeChild(run);
	for (const node of Array.from(first.childNodes))
		if (node.nodeType !== 1 || (node as Element).localName !== "rPr")
			first.removeChild(node);
	for (const [i, line] of value.split(/\r?\n/).entries()) {
		if (i) first.appendChild(doc.createElementNS(ns, "w:br"));
		const t = doc.createElementNS(ns, "w:t");
		t.setAttribute("xml:space", "preserve");
		t.appendChild(doc.createTextNode(line));
		first.appendChild(t);
	}
}
function alignHeaderDate(p: Element) {
	const text = words(p);
	const number = numberPattern.exec(text),
		date = datePattern.exec(text);
	if (
		!number?.[1] ||
		!date ||
		!/^ {4,}$/.test(text.slice(number.index + number[0].length, date.index))
	)
		return;
	const quotationNumber = number[1];
	const runs = children(p, "r"),
		numberEnd = runs.findIndex((r) => words(r).includes(quotationNumber));
	if (numberEnd < 0) return;
	const pads: Element[] = [];
	for (const run of runs.slice(numberEnd + 1)) {
		if (!/^ +$/.test(words(run))) break;
		pads.push(run);
	}
	const [firstPad] = pads;
	if (!firstPad) return;
	const doc = p.ownerDocument,
		section = doc.getElementsByTagNameNS(ns, "sectPr")[0];
	const page = section && children(section, "pgSz")[0],
		margin = section && children(section, "pgMar")[0];
	const width =
		Number(page?.getAttributeNS(ns, "w")) -
		Number(margin?.getAttributeNS(ns, "left")) -
		Number(margin?.getAttributeNS(ns, "right"));
	const properties = children(p, "pPr")[0];
	if (width <= 0 || !properties || children(properties, "tabs").length) return;
	const tabs = doc.createElementNS(ns, "w:tabs"),
		stop = doc.createElementNS(ns, "w:tab");
	stop.setAttributeNS(ns, "w:val", "right");
	stop.setAttributeNS(ns, "w:pos", String(width));
	tabs.appendChild(stop);
	properties.insertBefore(
		tabs,
		children(properties, "spacing")[0] ??
			children(properties, "rPr")[0] ??
			null,
	);
	for (const run of pads)
		for (const t of children(run, "t")) run.removeChild(t);
	firstPad.appendChild(doc.createElementNS(ns, "w:tab"));
	const separator = doc.createElementNS(ns, "w:t");
	separator.setAttribute("xml:space", "preserve");
	separator.appendChild(doc.createTextNode(" "));
	firstPad.appendChild(separator);
}
function displayDate(date: string, original: string) {
	if (!/[a-z]/i.test(original))
		return date.replaceAll("-", original.includes("/") ? "/" : "-");
	const day = new Date(`${date}T00:00:00Z`);
	const month = day.toLocaleString("en-US", {
		month: /[a-z]{4}/i.test(original) ? "long" : "short",
		timeZone: "UTC",
	});
	return (
		day.getUTCDate() +
		" " +
		month +
		(original.includes(",") ? ", " : " ") +
		day.getUTCFullYear()
	);
}
function replaceHeading(p: Element, pattern: RegExp, value: string | null) {
	const text = words(p),
		match = pattern.exec(text);
	if (!match?.[1] || value === null || match[1] === value) return;
	const start = match.index + match[0].lastIndexOf(match[1]),
		end = start + match[1].length;
	let offset = 0;
	for (const t of all(p, "t")) {
		const old = t.textContent ?? "",
			next = offset + old.length;
		if (offset < end && next > start)
			t.textContent =
				old.slice(0, Math.max(0, start - offset)) +
				(offset <= start ? value : "") +
				old.slice(Math.max(0, end - offset));
		offset = next;
	}
}
export async function exportWordQuotation(bytes: Buffer, quote: ExportQuote) {
	const { zip, doc, paragraphs, tables, totals, draft } = await openWord(
		bytes,
		quote.mapping,
	);
	if (
		quote.unsupportedTerms ||
		quote.currency !== draft.currency ||
		quote.incoterm !== draft.incoterm ||
		draft.unreconciledTotals.length
	)
		fallback("所改条款或金额缺少可核对的模板位置");
	const added = quote.items.filter((i) => !i.location);
	if (added.length && draft.mappings.length !== 1)
		fallback("新增行所在表格无法确定");
	for (const mapping of draft.mappings) {
		const tableIndex = Number(mapping.sheetName.slice(2));
		const tbl = tables[tableIndex - 1]!;
		const rows = children(tbl, "tr");
		const originals = draft.items.filter(
			(i) => i.sheetName === mapping.sheetName,
		);
		const subtotal = originals.reduce(
			(s, i) => s.plus(i.lineTotal),
			money("0"),
		);
		const current = quote.items.filter(
			(i) => !i.location || i.location.sheetName === mapping.sheetName,
		);
		const sum = current.reduce(
			(s, i) => s.plus(money(i.quantity).times(i.unitPrice).toDecimalPlaces(4)),
			money("0"),
		);
		for (const orig of originals) {
			const line = current.find((i) => i.location?.rowIndex === orig.rowIndex);
			const cells = children(rows[orig.rowIndex - 1]!, "tc");
			for (const k of columnFields) {
				const numeric = ["unitPrice", "lineTotal", "quantity"].includes(k);
				const next = line
					? k === "lineTotal"
						? money(line.quantity)
								.times(line.unitPrice)
								.toDecimalPlaces(4)
								.toString()
						: line[k]
					: null;
				const prev = orig[k];
				if (
					next === prev ||
					(numeric && next != null && prev != null && money(next).eq(prev))
				)
					continue;
				const addr = orig.cells[k];
				if (!addr) {
					if (line && next !== null) fallback("所改字段缺少模板坐标");
					continue;
				}
				const cell = cells[utils.decode_cell(addr).c];
				if (!cell) fallback("目标单元格无效");
				const digits =
					words(cell)
						.trim()
						.match(/\.(\d+)$/)?.[1]?.length ?? 0;
				rewrite(
					cell,
					numeric && next
						? money(next).toFixed(Math.max(digits, money(next).decimalPlaces()))
						: (next ?? ""),
				);
			}
		}
		if (added.length) {
			const base = originals
				.filter(
					(i) => i.cells.quantity && i.cells.unitPrice !== i.cells.lineTotal,
				)
				.at(-1);
			if (!base) fallback("缺少可复制的商品行");
			const row = rows[base.rowIndex - 1]!;
			if (
				all(row, "gridSpan").length ||
				all(row, "vMerge").length ||
				all(row, "drawing").length
			)
				fallback("商品行布局不支持增行");
			if (
				[
					"bookmarkStart",
					"bookmarkEnd",
					"object",
					"fldChar",
					"fldSimple",
					"pict",
					"tbl",
				].some((tag) => all(row, tag).length)
			)
				fallback("新增行包含无法安全复制的对象");
			const after = row.nextSibling;
			for (const line of added) {
				const clone = row.cloneNode(true) as Element;
				const cells = children(clone, "tc");
				for (const c of cells) rewrite(c, "");
				for (const k of columnFields) {
					const col = mapping.columns[k],
						val =
							k === "lineTotal"
								? money(line.quantity)
										.times(line.unitPrice)
										.toDecimalPlaces(4)
										.toString()
								: line[k];
					if (!col) {
						if (val && !(k === "unit" && val === base.unit))
							fallback("新增字段缺少模板列");
						continue;
					}
					rewrite(cells[utils.decode_col(col)]!, val ?? "");
				}
				tbl.insertBefore(clone, after);
			}
		}
		for (const group of draft.groups.filter(
			(g) => g.sheetName === mapping.sheetName,
		)) {
			const cellAddress = utils.decode_cell(group.address),
				cell = children(rows[cellAddress.r]!, "tc")[cellAddress.c];
			if (!cell) fallback("小计位置无效");
			if (added.length && group.rows.length !== originals.length)
				fallback("新增行无法归入模板小计");
			const members = current.filter(
				(i) => !i.location || group.rows.includes(i.location.rowIndex),
			);
			const amount = members.reduce(
				(sum, line) =>
					sum.plus(
						money(line.quantity).times(line.unitPrice).toDecimalPlaces(4),
					),
				money("0"),
			);
			const prev = words(cell).trim().replaceAll(",", "");
			if (!amount.eq(prev))
				rewrite(
					cell,
					amount.toFixed(
						Math.max(prev.split(".")[1]?.length ?? 0, amount.decimalPlaces()),
					),
				);
		}
		for (const total of totals.filter((t) => t.table === tableIndex)) {
			if (!money(total.value.replaceAll(",", "")).eq(subtotal))
				fallback("模板合计与明细不符");
			if (!sum.eq(subtotal)) {
				const cell = children(rows[total.row - 1]!, "tc")[total.col]!;
				replaceHeading(
					cell,
					totalPattern,
					sum.toFixed(
						Math.max(
							total.value.split(".")[1]?.length ?? 0,
							sum.decimalPlaces(),
						),
					),
				);
			}
		}
	}
	for (const p of paragraphs) {
		const raw = words(p).match(datePattern)?.[1];
		replaceHeading(p, numberPattern, quote.number ?? "");
		if (raw && quote.quotationDate !== draft.quotationDate)
			replaceHeading(
				p,
				datePattern,
				quote.quotationDate ? displayDate(quote.quotationDate, raw) : "",
			);
		if (
			quote.number &&
			quote.number.length > (draft.originalQuoteNumber?.length ?? 0)
		)
			alignHeaderDate(p);
	}
	zip.file("word/document.xml", new XMLSerializer().serializeToString(doc));
	return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
