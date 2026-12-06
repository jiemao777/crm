import { Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { Open } from "unzipper";
import { read, utils } from "xlsx";
import {
	type ColumnField,
	columnFields,
	type ExcelItem,
	excelBytesLimit,
	type Mapping,
} from "./excel-quotation.contracts";

type Grid = Map<number, Map<string, string>>;
type Columns = Mapping["columns"];
type ExcelLine = ExcelItem & {
	cells: Columns;
	specCells: string[];
	lineTotal: string;
};
export type ExcelSheet = { name: string; grid: Grid };
const aliases: Record<ColumnField, string[]> = {
	sku: [
		"id",
		"sku",
		"modelno",
		"itemno",
		"itemnumber",
		"货号",
		"型号",
		"产品编号",
	],
	productName: [
		"name",
		"productname",
		"description",
		"itemdescription",
		"品名",
		"名称",
		"产品名称",
	],
	specification: ["specification", "specifications", "spec", "规格"],
	quantity: ["quantity", "qty", "数量"],
	unit: ["unit", "单位"],
	unitPrice: ["price", "unitprice", "fob", "单价"],
	lineTotal: ["amount", "total", "linetotal", "金额", "总价"],
};
const normalize = (value: string) =>
	value.toLowerCase().replace(/[\s.()（）:#：/_-]/g, "");
const numeric = (value: string | undefined) => {
	const clean = value?.trim().replace(/^(?:USD|EUR|CNY|[$€¥])\s*/i, "");
	if (!clean || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(clean))
		return null;
	return clean.replaceAll(",", "");
};
function put(grid: Grid, row: number, col: string, value: string) {
	if (!value.trim()) return;
	if (row > 10000 || grid.size > 10000 || utils.decode_col(col) > 255)
		throw new BadRequestException("报价工作表最多支持 10000 行、256 个数据列");
	const cells = grid.get(row) ?? new Map<string, string>();
	cells.set(col, value.trim());
	grid.set(row, cells);
}
export async function readExcelSheets(
	name: string,
	bytes: Buffer,
): Promise<ExcelSheet[]> {
	if (!bytes.length || bytes.length > excelBytesLimit)
		throw new BadRequestException("Excel 报价文件不得超过 20 MiB");
	try {
		if (/\.xlsx$/i.test(name) && bytes.readUInt32LE(0) === 0x04034b50) {
			const zip = await Open.buffer(bytes);
			if (
				zip.files.length > 2000 ||
				!zip.files.some((f) => f.path === "xl/workbook.xml")
			)
				throw Error();
			let expanded = 0;
			const names = new Set<string>();
			for (const f of zip.files) {
				if (names.has(f.path) || /vbaProject\.bin$/i.test(f.path))
					throw Error();
				names.add(f.path);
				if (f.type === "Directory") continue;
				if (f.uncompressedSize > 64 * 1024 * 1024 - expanded) throw Error();
				for await (const chunk of f.stream()) {
					expanded += chunk.length;
					if (expanded > 64 * 1024 * 1024) throw Error();
				}
			}
		} else if (
			!/\.xls$/i.test(name) ||
			bytes.subarray(0, 8).toString("hex") !== "d0cf11e0a1b11ae1"
		)
			throw Error();
		const book = read(bytes, {
			type: "buffer",
			cellDates: true,
			cellFormula: true,
		});
		return book.SheetNames.filter(
			(_, i) => !book.Workbook?.Sheets?.[i]?.Hidden,
		).map((name) => {
			const grid: Grid = new Map();
			const sheet = book.Sheets[name];
			if (!sheet) throw Error();
			for (const [address, entry] of Object.entries(sheet)) {
				if (address.startsWith("!") || entry.t === "e") continue;
				const pos = utils.decode_cell(address);
				put(
					grid,
					pos.r + 1,
					utils.encode_col(pos.c),
					entry.v instanceof Date
						? entry.v.toISOString().slice(0, 10)
						: String(entry.v ?? ""),
				);
			}
			return { name, grid };
		});
	} catch (e) {
		if (e instanceof BadRequestException) throw e;
		throw new BadRequestException(
			"文件扩展名、文件头或工作簿内容无效，请上传 .xls 或 .xlsx 报价表",
		);
	}
}

export function detectQuotationHeader(sheet: ExcelSheet): Mapping | undefined {
	for (const [row, cells] of sheet.grid) {
		const columns: Columns = {};
		for (const [col, v] of cells) {
			const n = normalize(v);
			const key =
				columnFields.find((k) => aliases[k].includes(n)) ??
				(/^(unitprice|单价|fob)/.test(n)
					? "unitPrice"
					: /^(?:quantity|qty)(kg|pcs|mt|tons?|sets?)$/.test(n)
						? "quantity"
						: /^(?:total|amount)(?:usd|cny|eur|gbp|jpy|aud|cad)$/.test(n)
							? "lineTotal"
							: undefined);
			if (key) columns[key] = col;
		}
		if (
			columns.unitPrice &&
			columns.quantity &&
			(columns.sku || columns.productName)
		)
			return { sheetName: sheet.name, headerRow: row, columns };
	}
}
function extract(sheet: ExcelSheet, mapping: Mapping) {
	const items: ExcelLine[] = [];
	const groups: { address: string; rows: number[] }[] = [];
	let group: ExcelLine[] = [];
	const unreconciledTotals: string[] = [];
	let last: ExcelLine | undefined;
	const { columns, headerRow } = mapping;
	if (
		!columns.quantity ||
		!columns.unitPrice ||
		!(columns.sku || columns.productName) ||
		new Set(Object.values(columns)).size !== Object.values(columns).length
	)
		throw new BadRequestException("请为品名或货号、数量、单价分别选择不同的列");
	const qtyHeader = sheet.grid.get(headerRow)?.get(columns.quantity) ?? "";
	let defaultUnit =
		/(?:quantity|qty)\s*[(（]\s*(sets?|pcs|pieces|kg|mt|tons?)\s*[)）]/i
			.exec(qtyHeader)?.[1]
			?.toLowerCase() ?? null;
	for (const [rowIndex, cells] of sheet.grid) {
		if (rowIndex <= headerRow) continue;
		const at = (k: ColumnField) => cells.get(columns[k] ?? "") ?? "";
		const name = at("productName"),
			sku = at("sku"),
			spec = at("specification"),
			rawQty = at("quantity"),
			rawPrice = at("unitPrice");
		const qty = numeric(rawQty),
			price = numeric(rawPrice),
			amount = numeric(at("lineTotal"));
		const feeOnly =
			/^(?:(?:express\s+)?freight\b|shipping(?:\s+(?:fee|cost|charge))?\b|(?:one[- ]time\s+)?(?:mold|mould|tooling)\s+(?:fee|cost|charge)\b|运费|模具费)/i.test(
				name || sku,
			) &&
			!rawQty &&
			!rawPrice &&
			!!amount;
		if (
			/^(?:amount|total(?:amount)?|grandtotal|合计|小计|总计)(?:usd|eur|gbp|cny|jpy|cad|aud)?$/.test(
				normalize(rawPrice || name || sku),
			) &&
			amount &&
			columns.lineTotal
		) {
			const sum = group.reduce(
				(n, item) => n.plus(item.lineTotal),
				new Prisma.Decimal(0),
			);
			if (group.length && sum.eq(amount)) {
				groups.push({
					address: columns.lineTotal + rowIndex,
					rows: group.map((i) => i.rowIndex),
				});
				group = [];
			} else if (
				items.length &&
				items
					.reduce((total, i) => total.plus(i.lineTotal), new Prisma.Decimal(0))
					.eq(amount)
			) {
				groups.push({
					address: columns.lineTotal + rowIndex,
					rows: items.map((i) => i.rowIndex),
				});
				group = [];
			} else {
				unreconciledTotals.push(columns.lineTotal + rowIndex);
			}
			last = undefined;
			continue;
		}
		const quantity = feeOnly ? "1" : qty;
		const unitPrice = feeOnly ? amount : price;
		if (quantity && unitPrice && (name || sku)) {
			const loc: Columns = {};
			for (const k of columnFields) {
				const col = columns[k];
				if (col) loc[k] = col + rowIndex;
			}
			if (feeOnly) {
				loc.productName =
					(name ? columns.productName : columns.sku) + String(rowIndex);
				delete loc.sku;
				delete loc.quantity;
				delete loc.specification;
				delete loc.unit;
				loc.unitPrice = loc.lineTotal;
			}
			const item: ExcelLine = {
				sheetName: sheet.name,
				rowIndex,
				cells: loc,
				specCells: spec && loc.specification ? [loc.specification] : [],
				productName: name || sku,
				sku: feeOnly ? null : sku || null,
				specification: spec || null,
				quantity,
				unitPrice,
				unit: feeOnly ? null : at("unit") || defaultUnit,
				lineTotal: new Prisma.Decimal(quantity)
					.times(unitPrice)
					.toDecimalPlaces(4)
					.toString(),
			};
			if (
				amount &&
				loc.lineTotal &&
				!new Prisma.Decimal(item.lineTotal).eq(amount)
			)
				unreconciledTotals.push(loc.lineTotal);
			items.push(item);
			group.push(item);
			last = item;
			continue;
		}
		if (
			spec &&
			!name &&
			!sku &&
			!rawQty &&
			!rawPrice &&
			!at("lineTotal") &&
			last &&
			columns.specification
		) {
			last.specification = [last.specification, spec]
				.filter(Boolean)
				.join("\n");
			last.specCells.push(columns.specification + rowIndex);
			continue;
		}
		if (!items.length && /^(pcs|pieces|kg|sets?|件|套)$/i.test(rawQty))
			defaultUnit = rawQty;
	}
	return { items, groups, unreconciledTotals };
}
export async function parseExcelQuotation(
	name: string,
	bytes: Buffer,
	manual?: Mapping,
) {
	return parseQuotationSheets(await readExcelSheets(name, bytes), manual);
}
export function parseQuotationSheets(sheets: ExcelSheet[], manual?: Mapping) {
	const items: ExcelLine[] = [];
	const groups: { sheetName: string; address: string; rows: number[] }[] = [];
	const mappings: Mapping[] = [];
	const unreconciledTotals: string[] = [];
	let originalQuoteNumber: string | null = null,
		quotationDate: string | null = null,
		currency: string | null = null,
		incoterm: "FOB" | null = null;
	const headers: {
		sheetName: string;
		address: string;
		field: "currency" | "quotationDate" | "originalQuoteNumber";
	}[] = [];
	if (manual && !sheets.some((s) => s.name === manual.sheetName))
		throw new BadRequestException("找不到所选工作表");
	for (const sheet of sheets) {
		const m =
			manual?.sheetName === sheet.name ? manual : detectQuotationHeader(sheet);
		if (!m) continue;
		const result = extract(sheet, m);
		const firstItem = result.items[0];
		if (!firstItem) continue;
		mappings.push(m);
		unreconciledTotals.push(
			...result.unreconciledTotals.map((a) => `${sheet.name}!${a}`),
		);
		items.push(...result.items);
		groups.push(...result.groups.map((g) => ({ ...g, sheetName: sheet.name })));
		for (const [n, row] of sheet.grid) {
			if (n >= firstItem.rowIndex) break;
			const entries = [...row];
			const label = normalize(entries[0]?.[1] ?? "");
			const next = entries[1];
			if (
				next &&
				/^(invoiceno|invocieno|quotationno|quoteno|报价单号|报价编号)$/.test(
					label,
				)
			) {
				originalQuoteNumber = next[1];
				headers.push({
					sheetName: sheet.name,
					address: next[0] + n,
					field: "originalQuoteNumber",
				});
			}
			if (next && /^(date|quotationdate|报价日期|日期)$/.test(label)) {
				const date = next[1].replace(/[/.]/g, "-");
				if (/^\d{4}-\d\d-\d\d$/.test(date)) quotationDate = date;
				else if (
					/^(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}$/i.test(
						date,
					)
				) {
					const parsed = new Date(`${date} 00:00:00 GMT`);
					if (
						Number.isFinite(parsed.getTime()) &&
						parsed.getUTCDate() === Number(date.match(/\d+/)?.[0])
					)
						quotationDate = parsed.toISOString().slice(0, 10);
				}
				headers.push({
					sheetName: sheet.name,
					address: next[0] + n,
					field: "quotationDate",
				});
			}
			for (const [col, v] of entries) {
				if (n === m.headerRow && col === m.columns.unitPrice) {
					const code = /[(（]\s*(USD|CNY|EUR|GBP|JPY|AUD|CAD)\s*[)）]/i.exec(
						v,
					)?.[1];
					if (code) currency ??= code.toUpperCase();
				}
				if (n >= m.headerRow && /\bFOB\b/i.test(v)) incoterm = "FOB";
				if (/^(USD|CNY|EUR|GBP|JPY|AUD|CAD)$/i.test(v)) {
					currency = v.toUpperCase();
					headers.push({
						sheetName: sheet.name,
						address: col + n,
						field: "currency",
					});
				}
			}
		}
	}
	if (items.length > 1000)
		throw new BadRequestException("单次最多导入 1000 行报价明细");
	const previews = sheets
		.filter((s) => s.grid.size)
		.map((s) => ({
			sheetName: s.name,
			rows: [...s.grid].slice(0, 40).map(([rowIndex, cells]) => ({
				rowIndex,
				values: Object.fromEntries(cells),
			})),
		}));
	return {
		items,
		groups,
		mappings,
		manualMapping: manual,
		unreconciledTotals,
		previews,
		headers,
		originalQuoteNumber,
		quotationDate,
		currency,
		incoterm,
	};
}
