import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { deflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { Open } from "unzipper";
import { preserveSalesOrderDocumentDefinedNames } from "../src/deals/sales-order-document-defined-names";
import { renderSalesOrderDocumentExport } from "../src/deals/sales-order-document-export";
import { salesOrderDocumentGrid } from "../src/deals/sales-order-document-grid";
import { applySalesOrderDocumentPrintSettings } from "../src/deals/sales-order-document-print";
import { restructureSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-structure";
import { editSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-template-edit";
import { salesOrderDocumentTheme } from "../src/deals/sales-order-document-theme";
import {
	readSalesOrderDocumentTemplate,
	renderSalesOrderDocumentXlsx,
} from "../src/deals/sales-order-document-xlsx";

const snapshot = {
	schemaVersion: 1 as const,
	order: {
		id: "order",
		number: "SO-1",
		status: "DRAFT" as const,
		currency: "USD",
		totalAmount: "999999999999.99",
		incoterm: null,
		paymentTerms: null,
		notes: null,
		createdAt: "2030-01-01T00:00:00.000Z",
		updatedAt: "2030-01-01T00:00:00.000Z",
		productionStart: null,
		productionEnd: null,
		shipDate: null,
		deliveryDate: null,
	},
	dealId: "deal",
	customer: {
		id: "customer",
		name: '=HYPERLINK("https://example.test")',
		domain: null,
		country: null,
		city: null,
	},
	items: [
		{
			id: "line",
			sku: "SKU",
			description: "真实产品",
			quantity: "0.001",
			unitPrice: "0.10",
			totalPrice: "0.01",
		},
	],
};
const bindings = {
	sheet: "PI",
	cells: { A1: "order.number", B2: "customer.name", D9: "order.totalAmount" },
	items: {
		startRow: 5,
		capacity: 2,
		columns: { A: "description", B: "quantity", C: "totalPrice" },
	},
};

test("PI 可选样品费抵扣字段按订单快照生成数值", async () => {
	const workbook = new ExcelJS.Workbook();
	const source = await template();
	const paymentBindings = {
		...bindings,
		cells: {
			...bindings.cells,
			D10: "order.sampleFeeApplied",
			D11: "order.outstandingAmount",
		},
	};
	await workbook.xlsx.load(
		(await renderSalesOrderDocumentXlsx(source, paymentBindings, {
			...snapshot,
			order: {
				...snapshot.order,
				totalAmount: "1000.00",
				sampleFeeApplied: "60.00",
				outstandingAmount: "940.00",
			},
		})) as never,
	);
	const sheet = workbook.getWorksheet("PI")!;
	expect(["D9", "D10", "D11"].map((cell) => sheet.getCell(cell).value)).toEqual(
		[1000, 60, 940],
	);
});

test("M4 template revisions render numbered trade documents and preserve shipment quantities", async () => {
	const migration = await readFile(
		new URL(
			"../../../packages/db/prisma/migrations/20261121033000_fumeng_shipping_documents/migration.sql",
			import.meta.url,
		),
		"utf8",
	);
	for (const kind of ["CI", "PL", "CONTRACT"]) {
		const revision = migration
			.split("\n")
			.find((line) => line.includes(`'${kind}.xlsx'`));
		const payload = revision?.match(
			/decode\('([A-Za-z0-9+/=]+)','base64'\),'([a-f0-9]+)',\d+,'(.+)'::jsonb/,
		);
		expect(payload).toBeDefined();
		const bytes = Buffer.from(payload![1]!, "base64");
		expect(createHash("sha256").update(bytes).digest("hex")).toBe(payload![2]!);
		const mapping = JSON.parse(payload![3]!);
		const docNumber = `${kind}-202611-0001`;
		const output = await renderSalesOrderDocumentXlsx(bytes, mapping, {
			...snapshot,
			document: { number: docNumber },
			shipment: { number: "SHIP-202611-0010", portOfLoading: "Ningbo" },
			items: [
				{
					...snapshot.items[0]!,
					quantity: "2.1250",
					unitPrice: "1.234567",
					totalPrice: "2.62",
					cartonCount: "2",
					netWeight: "5.0010",
				},
			],
		});
		const workbook = new ExcelJS.Workbook();
		await workbook.xlsx.load(output as never);
		const sheet = workbook.getWorksheet(kind)!;
		expect(sheet.getCell("B2").value).toBe(docNumber);
		expect(sheet.getCell("E2").value).toBe("SHIP-202611-0010");
		expect(sheet.getCell("C15").value).toBe(2.125);
		expect(sheet.getCell("E15").value).toBe(kind === "PL" ? 2 : 1.234567);
		expect(sheet.getCell("F15").value).toBe(kind === "PL" ? 5.001 : 2.62);
		expect(sheet.getCell("C16").value).toBeNull();
	}
});

test("export copies apply row structure before cell edits and print settings without changing the template", async () => {
	const source = await template();
	const copy = await renderSalesOrderDocumentExport(
		source,
		bindings,
		snapshot,
		{
			structureOperations: [
				{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 2 },
			],
			edits: [{ sheet: "PI", address: "B7", value: 2.5 }],
			printSettings: [{ sheet: "PI", paperSize: "A4", header: "Export copy" }],
		},
	);
	const book = new ExcelJS.Workbook();
	await book.xlsx.load(copy as never);
	const sheet = book.getWorksheet("PI")!;
	expect(sheet.getCell("A1").value).toBeNull();
	expect(sheet.getCell("A3").value).toBe("SO-1");
	expect(sheet.getCell("A7").value).toBe("真实产品");
	expect(sheet.getCell("B7").value).toBe(2.5);
	expect(sheet.getCell("D7").value).toMatchObject({ formula: "B7*C7" });
	expect(sheet.getCell("D10").value).toBe("Footer");
	expect(sheet.pageSetup.paperSize).toBe(9);
	expect(sheet.headerFooter.oddHeader).toBe("&CExport copy");
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(source as never);
	expect(original.getWorksheet("PI")!.getCell("A1").value).toBe("Original");
	await expect(
		renderSalesOrderDocumentExport(source, bindings, snapshot, {
			structureOperations: [
				{
					sheet: "missing",
					axis: "COLUMN",
					action: "DELETE",
					position: 1,
					count: 1,
				},
			],
		}),
	).rejects.toThrow("工作表");
});

async function template() {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Original";
	sheet.getCell("A1").font = { bold: true, size: 18 };
	sheet.mergeCells("B2:C2");
	sheet.getCell("C5").numFmt = "0.00";
	sheet.getCell("C6").value = "Old product";
	sheet.getCell("D5").value = { formula: "B5*C5" };
	sheet.getCell("D8").value = "Footer";
	sheet.pageSetup.orientation = "landscape";
	return Buffer.from(await book.xlsx.writeBuffer());
}

test("ordered export changes preserve edits and print metadata across later row and column operations", async () => {
	const copy = await renderSalesOrderDocumentExport(
		await template(),
		bindings,
		snapshot,
		{
			exportSteps: [
				{
					kind: "CELLS",
					edits: [{ sheet: "PI", address: "A1", value: "Edited number" }],
				},
				{
					kind: "PRINT",
					settings: [{ sheet: "PI", header: "Copy", rowBreaks: [8] }],
				},
				{
					kind: "STRUCTURE",
					operations: [
						{
							sheet: "PI",
							axis: "ROW",
							action: "INSERT",
							position: 1,
							count: 2,
						},
					],
				},
				{ kind: "CELLS", edits: [{ sheet: "PI", address: "B7", value: 3 }] },
				{
					kind: "STRUCTURE",
					operations: [
						{
							sheet: "PI",
							axis: "COLUMN",
							action: "INSERT",
							position: 1,
							count: 1,
						},
					],
				},
			],
			edits: [{ sheet: "PI", address: "B3", style: { italic: true } }],
		},
	);
	const book = new ExcelJS.Workbook();
	await book.xlsx.load(copy as never);
	const sheet = book.getWorksheet("PI")!;
	expect(sheet.getCell("B3").value).toBe("Edited number");
	expect(sheet.getCell("B3").font.italic).toBe(true);
	expect(sheet.getCell("C7").value).toBe(3);
	expect(sheet.getCell("E7").value).toMatchObject({ formula: "C7*D7" });
	expect(sheet.headerFooter.oddHeader).toBe("&CCopy");
	const zip = await JSZip.loadAsync(copy);
	expect(await zip.file("xl/worksheets/sheet1.xml")!.async("string")).toContain(
		'id="10"',
	);
});

function zipFixture(entries: { name: string; bytes: Buffer }[]) {
	const locals: Buffer[] = [];
	const directory: Buffer[] = [];
	let offset = 0;
	for (const entry of entries) {
		const name = Buffer.from(entry.name);
		const compressed = deflateRawSync(entry.bytes);
		let crc = 0xffffffff;
		for (const byte of entry.bytes) {
			crc ^= byte;
			for (let bit = 0; bit < 8; bit++)
				crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
		}
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(8, 8);
		local.writeUInt32LE((crc ^ 0xffffffff) >>> 0, 14);
		local.writeUInt32LE(compressed.length, 18);
		local.writeUInt32LE(entry.bytes.length, 22);
		local.writeUInt16LE(name.length, 26);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(20, 4);
		local.copy(central, 6, 4, 30);
		central.writeUInt32LE(offset, 42);
		locals.push(local, name, compressed);
		directory.push(central, name);
		offset += local.length + name.length + compressed.length;
	}
	const index = Buffer.concat(directory);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(index.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...locals, index, end]);
}

test("XLSX package validation rejects macros, orphan external link parts, duplicate entries and expansion limits", async () => {
	const archive = await Open.buffer(await template());
	const entries = await Promise.all(
		archive.files
			.filter((file) => file.type !== "Directory")
			.map(async (file) => ({ name: file.path, bytes: await file.buffer() })),
	);
	const valid = zipFixture(entries);
	expect(
		(await readSalesOrderDocumentTemplate(valid, bindings)).sheet.name,
	).toBe("PI");
	for (const name of [
		"xl/vbaProject.bin",
		"xl/externalLinks/externalLink1.xml",
		"../outside.xml",
		"/outside.xml",
		"C:\\outside.xml",
		"xl\\outside.xml",
		"xl/workbook.xml",
	]) {
		await expect(
			readSalesOrderDocumentTemplate(
				zipFixture([...entries, { name, bytes: Buffer.from("fixture") }]),
				bindings,
			),
		).rejects.toThrow();
	}
	await expect(
		readSalesOrderDocumentTemplate(
			zipFixture([
				...entries,
				{ name: "xl/large.xml", bytes: Buffer.alloc(64 * 1024 * 1024 + 1) },
			]),
			bindings,
		),
	).rejects.toThrow();
	await expect(
		readSalesOrderDocumentTemplate(
			zipFixture([
				...entries,
				...Array.from({ length: 1001 }, (_, index) => ({
					name: `extra/${index}.xml`,
					bytes: Buffer.alloc(0),
				})),
			]),
			bindings,
		),
	).rejects.toThrow();
}, 30000);

test("conditional threshold formulas survive ordinary editing printing filling and repeated structure conversion", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Order";
	sheet.addConditionalFormatting({
		ref: "C3:C8",
		rules: [
			{
				type: "colorScale",
				priority: 1,
				cfvo: [
					{ type: "formula", value: 0 },
					{ type: "num", value: 20 },
				],
				color: [{ argb: "FFFF0000" }, { argb: "FF00FF00" }],
			},
		],
	});
	const archive = await JSZip.loadAsync(await book.xlsx.writeBuffer());
	const xml = await archive.file("xl/worksheets/sheet1.xml")!.async("string");
	archive.file(
		"xl/worksheets/sheet1.xml",
		xml.replace('type="formula" val="0"', 'type="formula" val="SUM($A$1:A2)"'),
	);
	const input = await archive.generateAsync({ type: "nodebuffer" });
	const mapping = { sheet: "PI", cells: { A1: "order.number" } };
	const edited = await editSalesOrderDocumentTemplate(input, mapping, [
		{ sheet: "PI", address: "B1", value: "Edited" },
	]);
	const printed = await applySalesOrderDocumentPrintSettings(edited, mapping, [
		{ sheet: "PI", paperSize: "A4" },
	]);
	const filled = await renderSalesOrderDocumentXlsx(printed, mapping, {
		...snapshot,
		items: [],
	});
	for (const bytes of [edited, printed, filled]) {
		const zip = await JSZip.loadAsync(bytes);
		expect(
			await zip.file("xl/worksheets/sheet1.xml")!.async("string"),
		).toContain('type="formula" val="SUM($A$1:A2)"');
		const read = await readSalesOrderDocumentTemplate(bytes, mapping);
		expect(
			Reflect.get(read.sheet.model, "conditionalFormattings"),
		).toMatchObject([
			{ rules: [{ cfvo: [{ value: "SUM($A$1:A2)" }, { value: 20 }] }] },
		]);
	}
	const shifted = await restructureSalesOrderDocumentTemplate(filled, mapping, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 2 },
	]);
	const final = await editSalesOrderDocumentTemplate(
		shifted.content,
		shifted.bindings,
		[{ sheet: "PI", address: "B1", value: "Again" }],
	);
	expect(
		await (await JSZip.loadAsync(final))
			.file("xl/worksheets/sheet1.xml")!
			.async("string"),
	).toContain('type="formula" val="SUM($A$3:A4)"');
	expect(
		await archive.file("xl/worksheets/sheet1.xml")!.async("string"),
	).toContain('type="formula" val="SUM($A$1:A2)"');
});

test("XLSX document fills template cells while preserving styles and literal text", async () => {
	const input = await template();
	const output = await renderSalesOrderDocumentXlsx(input, bindings, snapshot);
	const result = new ExcelJS.Workbook();
	await result.xlsx.load(Uint8Array.from(output).buffer);
	const sheet = result.getWorksheet("PI");
	if (!sheet) throw new Error("Generated sheet missing");
	expect(sheet.getCell("A1").value).toBe("SO-1");
	expect(sheet.getCell("A1").font).toMatchObject({ bold: true, size: 18 });
	expect(sheet.getCell("B2").value).toBe(snapshot.customer.name);
	expect(sheet.getCell("C2").master.address).toBe("B2");
	expect(sheet.getCell("A5").value).toBe("真实产品");
	expect(sheet.getCell("B5").value).toBe(0.001);
	expect(sheet.getCell("C5").numFmt).toBe("0.00");
	expect(sheet.getCell("C6").value).toBe("");
	expect(sheet.getCell("D5").formula).toBe("B5*C5");
	expect(sheet.getCell("D8").value).toBe("Footer");
	expect(sheet.getCell("D9").value).toBe(999999999999.99);
	expect(sheet.pageSetup.orientation).toBe("landscape");
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(input).buffer);
	expect(original.getWorksheet("PI")?.getCell("A1").value).toBe("Original");
});

test("generated workbook grid reads actual values and marks merged cells and uncalculated formulas", async () => {
	const bytes = await renderSalesOrderDocumentXlsx(
		await template(),
		bindings,
		snapshot,
	);
	const grid = await salesOrderDocumentGrid(bytes, {
		rowStart: 1,
		columnStart: 1,
		rowCount: 50,
		columnCount: 20,
	});
	const cells = grid.rows.flatMap((row) => row.cells);
	expect(grid.sheets).toEqual(["PI"]);
	expect(cells.find((cell) => cell.address === "A1")?.text).toBe("SO-1");
	expect(cells.find((cell) => cell.address === "A1")?.appearance).toMatchObject(
		{ bold: true, fontSize: 18 },
	);
	expect(cells.find((cell) => cell.address === "B2")?.text).toBe(
		snapshot.customer.name,
	);
	expect(cells.find((cell) => cell.address === "C2")).toMatchObject({
		text: "",
		mergedInto: "B2",
		isCovered: true,
	});
	expect(cells.find((cell) => cell.address === "B2")).toMatchObject({
		rowSpan: 1,
		columnSpan: 2,
		isCovered: false,
	});
	expect(cells.find((cell) => cell.address === "D5")).toMatchObject({
		formula: "B5*C5",
		needsCalculation: true,
	});
	const region = await salesOrderDocumentGrid(bytes, {
		sheet: "PI",
		rowStart: 2,
		columnStart: 2,
		rowCount: 1,
		columnCount: 2,
	});
	expect(
		region.rows.flatMap((row) => row.cells.map((cell) => cell.address)),
	).toEqual(["B2", "C2"]);
	const clipped = await salesOrderDocumentGrid(bytes, {
		rowStart: 2,
		columnStart: 3,
		rowCount: 1,
		columnCount: 1,
	});
	expect(clipped.rows[0]?.cells[0]).toMatchObject({
		address: "C2",
		text: snapshot.customer.name,
		mergedInto: "B2",
		isCovered: false,
		rowSpan: 1,
		columnSpan: 1,
	});
	await expect(
		salesOrderDocumentGrid(bytes, {
			sheet: "missing",
			rowStart: 1,
			columnStart: 1,
			rowCount: 1,
			columnCount: 1,
		}),
	).rejects.toThrow();
});

test("merged regions crossing row and column pages preserve the master once per region", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("Merged");
	sheet.mergeCells("S49:V52");
	sheet.getCell("S49").value = { formula: "1+1" };
	const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
	const first = await salesOrderDocumentGrid(bytes, {
		rowStart: 1,
		columnStart: 1,
		rowCount: 50,
		columnCount: 20,
	});
	expect(
		first.rows
			.flatMap((row) => row.cells)
			.find((cell) => cell.address === "S49"),
	).toMatchObject({
		rowSpan: 2,
		columnSpan: 2,
		isCovered: false,
		needsCalculation: true,
	});
	const next = await salesOrderDocumentGrid(bytes, {
		rowStart: 51,
		columnStart: 21,
		rowCount: 50,
		columnCount: 20,
	});
	expect(next.rows[0]?.cells[0]).toMatchObject({
		address: "U51",
		mergedInto: "S49",
		rowSpan: 2,
		columnSpan: 2,
		isCovered: false,
		formula: "1+1",
		needsCalculation: true,
	});
	expect(
		next.rows.flatMap((row) => row.cells).filter((cell) => !cell.isCovered),
	).toHaveLength(1);
});

test("grid formats numeric and cached formula values while retaining literal text and UTC dates", async () => {
	for (const date1904 of [false, true]) {
		const workbook = new ExcelJS.Workbook();
		workbook.properties.date1904 = date1904;
		const sheet = workbook.addWorksheet("Formats");
		const values = [
			{ value: 1234.5, fmt: '"$"#,##0.00', expected: "$1,234.50" },
			{ value: 0.125, fmt: "0.0%", expected: "12.5%" },
			{
				value: new Date("2026-10-10T09:30:00Z"),
				fmt: "yyyy-mm-dd hh:mm",
				expected: "2026-10-10 09:30",
			},
			{ value: { formula: "1+1", result: 2 }, fmt: "0.00", expected: "2.00" },
			{ value: "=literal", fmt: "0.00", expected: "=literal" },
			{ value: 42, fmt: '"', expected: "42" },
		];
		for (const [index, item] of values.entries()) {
			sheet.getCell(index + 1, 1).value = item.value;
			sheet.getCell(index + 1, 1).numFmt = item.fmt;
		}
		const grid = await salesOrderDocumentGrid(
			Buffer.from(await workbook.xlsx.writeBuffer()),
			{
				rowStart: 1,
				columnStart: 1,
				rowCount: 50,
				columnCount: 20,
			},
		);
		expect(grid.rows.map((row) => row.cells[0]?.formattedText)).toEqual(
			values.map((item) => item.expected),
		);
		expect(grid.rows[0]?.cells[0]?.text).toBe("1234.5");
		expect(grid.rows[0]?.cells[0]?.rawValue).toBe(1234.5);
		expect(grid.rows[4]?.cells[0]?.rawValue).toBe("=literal");
		expect(grid.rows[3]?.cells[0]?.needsCalculation).toBe(false);
		expect(grid.rows[5]?.cells[0]?.formatError).toBe(true);
	}
});

test("hidden rows and columns preserve merged content in the first visible cell", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("Hidden");
	sheet.getColumn(2).width = 24;
	sheet.getRow(2).height = 36;
	sheet.mergeCells("A1:C3");
	sheet.getCell("A1").value = "MERGED-VISIBLE";
	sheet.getRow(1).hidden = true;
	sheet.getColumn(1).hidden = true;
	const grid = await salesOrderDocumentGrid(
		Buffer.from(await workbook.xlsx.writeBuffer()),
		{
			rowStart: 1,
			columnStart: 1,
			rowCount: 50,
			columnCount: 20,
		},
	);
	expect(grid.rows[0]?.hidden).toBe(true);
	expect(grid.columns[0]?.hidden).toBe(true);
	expect(grid.columns[1]?.width).toBe(24);
	expect(grid.rows[1]?.height).toBe(36);
	expect(grid.rows[1]?.cells[1]).toMatchObject({
		address: "B2",
		formattedText: "MERGED-VISIBLE",
		rowSpan: 2,
		columnSpan: 2,
		isCovered: false,
	});
	expect(grid.rows[2]?.cells[2]?.isCovered).toBe(true);
});

test("XLSX template rejects invalid packages, mappings and insufficient rows", async () => {
	const input = await template();
	await expect(
		readSalesOrderDocumentTemplate(Buffer.from("not xlsx"), bindings),
	).rejects.toThrow();
	for (const invalid of [
		{ ...bindings, sheet: "missing" },
		{ ...bindings, cells: { C2: "customer.name" } },
		{ ...bindings, cells: { XFE1: "order.number" } },
		{ ...bindings, cells: { A5: "order.number" } },
	])
		await expect(
			readSalesOrderDocumentTemplate(input, invalid),
		).rejects.toThrow();
	await expect(
		renderSalesOrderDocumentXlsx(
			input,
			{ ...bindings, items: { ...bindings.items, capacity: 1 } },
			{ ...snapshot, items: [...snapshot.items, ...snapshot.items] },
		),
	).rejects.toThrow();
	await expect(
		renderSalesOrderDocumentXlsx(
			input,
			{ sheet: "PI", cells: bindings.cells },
			snapshot,
		),
	).rejects.toThrow();
	await expect(
		renderSalesOrderDocumentXlsx(input, bindings, {
			...snapshot,
			order: { ...snapshot.order, totalAmount: "99999999999999999.99" },
		}),
	).rejects.toThrow();
});

test("grid defaults to the first visible worksheet and rejects hidden sheet selection", async () => {
	const workbook = new ExcelJS.Workbook();
	workbook.addWorksheet("Hidden", { state: "hidden" }).getCell("A1").value =
		"HIDDEN";
	workbook
		.addWorksheet("VeryHidden", { state: "veryHidden" })
		.getCell("A1").value = "VERY-HIDDEN";
	workbook.addWorksheet("Visible").getCell("A1").value = "VISIBLE";
	const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
	const range = { rowStart: 1, columnStart: 1, rowCount: 50, columnCount: 20 };
	const grid = await salesOrderDocumentGrid(bytes, range);
	expect(grid.sheet).toBe("Visible");
	expect(grid.sheets).toEqual(["Visible"]);
	expect(grid.rows[0]?.cells[0]?.text).toBe("VISIBLE");
	for (const sheet of ["Hidden", "VeryHidden"])
		await expect(
			salesOrderDocumentGrid(bytes, { ...range, sheet }),
		).rejects.toThrow("工作表不可见");
});

test("grid reads safe cell font, fill, border and alignment metadata", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("Appearance");
	const cell = sheet.getCell("A1");
	cell.value = "Styled";
	cell.font = {
		name: "Arial",
		size: 16,
		bold: true,
		italic: true,
		underline: true,
		strike: true,
		color: { argb: "FF123456" },
	};
	cell.fill = {
		type: "pattern",
		pattern: "solid",
		fgColor: { argb: "FFABCDEF" },
	};
	cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
	cell.border = {
		top: { style: "double", color: { argb: "FF102030" } },
		bottom: { style: "mediumDashed" },
	};
	sheet.getCell("B1").value = 12;
	const grid = await salesOrderDocumentGrid(
		Buffer.from(await workbook.xlsx.writeBuffer()),
		{
			rowStart: 1,
			columnStart: 1,
			rowCount: 50,
			columnCount: 20,
		},
	);
	expect(grid.rows[0]?.cells[0]?.appearance).toMatchObject({
		fontFamily: "Arial",
		fontSize: 16,
		bold: true,
		italic: true,
		underline: true,
		strike: true,
		textColor: "#123456",
		fillColor: "#ABCDEF",
		horizontal: "center",
		vertical: "middle",
		wrapText: true,
		borders: {
			top: { style: "double", width: 3, color: "#102030" },
			bottom: { style: "dashed", width: 2, color: "#000000" },
		},
	});
	expect(grid.rows[0]?.cells[1]?.appearance.horizontal).toBe("right");
});

test("grid resolves actual custom theme colors and luminance tint", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("Theme");
	const xml = (
		await Bun.file(
			new URL(
				"../node_modules/exceljs/lib/xlsx/xml/theme1.xml",
				import.meta.url,
			),
		).text()
	).replace("4F81BD", "FF0000");
	workbook.model = {
		...workbook.model,
		themes: Object.assign([], { theme1: xml }),
	};
	const actualSheet = workbook.getWorksheet(sheet.name);
	if (!actualSheet) throw new Error("Theme sheet missing");
	actualSheet.getCell("A1").value = "Theme";
	actualSheet.getCell("A1").font = { color: { theme: 0 } };
	actualSheet.getCell("A1").fill = {
		type: "pattern",
		pattern: "solid",
		fgColor: Object.assign({ theme: 4 }, { tint: 0.5 }),
	};
	actualSheet.getCell("A1").border = {
		bottom: {
			style: "thin",
			color: Object.assign({ theme: 4 }, { tint: -0.5 }),
		},
	};
	const grid = await salesOrderDocumentGrid(
		Buffer.from(await workbook.xlsx.writeBuffer()),
		{
			rowStart: 1,
			columnStart: 1,
			rowCount: 50,
			columnCount: 20,
		},
	);
	expect(grid.rows[0]?.cells[0]?.appearance).toMatchObject({
		textColor: "#FFFFFF",
		fillColor: "#ff8080",
		borders: { bottom: { color: "#800000" } },
	});
	workbook.model = {
		...workbook.model,
		themes: Object.assign([], {
			theme1:
				'<!DOCTYPE theme SYSTEM "https://example.test/never-read"><theme />',
		}),
	};
	expect(salesOrderDocumentTheme(workbook)({ theme: 4 })).toBeNull();
});

test("grid preserves literal rich text runs with individual font styles", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("RichText");
	sheet.getCell("A1").value = {
		richText: [
			{ text: "Normal " },
			{ text: "Bold", font: { bold: true, color: { argb: "FFFF0000" } } },
			{ text: '<img src=x onerror="alert(1)">', font: { italic: true } },
		],
	};
	const grid = await salesOrderDocumentGrid(
		Buffer.from(await workbook.xlsx.writeBuffer()),
		{
			rowStart: 1,
			columnStart: 1,
			rowCount: 50,
			columnCount: 20,
		},
	);
	expect(grid.rows[0]?.cells[0]?.richText.map((run) => run.text)).toEqual([
		"Normal ",
		"Bold",
		'<img src=x onerror="alert(1)">',
	]);
	expect(grid.rows[0]?.cells[0]?.richText[1]?.appearance).toMatchObject({
		bold: true,
		textColor: "#FF0000",
	});
	expect(grid.rows[0]?.cells[0]?.richText[2]?.appearance.italic).toBe(true);
});

test("cell edits preserve the source, styles and untouched formulas with repeatable output", async () => {
	const source = await template();
	const original = Buffer.from(source);
	const edits = [
		{ sheet: "PI", address: "A1", value: "=literal" },
		{ sheet: "PI", address: "D8", value: null },
		{ sheet: "PI", address: "A3", value: { formula: "SUM(B5:B8)" } },
	];
	const edited = await editSalesOrderDocumentTemplate(source, bindings, edits);
	const repeated = await editSalesOrderDocumentTemplate(
		source,
		bindings,
		edits,
	);
	expect(edited.equals(repeated)).toBe(true);
	expect(source.equals(original)).toBe(true);
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(edited).buffer);
	const sheet = workbook.getWorksheet("PI");
	expect(sheet?.getCell("A1").value).toBe("=literal");
	expect(sheet?.getCell("A1").font).toMatchObject({ bold: true, size: 18 });
	expect(sheet?.getCell("D8").value).toBeNull();
	expect(sheet?.getCell("D5").formula).toBe("B5*C5");
	expect(sheet?.getCell("A3").formula).toBe("SUM(B5:B8)");
	expect(sheet?.getCell("A3").result).toBeUndefined();
	const grid = await salesOrderDocumentGrid(edited, {
		rowStart: 1,
		columnStart: 1,
		rowCount: 50,
		columnCount: 20,
	});
	expect(grid.rows[2]?.cells[0]).toMatchObject({
		formula: "SUM(B5:B8)",
		needsCalculation: true,
	});
	for (const invalid of [
		[{ sheet: "PI", address: "C2", value: "slave" }],
		[{ sheet: "PI", address: "XFE1", value: 1 }],
		[{ sheet: "PI", address: "A1048577", value: 1 }],
		[{ sheet: "missing", address: "A1", value: 1 }],
		[edits[0], edits[0]],
		[{ sheet: "PI", address: "A1", value: "x", extra: true }],
		[{ sheet: "PI", address: "A1", value: { formula: "=SUM(A2:A3)" } }],
		[{ sheet: "PI", address: "A1", value: { formula: " " } }],
		[
			{
				sheet: "PI",
				address: "A1",
				value: { formula: "SUM(A2:A3)", result: 100 },
			},
		],
	])
		await expect(
			editSalesOrderDocumentTemplate(source, bindings, invalid),
		).rejects.toThrow();
});

test("edited and generated workbooks discard stale cached results while preserving shared formula expressions", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Original";
	sheet.getCell("D5").value = { formula: "B5*C5", result: 900 };
	sheet.fillFormula("E5:E6", "B5+C5", [800, 700]);
	sheet.getCell("E6").font = { bold: true };
	book.addWorksheet("Other").getCell("A1").value = {
		formula: "PI!D5",
		result: 900,
	};
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const edited = await editSalesOrderDocumentTemplate(source, bindings, [
		{ sheet: "PI", address: "E5", value: { formula: "1+2" } },
	]);
	const generated = await renderSalesOrderDocumentXlsx(
		source,
		bindings,
		snapshot,
	);
	for (const bytes of [edited, generated]) {
		const next = new ExcelJS.Workbook();
		await next.xlsx.load(Uint8Array.from(bytes).buffer);
		expect(next.getWorksheet("PI")?.getCell("D5").formula).toBe("B5*C5");
		expect(next.getWorksheet("PI")?.getCell("D5").result).toBeUndefined();
		expect(next.getWorksheet("PI")?.getCell("E6").formula).toBe("B6+C6");
		expect(next.getWorksheet("PI")?.getCell("E6").result).toBeUndefined();
		expect(next.getWorksheet("PI")?.getCell("E6").font.bold).toBe(true);
		expect(next.getWorksheet("Other")?.getCell("A1").result).toBeUndefined();
		const grid = await salesOrderDocumentGrid(bytes, {
			sheet: "PI",
			rowStart: 5,
			columnStart: 4,
			rowCount: 2,
			columnCount: 2,
		});
		expect(grid.rows[0]?.cells[0]?.needsCalculation).toBe(true);
	}
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(source).buffer);
	expect(original.getWorksheet("PI")?.getCell("D5").result).toBe(900);
	const changed = new ExcelJS.Workbook();
	await changed.xlsx.load(Uint8Array.from(edited).buffer);
	expect(changed.getWorksheet("PI")?.getCell("E5").formula).toBe("1+2");
});

test("format-only cell edits preserve values and formulas while patching individual styles", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Original";
	sheet.getCell("D5").value = { formula: "B5*C5", result: 50 };
	sheet.getCell("D5").font = { bold: true, name: "Arial", size: 14 };
	sheet.getCell("D5").border = { bottom: { style: "double" } };
	sheet.getCell("D5").numFmt = "0.00";
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const edits = [
		{
			sheet: "PI",
			address: "D5",
			style: {
				bold: false,
				italic: true,
				fontSize: 18,
				textColor: "#ff0000",
				fillColor: "#00ff00",
				horizontal: "center",
				wrapText: true,
			},
		},
	];
	const edited = await editSalesOrderDocumentTemplate(source, bindings, edits);
	expect(await editSalesOrderDocumentTemplate(source, bindings, edits)).toEqual(
		edited,
	);
	const next = new ExcelJS.Workbook();
	await next.xlsx.load(Uint8Array.from(edited).buffer);
	const cell = next.getWorksheet("PI")?.getCell("D5");
	expect(cell?.formula).toBe("B5*C5");
	expect(cell?.font.bold ?? false).toBe(false);
	expect(cell?.font).toMatchObject({
		italic: true,
		name: "Arial",
		size: 18,
		color: { argb: "FFFF0000" },
	});
	expect(cell?.border.bottom?.style).toBe("double");
	expect(cell?.numFmt).toBe("0.00");
	expect(cell?.alignment).toMatchObject({
		horizontal: "center",
		wrapText: true,
	});
	const grid = await salesOrderDocumentGrid(edited, {
		rowStart: 5,
		columnStart: 4,
		rowCount: 1,
		columnCount: 1,
	});
	expect(grid.rows[0]?.cells[0]?.appearance).toMatchObject({
		bold: false,
		italic: true,
		fontSize: 18,
		textColor: "#FF0000",
		fillColor: "#00FF00",
	});
	for (const invalid of [
		{},
		{ fontSize: 0 },
		{ textColor: "red" },
		{ unknown: true },
	]) {
		await expect(
			editSalesOrderDocumentTemplate(source, bindings, [
				{ sheet: "PI", address: "D5", style: invalid },
			]),
		).rejects.toThrow();
	}
});

test("underline and strike edits preserve unrelated font settings and support removal", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Original";
	sheet.getCell("B1").font = {
		name: "Arial",
		size: 14,
		bold: true,
		underline: "double",
		strike: true,
	};
	sheet.getCell("B1").value = { formula: "1+2", result: 3 };
	const source = Buffer.from(await book.xlsx.writeBuffer());
	for (const enabled of [true, false]) {
		const edits = [
			{
				sheet: "PI",
				address: "B1",
				style: { underline: enabled, strike: enabled },
			},
		];
		const bytes = await editSalesOrderDocumentTemplate(source, bindings, edits);
		expect(
			await editSalesOrderDocumentTemplate(source, bindings, edits),
		).toEqual(bytes);
		const next = new ExcelJS.Workbook();
		await next.xlsx.load(Uint8Array.from(bytes).buffer);
		const cell = next.getWorksheet("PI")?.getCell("B1");
		expect(cell?.font).toMatchObject({ name: "Arial", size: 14, bold: true });
		expect(
			Boolean(cell?.font.underline && cell.font.underline !== "none"),
		).toBe(enabled);
		expect(cell?.font.strike === true).toBe(enabled);
		expect(cell?.formula).toBe("1+2");
		const grid = await salesOrderDocumentGrid(bytes, {
			rowStart: 1,
			columnStart: 2,
			rowCount: 1,
			columnCount: 1,
		});
		expect(grid.rows[0]?.cells[0]?.appearance).toMatchObject({
			underline: enabled,
			strike: enabled,
			bold: true,
		});
	}
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(source).buffer);
	expect(original.getWorksheet("PI")?.getCell("B1").font.underline).toBe(
		"double",
	);
});

test("number format edits preserve numeric values and both Excel date systems", async () => {
	for (const date1904 of [false, true]) {
		const book = new ExcelJS.Workbook();
		book.properties.date1904 = date1904;
		const sheet = book.addWorksheet("PI");
		sheet.getCell("A1").value = "Original";
		sheet.getCell("E1").value = 0.125;
		sheet.getCell("E2").value = new Date("2026-10-10T09:30:00Z");
		sheet.getCell("E2").numFmt = "yyyy-mm-dd";
		const bytes = Buffer.from(await book.xlsx.writeBuffer());
		const edited = await editSalesOrderDocumentTemplate(bytes, bindings, [
			{ sheet: "PI", address: "E1", style: { numberFormat: "0.0%" } },
			{
				sheet: "PI",
				address: "E2",
				style: { numberFormat: "yyyy-mm-dd hh:mm" },
			},
		]);
		const grid = await salesOrderDocumentGrid(edited, {
			rowStart: 1,
			columnStart: 5,
			rowCount: 2,
			columnCount: 1,
		});
		expect(grid.date1904).toBe(date1904);
		expect(grid.rows[0]?.cells[0]).toMatchObject({
			rawValue: 0.125,
			formattingValue: 0.125,
			formattedText: "12.5%",
			numberFormat: "0.0%",
		});
		expect(grid.rows[1]?.cells[0]?.formattedText).toBe("2026-10-10 09:30");
		expect(grid.rows[1]?.cells[0]?.formattingValue).toBeCloseTo(
			46305.395833333336 - (date1904 ? 1462 : 0),
		);
		const next = new ExcelJS.Workbook();
		await next.xlsx.load(Uint8Array.from(edited).buffer);
		expect(next.getWorksheet("PI")?.getCell("E1").value).toBe(0.125);
		expect(next.getWorksheet("PI")?.getCell("E2").value).toEqual(
			new Date("2026-10-10T09:30:00Z"),
		);
	}
});

test("border patches clear one side and preserve other borders, values and formulas", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Original";
	sheet.getCell("D5").value = { formula: "1+2", result: 3 };
	sheet.getCell("D5").border = {
		bottom: { style: "thin", color: { argb: "FF00FF00" } },
		left: { style: "medium", color: { argb: "FF0000FF" } },
	};
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const edits = [
		{
			sheet: "PI",
			address: "D5",
			style: {
				borders: { bottom: null, top: { style: "double", color: "#ff0000" } },
			},
		},
	];
	const edited = await editSalesOrderDocumentTemplate(source, bindings, edits);
	expect(await editSalesOrderDocumentTemplate(source, bindings, edits)).toEqual(
		edited,
	);
	const next = new ExcelJS.Workbook();
	await next.xlsx.load(Uint8Array.from(edited).buffer);
	const cell = next.getWorksheet("PI")?.getCell("D5");
	expect(cell?.formula).toBe("1+2");
	expect(cell?.border.top).toMatchObject({
		style: "double",
		color: { argb: "FFFF0000" },
	});
	expect(cell?.border.bottom?.style).toBeUndefined();
	expect(cell?.border.left).toMatchObject({
		style: "medium",
		color: { argb: "FF0000FF" },
	});
	const grid = await salesOrderDocumentGrid(edited, {
		rowStart: 5,
		columnStart: 4,
		rowCount: 1,
		columnCount: 1,
	});
	expect(grid.rows[0]?.cells[0]?.appearance.borders).toMatchObject({
		top: { style: "double", width: 3, color: "#FF0000" },
		bottom: null,
		left: { style: "solid", width: 2, color: "#0000FF" },
	});
	for (const invalid of [
		{},
		{ diagonal: null },
		{ top: { style: "invalid", color: "#000000" } },
		{ top: { style: "thin", color: "red" } },
	])
		await expect(
			editSalesOrderDocumentTemplate(source, bindings, [
				{ sheet: "PI", address: "D5", style: { borders: invalid } },
			]),
		).rejects.toThrow();
});

test("row and column dimension edits preserve content and reject conflicting dimensions", async () => {
	const source = await template();
	const edits = [
		{ sheet: "PI", address: "D5", style: { rowHeight: 36, columnWidth: 24 } },
		{ sheet: "PI", address: "D6", style: { columnWidth: 24 } },
	];
	const bytes = await editSalesOrderDocumentTemplate(source, bindings, edits);
	expect(await editSalesOrderDocumentTemplate(source, bindings, edits)).toEqual(
		bytes,
	);
	const book = new ExcelJS.Workbook();
	await book.xlsx.load(Uint8Array.from(bytes).buffer);
	const sheet = book.getWorksheet("PI");
	expect(sheet?.getRow(5).height).toBe(36);
	expect(sheet?.getColumn(4).width).toBe(24);
	expect(sheet?.getCell("D5").formula).toBe("B5*C5");
	expect(sheet?.getCell("A1").value).toBe("Original");
	const grid = await salesOrderDocumentGrid(bytes, {
		rowStart: 5,
		columnStart: 4,
		rowCount: 2,
		columnCount: 1,
	});
	expect(grid.rows[0]?.height).toBe(36);
	expect(grid.columns[0]?.width).toBe(24);
	for (const invalid of [
		[{ sheet: "PI", address: "D5", style: { rowHeight: 0 } }],
		[{ sheet: "PI", address: "D5", style: { columnWidth: 256 } }],
		[edits[0], { sheet: "PI", address: "E5", style: { rowHeight: 40 } }],
		[edits[0], { sheet: "PI", address: "D6", style: { columnWidth: 25 } }],
	])
		await expect(
			editSalesOrderDocumentTemplate(source, bindings, invalid),
		).rejects.toThrow();
});

test("export print settings preserve content and escape literal header controls", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Original";
	sheet.headerFooter.oddFooter = "Original footer";
	sheet.pageSetup.orientation = "landscape";
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const settings = [
		{ sheet: "PI", paperSize: "A4", header: "Company &P", footer: null },
	];
	const result = await applySalesOrderDocumentPrintSettings(
		source,
		bindings,
		settings,
	);
	expect(
		await applySalesOrderDocumentPrintSettings(source, bindings, settings),
	).toEqual(result);
	const next = new ExcelJS.Workbook();
	await next.xlsx.load(Uint8Array.from(result).buffer);
	const updated = next.getWorksheet("PI");
	expect(updated?.getCell("A1").value).toBe("Original");
	expect(updated?.pageSetup).toMatchObject({
		paperSize: 9,
		orientation: "landscape",
	});
	expect(updated?.headerFooter.oddHeader).toBe("&CCompany &&P");
	expect(updated?.headerFooter.oddFooter ?? "").toBe("");
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(source).buffer);
	expect(original.getWorksheet("PI")?.headerFooter.oddFooter).toBe(
		"Original footer",
	);
	for (const invalid of [
		[],
		[{ sheet: "PI" }],
		[{ sheet: "Missing", header: "Text" }],
		[{ sheet: "PI", paperSize: "Unknown" }],
	]) {
		await expect(
			applySalesOrderDocumentPrintSettings(source, bindings, invalid),
		).rejects.toThrow();
	}
});

test("freeze edits preserve view preferences and reject conflicting sheet changes", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Original";
	sheet.views = [{ state: "normal", zoomScale: 80, showGridLines: false }];
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const frozen = await editSalesOrderDocumentTemplate(source, bindings, [
		{ sheet: "PI", address: "C3", freeze: true },
	]);
	expect(
		(
			await salesOrderDocumentGrid(frozen, {
				rowStart: 1,
				columnStart: 1,
				rowCount: 5,
				columnCount: 5,
			})
		).freeze,
	).toEqual({ rows: 2, columns: 2 });
	const read = new ExcelJS.Workbook();
	await read.xlsx.load(Uint8Array.from(frozen).buffer);
	expect(read.getWorksheet("PI")?.views[0]).toMatchObject({
		state: "frozen",
		xSplit: 2,
		ySplit: 2,
		topLeftCell: "C3",
		zoomScale: 80,
		showGridLines: false,
	});
	const rendered = await renderSalesOrderDocumentXlsx(
		frozen,
		bindings,
		snapshot,
	);
	await read.xlsx.load(Uint8Array.from(rendered).buffer);
	expect(read.getWorksheet("PI")?.views[0]).toMatchObject({
		state: "frozen",
		xSplit: 2,
		ySplit: 2,
	});
	const normal = await editSalesOrderDocumentTemplate(frozen, bindings, [
		{ sheet: "PI", address: "C3", freeze: false },
	]);
	expect(
		(
			await salesOrderDocumentGrid(normal, {
				rowStart: 1,
				columnStart: 1,
				rowCount: 5,
				columnCount: 5,
			})
		).freeze,
	).toBeNull();
	await read.xlsx.load(Uint8Array.from(normal).buffer);
	expect(read.getWorksheet("PI")?.views[0]).toMatchObject({
		state: "normal",
		zoomScale: 80,
		showGridLines: false,
	});
	expect(
		Reflect.get(read.getWorksheet("PI")?.views[0] ?? {}, "xSplit"),
	).toBeUndefined();
	await expect(
		editSalesOrderDocumentTemplate(source, bindings, [
			{ sheet: "PI", address: "A1", freeze: true },
		]),
	).rejects.toThrow("第一个单元格");
	await expect(
		editSalesOrderDocumentTemplate(source, bindings, [
			{ sheet: "PI", address: "C3", freeze: true },
			{ sheet: "PI", address: "B2", freeze: false },
		]),
	).rejects.toThrow();
	await read.xlsx.load(Uint8Array.from(source).buffer);
	expect(read.getWorksheet("PI")?.views[0]?.state).toBe("normal");
	const noViewBook = new ExcelJS.Workbook();
	noViewBook.addWorksheet("PI").getCell("A1").value = "Original";
	const noView = Buffer.from(await noViewBook.xlsx.writeBuffer());
	expect(
		(
			await salesOrderDocumentGrid(noView, {
				rowStart: 1,
				columnStart: 1,
				rowCount: 1,
				columnCount: 1,
			})
		).freeze,
	).toBeNull();
	const frozenNoView = await editSalesOrderDocumentTemplate(noView, bindings, [
		{ sheet: "PI", address: "B2", freeze: true },
	]);
	expect(
		(
			await salesOrderDocumentGrid(frozenNoView, {
				rowStart: 1,
				columnStart: 1,
				rowCount: 1,
				columnCount: 1,
			})
		).freeze,
	).toEqual({ rows: 1, columns: 1 });
});

test("freeze-only edits accept a merged subordinate position without editing merged content", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Merged content";
	sheet.mergeCells("A1:C3");
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const mapping = { sheet: "PI", cells: { A1: "order.number" } };
	const output = await editSalesOrderDocumentTemplate(source, mapping, [
		{ sheet: "PI", address: "B2", freeze: true },
	]);
	const read = new ExcelJS.Workbook();
	await read.xlsx.load(Uint8Array.from(output).buffer);
	expect(read.getWorksheet("PI")?.views[0]).toMatchObject({
		state: "frozen",
		xSplit: 1,
		ySplit: 1,
	});
	expect(read.getWorksheet("PI")?.getCell("B2").master.address).toBe("A1");
	expect(read.getWorksheet("PI")?.getCell("A1").value).toBe("Merged content");
	for (const extra of [
		{ value: "Overwrite" },
		{ style: { bold: true } },
		{ merge: null },
	]) {
		await expect(
			editSalesOrderDocumentTemplate(source, mapping, [
				{ sheet: "PI", address: "B2", freeze: true, ...extra },
			]),
		).rejects.toThrow("主单元格");
	}
	const normal = await editSalesOrderDocumentTemplate(output, mapping, [
		{ sheet: "PI", address: "B2", freeze: false },
	]);
	await read.xlsx.load(Uint8Array.from(normal).buffer);
	expect(read.getWorksheet("PI")?.views[0]?.state).toBe("normal");
	expect(read.getWorksheet("PI")?.getCell("B2").master.address).toBe("A1");
});

test("merge edits preserve the source and require explicit content discard", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.getCell("A1").value = "Keep";
	sheet.getCell("B1").value = "Other content";
	sheet.getCell("A1").font = { bold: true };
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const edits = [
		{
			sheet: "PI",
			address: "A1",
			merge: { endAddress: "B1", discardOtherValues: true },
		},
	];
	await expect(
		editSalesOrderDocumentTemplate(source, bindings, [
			{ sheet: "PI", address: "A1", merge: { endAddress: "B1" } },
		]),
	).rejects.toThrow("仅保留左上角");
	const merged = await editSalesOrderDocumentTemplate(source, bindings, edits);
	const read = new ExcelJS.Workbook();
	await read.xlsx.load(Uint8Array.from(merged).buffer);
	expect(read.getWorksheet("PI")?.getCell("B1").master.address).toBe("A1");
	expect(read.getWorksheet("PI")?.getCell("A1").value).toBe("Keep");
	expect(read.getWorksheet("PI")?.getCell("A1").font.bold).toBe(true);
	expect(await editSalesOrderDocumentTemplate(source, bindings, edits)).toEqual(
		merged,
	);
	const unmerged = await editSalesOrderDocumentTemplate(merged, bindings, [
		{ sheet: "PI", address: "A1", merge: null },
	]);
	await read.xlsx.load(Uint8Array.from(unmerged).buffer);
	expect(read.getWorksheet("PI")?.getCell("B1").master.address).toBe("B1");
	expect(read.getWorksheet("PI")?.getCell("B1").value).toBeNull();
	expect(read.getWorksheet("PI")?.getCell("A1").value).toBe("Keep");
	await expect(
		editSalesOrderDocumentTemplate(merged, bindings, [
			{
				sheet: "PI",
				address: "A1",
				merge: { endAddress: "C1", discardOtherValues: true },
			},
		]),
	).rejects.toThrow("重叠");
	await expect(
		editSalesOrderDocumentTemplate(source, bindings, [
			{
				sheet: "PI",
				address: "A1",
				merge: { endAddress: "B2", discardOtherValues: true },
			},
		]),
	).rejects.toThrow("映射");
	for (const endAddress of ["A1", "XFE1", "A1048577", "Z1000"]) {
		await expect(
			editSalesOrderDocumentTemplate(source, bindings, [
				{
					sheet: "PI",
					address: "A1",
					merge: { endAddress, discardOtherValues: true },
				},
			]),
		).rejects.toThrow();
	}
	await read.xlsx.load(Uint8Array.from(source).buffer);
	expect(read.getWorksheet("PI")?.getCell("B1").value).toBe("Other content");
});

test("page break flags accept XML booleans and reject invalid values", async () => {
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").getCell("A1").value = "Original";
	const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
	const path = "xl/worksheets/sheet1.xml";
	const xml = await zip.file(path)?.async("string");
	if (!xml) throw new Error("Missing worksheet");
	zip.file(
		path,
		xml.replace(
			"</worksheet>",
			'<rowBreaks count="1" manualBreakCount="1"><brk id="20" min="0" max="16383" man="true" pt="true"/></rowBreaks><colBreaks count="1" manualBreakCount="0"><brk id="3" man="false" pt="true"/></colBreaks></worksheet>',
		),
	);
	const source = await zip.generateAsync({ type: "nodebuffer" });
	const output = await applySalesOrderDocumentPrintSettings(source, bindings, [
		{ sheet: "PI", header: "Text" },
	]);
	const savedZip = await JSZip.loadAsync(output);
	const saved = await savedZip.file(path)?.async("string");
	expect(saved).toMatch(/<brk id="20"[^>]*man="1"[^>]*pt="1"/);
	expect(saved).toMatch(/<brk id="3"[^>]*man="0"[^>]*pt="1"/);
	zip.file(
		path,
		xml.replace(
			"</worksheet>",
			'<colBreaks><brk id="3" man="invalid"/></colBreaks></worksheet>',
		),
	);
	await expect(
		applySalesOrderDocumentPrintSettings(
			await zip.generateAsync({ type: "nodebuffer" }),
			bindings,
			[{ sheet: "PI", header: "Text" }],
		),
	).rejects.toThrow("page break flag");
});

test("column page breaks survive editing, rendering and print settings", async () => {
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").getCell("A1").value = "Original";
	const sourceZip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
	const path = "xl/worksheets/sheet1.xml";
	const xml = await sourceZip.file(path)?.async("string");
	if (!xml) throw new Error("Missing worksheet");
	sourceZip.file(
		path,
		xml.replace(
			"</worksheet>",
			'<colBreaks count="2" manualBreakCount="1"><brk id="3" min="0" max="1048575" man="1" pt="1"/><brk id="7" min="2" max="40" man="0"/></colBreaks></worksheet>',
		),
	);
	const source = await sourceZip.generateAsync({ type: "nodebuffer" });
	for (const output of [
		await editSalesOrderDocumentTemplate(source, bindings, [
			{ sheet: "PI", address: "A1", value: "Edited" },
		]),
		await renderSalesOrderDocumentXlsx(source, bindings, snapshot),
		await applySalesOrderDocumentPrintSettings(source, bindings, [
			{ sheet: "PI", rowBreaks: [20], header: "Text" },
		]),
	]) {
		const zip = await JSZip.loadAsync(output);
		const saved = await zip.file(path)?.async("string");
		expect(saved).toContain('<colBreaks count="2" manualBreakCount="1">');
		expect(saved).toContain(
			'<brk id="3" min="0" max="1048575" man="1" pt="1"/>',
		);
		expect(saved).toContain('<brk id="7" min="2" max="40" man="0" pt="0"/>');
		await readSalesOrderDocumentTemplate(output, bindings);
		const repeated = await applySalesOrderDocumentPrintSettings(
			output,
			bindings,
			[{ sheet: "PI", footer: "Again" }],
		);
		const repeatedZip = await JSZip.loadAsync(repeated);
		expect(
			(await repeatedZip.file(path)?.async("string"))?.match(/<colBreaks\b/g),
		).toHaveLength(1);
	}
	sourceZip.file(
		path,
		xml.replace(
			"</worksheet>",
			'<colBreaks><brk id="16384"/></colBreaks></worksheet>',
		),
	);
	const invalid = await sourceZip.generateAsync({ type: "nodebuffer" });
	await expect(
		applySalesOrderDocumentPrintSettings(invalid, bindings, [
			{ sheet: "PI", header: "Text" },
		]),
	).rejects.toThrow("Invalid column page breaks");
});

test("export row breaks are written to worksheet XML and reject duplicate positions", async () => {
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").getCell("A1").value = "Original";
	const source = Buffer.from(await book.xlsx.writeBuffer());
	const result = await applySalesOrderDocumentPrintSettings(source, bindings, [
		{ sheet: "PI", rowBreaks: [40, 20] },
	]);
	const zip = await Open.buffer(result);
	const file = zip.files.find(
		(entry) => entry.path === "xl/worksheets/sheet1.xml",
	);
	if (!file) throw new Error("Worksheet missing");
	const xml = (await file.buffer()).toString("utf8");
	expect(xml).toContain('<rowBreaks count="2" manualBreakCount="2">');
	expect(xml).toMatch(/<brk id="20"[^>]*man="1"/);
	expect(xml).toMatch(/<brk id="40"[^>]*man="1"/);
	for (const retained of [
		await applySalesOrderDocumentPrintSettings(result, bindings, [
			{ sheet: "PI", header: "Keep breaks" },
		]),
		await editSalesOrderDocumentTemplate(result, bindings, [
			{ sheet: "PI", address: "A1", value: "Edited" },
		]),
		await renderSalesOrderDocumentXlsx(result, bindings, snapshot),
	]) {
		const retainedZip = await Open.buffer(retained);
		const retainedXml = (
			await retainedZip.files
				.find((entry) => entry.path === "xl/worksheets/sheet1.xml")
				?.buffer()
		)?.toString("utf8");
		expect(retainedXml).toMatch(/<brk id="20"/);
		expect(retainedXml).toMatch(/<brk id="40"/);
	}
	for (const rows of [[20, 20], [0], [1048576], [1.5]]) {
		await expect(
			applySalesOrderDocumentPrintSettings(source, bindings, [
				{ sheet: "PI", rowBreaks: rows },
			]),
		).rejects.toThrow();
	}
	const cleared = await applySalesOrderDocumentPrintSettings(result, bindings, [
		{ sheet: "PI", rowBreaks: [] },
	]);
	const clearedZip = await Open.buffer(cleared);
	expect(
		(
			await clearedZip.files
				.find((entry) => entry.path === "xl/worksheets/sheet1.xml")
				?.buffer()
		)?.toString("utf8"),
	).not.toContain("<rowBreaks");
});

test("later grid pages retain frozen axes without duplicating overlapping cells", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("Paged");
	for (let row = 1; row <= 80; row++)
		for (let column = 1; column <= 30; column++)
			sheet.getCell(row, column).value = `${row}:${column}`;
	sheet.views = [{ state: "frozen", xSplit: 2, ySplit: 2 }];
	sheet.getRow(2).hidden = true;
	sheet.getColumn(2).hidden = true;
	const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
	const later = await salesOrderDocumentGrid(bytes, {
		rowStart: 51,
		columnStart: 21,
		rowCount: 50,
		columnCount: 20,
	});
	expect(later.rows.map((row) => row.row)).toEqual([
		1,
		2,
		...Array.from({ length: 30 }, (_, index) => index + 51),
	]);
	expect(later.columns.map((column) => column.column)).toEqual([
		1,
		2,
		...Array.from({ length: 10 }, (_, index) => index + 21),
	]);
	expect(later.rows[0]?.cells[0]?.formattedText).toBe("1:1");
	expect(later.rows[2]?.cells[2]?.formattedText).toBe("51:21");
	expect(later.rows[1]?.hidden).toBe(true);
	expect(later.columns[1]?.hidden).toBe(true);
	const overlap = await salesOrderDocumentGrid(bytes, {
		rowStart: 2,
		columnStart: 2,
		rowCount: 3,
		columnCount: 3,
	});
	expect(overlap.rows.map((row) => row.row)).toEqual([1, 2, 3, 4]);
	expect(overlap.columns.map((column) => column.column)).toEqual([1, 2, 3, 4]);
	expect(overlap.rowStart).toBe(2);
	expect(overlap.columnStart).toBe(2);
});

test("preview clips merged cells into independent frozen and paged fragments", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("Paged");
	sheet.getCell("A1").value = "Merged heading";
	sheet.mergeCells("A1:D4");
	sheet.views = [{ state: "frozen", xSplit: 2, ySplit: 2 }];
	const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
	const page = await salesOrderDocumentGrid(bytes, {
		rowStart: 4,
		columnStart: 4,
		rowCount: 1,
		columnCount: 1,
	});
	expect(page.rows.map((row) => row.row)).toEqual([1, 2, 4]);
	expect(page.columns.map((column) => column.column)).toEqual([1, 2, 4]);
	const fragments = page.rows
		.flatMap((row) => row.cells)
		.filter((cell) => !cell.isCovered);
	expect(
		fragments.map((cell) => [
			cell.address,
			cell.rowSpan,
			cell.columnSpan,
			cell.formattedText,
		]),
	).toEqual([
		["A1", 2, 2, "Merged heading"],
		["D1", 2, 1, "Merged heading"],
		["A4", 1, 2, "Merged heading"],
		["D4", 1, 1, "Merged heading"],
	]);
	expect(fragments[3]?.mergedInto).toBe("A1");
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(bytes).buffer);
	expect(original.getWorksheet("Paged")?.model.merges).toEqual(["A1:D4"]);
});

test("oversized frozen grid is rejected before allocating the preview", async () => {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("Large");
	sheet.getCell("A20000").value = "Last";
	sheet.views = [{ state: "frozen", xSplit: 0, ySplit: 15000 }];
	const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
	await expect(
		salesOrderDocumentGrid(bytes, {
			rowStart: 1,
			columnStart: 1,
			rowCount: 1,
			columnCount: 1,
		}),
	).rejects.toThrow("冻结区域过大");
});

test("error, scoped formula and literal named definitions survive editing printing filling and repeated structure changes", async () => {
	const source = await JSZip.loadAsync(await template());
	const xml = await source.file("xl/workbook.xml")?.async("string");
	if (!xml) throw new Error("Missing workbook");
	const definitions =
		'<definedNames><definedName name="Broken">PI!#REF!</definedName><definedName name="Formula" localSheetId="0" hidden="1">SUM(PI!A1)</definedName><definedName name="Local" localSheetId="0" custom:hint="retained">A1</definedName><definedName name="Literal">"A1 &amp; &lt;quoted&gt;"</definedName></definedNames>';
	source.file(
		"xl/workbook.xml",
		xml
			.replace(/<workbook\b/, (match) => `${match} xmlns:custom="urn:crm:test"`)
			.replace(/<calcPr\b/, (match) => definitions + match),
	);
	const bytes = await source.generateAsync({ type: "nodebuffer" });
	const outputs = [
		await editSalesOrderDocumentTemplate(bytes, bindings, [
			{ sheet: "PI", address: "A1", value: "Edited" },
		]),
		await applySalesOrderDocumentPrintSettings(bytes, bindings, [
			{ sheet: "PI", paperSize: "A4", header: "Header" },
		]),
		await renderSalesOrderDocumentXlsx(bytes, bindings, snapshot),
	];
	for (const output of outputs) {
		const archive = await JSZip.loadAsync(output);
		const workbookXml = await archive.file("xl/workbook.xml")?.async("string");
		expect(workbookXml).toContain(
			'<definedName name="Broken">PI!#REF!</definedName>',
		);
		expect(workbookXml).toContain(
			'<definedName name="Formula" localSheetId="0" hidden="1">SUM(PI!A1)</definedName>',
		);
		expect(workbookXml).toContain("A1 &amp; &lt;quoted&gt;");
		expect(workbookXml?.match(/name="Formula"/g)).toHaveLength(1);
	}
	const first = await restructureSalesOrderDocumentTemplate(bytes, bindings, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 1 },
	]);
	const edited = await editSalesOrderDocumentTemplate(
		first.content,
		first.bindings,
		[{ sheet: "PI", address: "A2", value: "After" }],
	);
	const second = await restructureSalesOrderDocumentTemplate(
		edited,
		first.bindings,
		[{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 1 }],
	);
	const finalArchive = await JSZip.loadAsync(second.content);
	const finalXml = await finalArchive.file("xl/workbook.xml")?.async("string");
	expect(finalXml).toContain(
		'<definedName name="Broken">PI!#REF!</definedName>',
	);
	expect(finalXml).toContain(
		'<definedName name="Formula" localSheetId="0" hidden="1">SUM(PI!A3)</definedName>',
	);
	expect(finalXml?.match(/name="Formula"/g)).toHaveLength(1);
	expect(finalXml).toContain(
		'<definedName name="Local" localSheetId="0" custom:hint="retained">A3</definedName>',
	);
	expect(finalXml).toContain('xmlns:custom="urn:crm:test"');
	const original = await source.file("xl/workbook.xml")?.async("string");
	expect(original).toContain("SUM(PI!A1)");
});

test("named definition preservation rejects declarations and invalid local scopes", async () => {
	const bytes = await template();
	const source = await JSZip.loadAsync(bytes);
	const xml = await source.file("xl/workbook.xml")?.async("string");
	if (!xml) throw new Error("Missing workbook");
	source.file(
		"xl/workbook.xml",
		xml.replace(
			/<calcPr\b/,
			(match) =>
				'<definedNames><definedName name="Invalid" localSheetId="999">A1</definedName></definedNames>' +
				match,
		),
	);
	await expect(
		preserveSalesOrderDocumentDefinedNames(
			await JSZip.loadAsync(bytes),
			await source.generateAsync({ type: "nodebuffer" }),
		),
	).rejects.toThrow("scope");
	source.file(
		"xl/workbook.xml",
		xml.replace(
			/<workbook\b/,
			(match) => `<!DOCTYPE workbook [<!ENTITY bad "value">]>${match}`,
		),
	);
	await expect(
		preserveSalesOrderDocumentDefinedNames(
			await JSZip.loadAsync(bytes),
			await source.generateAsync({ type: "nodebuffer" }),
		),
	).rejects.toThrow("declaration");
});

test("filled order exports preserve table calculation and filter XML", async () => {
	const book = new ExcelJS.Workbook();
	const sheet = book.addWorksheet("PI");
	sheet.addTable({
		name: "Lines",
		ref: "A3",
		columns: [{ name: "Quantity" }],
		rows: [[2]],
	});
	const zip = await JSZip.loadAsync(await book.xlsx.writeBuffer());
	const path = "xl/tables/table1.xml";
	const original = await zip.file(path)!.async("string");
	const xml = original
		.replace(
			/<tableColumn id="1"[^>]*\/>/,
			'<tableColumn id="1" name="Quantity"><calculatedColumnFormula>1+1</calculatedColumnFormula></tableColumn>',
		)
		.replace(
			/<autoFilter\b[^>]*>[\s\S]*?<\/autoFilter>/,
			'<autoFilter ref="A3:A4"><filterColumn colId="0"><filters><filter val="2"/></filters></filterColumn></autoFilter>',
		);
	expect(xml).toContain("calculatedColumnFormula");
	expect(xml).toContain('<filter val="2"/>');
	zip.file(path, xml);
	const bytes = await zip.generateAsync({ type: "nodebuffer" });
	const filled = await renderSalesOrderDocumentXlsx(
		bytes,
		{ sheet: "PI", cells: { D1: "order.number" } },
		{ ...snapshot, items: [] },
	);
	const output = await JSZip.loadAsync(filled);
	expect(await output.file(path)!.async("string")).toBe(xml);
});
