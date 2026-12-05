import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import {
	preserveSalesOrderDocumentExternalLinks,
	validateSalesOrderDocumentExternalLinks,
} from "../src/deals/sales-order-document-external-links";
import { convertSalesOrderDocumentPdf } from "../src/deals/sales-order-document-pdf";
import { applySalesOrderDocumentPrintSettings } from "../src/deals/sales-order-document-print";
import { restructureSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-structure";
import { editSalesOrderDocumentTemplate } from "../src/deals/sales-order-document-template-edit";
import {
	readSalesOrderDocumentTemplate,
	renderSalesOrderDocumentXlsx,
} from "../src/deals/sales-order-document-xlsx";

async function fixture() {
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").getCell("A1").value = {
		formula: "'[1]Data'!A1",
		result: 7,
	};
	const bytes = Buffer.from(await book.xlsx.writeBuffer());
	const source = await JSZip.loadAsync(bytes);
	const path = "xl/externalLinks/externalLink1.xml";
	const part =
		'<externalLink xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><externalBook r:id="rId1"><sheetNames><sheetName val="Data"/></sheetNames></externalBook></externalLink>';
	const relation =
		'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="file:///owned/source.xlsx" TargetMode="External"/></Relationships>';
	source.file(path, part);
	source.file("xl/externalLinks/_rels/externalLink1.xml.rels", relation);
	const workbook = await source.file("xl/workbook.xml")?.async("string");
	const relationships = await source
		.file("xl/_rels/workbook.xml.rels")
		?.async("string");
	const types = await source.file("[Content_Types].xml")?.async("string");
	if (!workbook || !relationships || !types)
		throw Error("Fixture parts missing");
	source.file(
		"xl/workbook.xml",
		workbook.replace(
			"<calcPr",
			'<externalReferences><externalReference r:id="rIdOwned"/></externalReferences><calcPr',
		),
	);
	source.file(
		"xl/_rels/workbook.xml.rels",
		relationships.replace(
			"</Relationships>",
			'<Relationship Id="rIdOwned" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink1.xml"/></Relationships>',
		),
	);
	source.file(
		"[Content_Types].xml",
		types.replace(
			"</Types>",
			'<Override PartName="/xl/externalLinks/externalLink1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/></Types>',
		),
	);
	return { source, output: await JSZip.loadAsync(bytes), path, part, relation };
}

test("external defined names survive actual template structure edits with their link definitions", async () => {
	const { source, path, part, relation } = await fixture();
	const sheetXml = await source
		.file("xl/worksheets/sheet1.xml")
		?.async("string");
	if (!sheetXml) throw Error("Owned worksheet missing");
	const formula = "SUM([1]!Sales_A3)+B2";
	const changedXml = sheetXml.replace(
		/(?:'|&apos;)\[1\]Data(?:'|&apos;)!A1/,
		formula,
	);
	if (changedXml === sheetXml) throw Error("Owned external formula missing");
	source.file("xl/worksheets/sheet1.xml", changedXml);
	const namedPart = part.replace(
		"</sheetNames>",
		'</sheetNames><definedNames><definedName name="Sales_A3" refersTo="Data!$A$1:$A$3"/></definedNames>',
	);
	source.file(path, namedPart);
	const bytes = await source.generateAsync({ type: "nodebuffer" });
	const changed = await restructureSalesOrderDocumentTemplate(
		bytes,
		{ sheet: "PI", cells: { B2: "order.number" } },
		[{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 2 }],
	);
	const archive = await JSZip.loadAsync(changed.content);
	expect(await archive.file(path)?.async("string")).toBe(namedPart);
	expect(
		await archive
			.file("xl/externalLinks/_rels/externalLink1.xml.rels")
			?.async("string"),
	).toBe(relation);
	const loaded = await readSalesOrderDocumentTemplate(
		changed.content,
		changed.bindings,
	);
	expect(loaded.sheet.getCell("A3").formula).toBe("SUM([1]!Sales_A3)+B4");
	expect(loaded.sheet.getCell("A3").result).toBeUndefined();
});

test("local row structure edits move formula cells without shifting external workbook references", async () => {
	const { source, path, part, relation } = await fixture();
	const bindings = { sheet: "PI", cells: { B2: "order.number" } };
	const bytes = await source.generateAsync({ type: "nodebuffer" });
	const changed = await restructureSalesOrderDocumentTemplate(bytes, bindings, [
		{ sheet: "PI", axis: "ROW", action: "INSERT", position: 1, count: 2 },
	]);
	const output = await JSZip.loadAsync(changed.content);
	expect(await output.file(path)?.async("string")).toBe(part);
	expect(
		await output
			.file("xl/externalLinks/_rels/externalLink1.xml.rels")
			?.async("string"),
	).toBe(relation);
	const loaded = await readSalesOrderDocumentTemplate(
		changed.content,
		changed.bindings,
	);
	expect(loaded.sheet.getCell("A3").formula).toBe("'[1]Data'!A1");
	expect(loaded.sheet.getCell("A3").result).toBeUndefined();
});

test("unquoted external workbook references survive successive row and column insertion and deletion", async () => {
	const { source, path, part, relation } = await fixture();
	const sheetXml = await source
		.file("xl/worksheets/sheet1.xml")
		?.async("string");
	if (!sheetXml) throw Error("Owned worksheet missing");
	const unquotedXml = sheetXml.replace(
		/(?:'|&apos;)\[1\]Data(?:'|&apos;)!A1/,
		"[1]Data!A1",
	);
	if (unquotedXml === sheetXml) throw Error("Owned external formula missing");
	source.file("xl/worksheets/sheet1.xml", unquotedXml);
	let bytes = await source.generateAsync({ type: "nodebuffer" });
	let bindings: unknown = { sheet: "PI", cells: { B2: "order.number" } };
	for (const [axis, action, address] of [
		["ROW", "INSERT", "A3"],
		["COLUMN", "INSERT", "C3"],
		["COLUMN", "DELETE", "A3"],
		["ROW", "DELETE", "A1"],
	] as const) {
		const changed = await restructureSalesOrderDocumentTemplate(
			bytes,
			bindings,
			[{ sheet: "PI", axis, action, position: 1, count: 2 }],
		);
		bytes = changed.content;
		bindings = changed.bindings;
		const output = await JSZip.loadAsync(bytes);
		expect(await output.file(path)?.async("string")).toBe(part);
		expect(
			await output
				.file("xl/externalLinks/_rels/externalLink1.xml.rels")
				?.async("string"),
		).toBe(relation);
		const loaded = await readSalesOrderDocumentTemplate(bytes, bindings);
		expect(loaded.sheet.getCell(address).formula).toBe("[1]Data!A1");
		expect(loaded.sheet.getCell(address).result).toBeUndefined();
	}
});

test("external link parts retain source bytes and references are inserted before calculation properties", async () => {
	const { source, output, path, part, relation } = await fixture();
	await preserveSalesOrderDocumentExternalLinks(
		output,
		await source.generateAsync({ type: "nodebuffer" }),
	);
	expect(await output.file(path)?.async("string")).toBe(part);
	expect(
		await output
			.file("xl/externalLinks/_rels/externalLink1.xml.rels")
			?.async("string"),
	).toBe(relation);
	const workbook = await output.file("xl/workbook.xml")?.async("string");
	expect(workbook).toContain('externalReference r:id="rIdPreservedExternal1"');
	expect(workbook?.indexOf("<externalReferences")).toBeLessThan(
		workbook?.indexOf("<calcPr") ?? -1,
	);
	expect(
		await output.file("xl/_rels/workbook.xml.rels")?.async("string"),
	).toContain('Target="externalLinks/externalLink1.xml"');
	expect(await output.file("[Content_Types].xml")?.async("string")).toContain(
		`PartName="/${path}"`,
	);
});

test("external link relationship identities do not collide with existing workbook relationships", async () => {
	const { source, output } = await fixture();
	const relations = await output
		.file("xl/_rels/workbook.xml.rels")
		?.async("string");
	if (!relations) throw Error("Fixture relations missing");
	output.file(
		"xl/_rels/workbook.xml.rels",
		relations.replace(
			"</Relationships>",
			'<Relationship Id="rIdPreservedExternal1" Type="owned:test" Target="owned.xml"/></Relationships>',
		),
	);
	await preserveSalesOrderDocumentExternalLinks(
		output,
		await source.generateAsync({ type: "nodebuffer" }),
	);
	expect(await output.file("xl/workbook.xml")?.async("string")).toContain(
		'r:id="rIdPreservedExternal2"',
	);
	expect(
		await output.file("xl/_rels/workbook.xml.rels")?.async("string"),
	).toContain('Id="rIdPreservedExternal1" Type="owned:test"');
});

test("missing external link parts reject before mutating the output package", async () => {
	const { source, output, path } = await fixture();
	source.remove(path);
	const before = await output.file("xl/workbook.xml")?.async("string");
	await expect(
		preserveSalesOrderDocumentExternalLinks(
			output,
			await source.generateAsync({ type: "nodebuffer" }),
		),
	).rejects.toThrow("Missing external link part");
	expect(await output.file("xl/workbook.xml")?.async("string")).toBe(before);
	expect(output.file(path)).toBeNull();
});

test("external source relationships are validated without loading the target", async () => {
	const { source } = await fixture();
	const path = "xl/externalLinks/_rels/externalLink1.xml.rels";
	const valid = await source.file(path)?.async("string");
	if (!valid) throw Error("Source relation missing");
	await expect(
		validateSalesOrderDocumentExternalLinks(
			await source.generateAsync({ type: "nodebuffer" }),
		),
	).resolves.toBeUndefined();
	for (const invalid of [
		valid.replace('Id="rId1"', 'Id="rIdMissing"'),
		valid.replace('TargetMode="External"', 'TargetMode="Internal"'),
		valid.replace("externalLinkPath", "worksheet"),
		valid.replace("file:///owned/source.xlsx", ""),
	]) {
		source.file(path, invalid);
		await expect(
			validateSalesOrderDocumentExternalLinks(
				await source.generateAsync({ type: "nodebuffer" }),
			),
		).rejects.toThrow("Invalid external link source relationship");
	}
});

test("real template reading editing and printing preserve external link parts and formulas", async () => {
	const { source, path, part, relation } = await fixture();
	const bytes = await source.generateAsync({ type: "nodebuffer" });
	const bindings = { sheet: "PI", cells: { B1: "order.number" } };
	const read = await readSalesOrderDocumentTemplate(bytes, bindings);
	expect(read.sheet.getCell("A1").formula).toBe("'[1]Data'!A1");
	const edited = await editSalesOrderDocumentTemplate(bytes, bindings, [
		{ sheet: "PI", address: "B2", value: "Owned edit" },
	]);
	const printed = await applySalesOrderDocumentPrintSettings(edited, bindings, [
		{ sheet: "PI", paperSize: "A4" },
	]);
	for (const outputBytes of [edited, printed]) {
		const output = await JSZip.loadAsync(outputBytes);
		expect(await output.file(path)?.async("string")).toBe(part);
		expect(
			await output
				.file("xl/externalLinks/_rels/externalLink1.xml.rels")
				?.async("string"),
		).toBe(relation);
		const loaded = await readSalesOrderDocumentTemplate(outputBytes, bindings);
		expect(loaded.sheet.getCell("A1").formula).toBe("'[1]Data'!A1");
		expect(loaded.sheet.getCell("B2").value).toBe("Owned edit");
	}
	expect(await source.file(path)?.async("string")).toBe(part);
});

test("linked workbooks are rejected before starting automatic PDF conversion", async () => {
	const { source } = await fixture();
	const previous = process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
	process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = process.execPath;
	try {
		await expect(
			convertSalesOrderDocumentPdf(
				await source.generateAsync({ type: "nodebuffer" }),
			),
		).rejects.toThrow("外部工作簿链接");
	} finally {
		if (previous === undefined)
			delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
		else process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = previous;
	}
});

test("multiple external link indices retain source reference order across editing printing and order filling", async () => {
	const { source, part, relation } = await fixture();
	const secondPart = part.replace('val="Data"', 'val="Second"');
	const secondRelation = relation.replace("source.xlsx", "second.xlsx");
	source.file("xl/externalLinks/externalLink2.xml", secondPart);
	source.file("xl/externalLinks/_rels/externalLink2.xml.rels", secondRelation);
	const workbook = await source.file("xl/workbook.xml")?.async("string");
	const relationships = await source
		.file("xl/_rels/workbook.xml.rels")
		?.async("string");
	const types = await source.file("[Content_Types].xml")?.async("string");
	if (!workbook || !relationships || !types)
		throw Error("Fixture metadata missing");
	source.file(
		"xl/workbook.xml",
		workbook.replace(
			"<externalReferences>",
			'<externalReferences><externalReference r:id="rIdSecond"/>',
		),
	);
	source.file(
		"xl/_rels/workbook.xml.rels",
		relationships.replace(
			"</Relationships>",
			'<Relationship Id="rIdSecond" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink2.xml"/></Relationships>',
		),
	);
	source.file(
		"[Content_Types].xml",
		types.replace(
			"</Types>",
			'<Override PartName="/xl/externalLinks/externalLink2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/></Types>',
		),
	);
	const worksheet = await source
		.file("xl/worksheets/sheet1.xml")
		?.async("string");
	if (!worksheet) throw Error("Fixture worksheet missing");
	source.file(
		"xl/worksheets/sheet1.xml",
		worksheet.replace("[1]Data", "[1]Second"),
	);
	const bytes = await source.generateAsync({ type: "nodebuffer" });
	const bindings = { sheet: "PI", cells: { B1: "order.number" } };
	const edited = await editSalesOrderDocumentTemplate(bytes, bindings, [
		{ sheet: "PI", address: "B2", value: "Owned two links" },
	]);
	const printed = await applySalesOrderDocumentPrintSettings(edited, bindings, [
		{ sheet: "PI", paperSize: "A4" },
	]);
	const filled = await renderSalesOrderDocumentXlsx(printed, bindings, {
		schemaVersion: 1,
		order: {
			id: "owned",
			number: "SO-OWNED",
			status: "DRAFT",
			currency: "USD",
			totalAmount: "0.00",
			incoterm: null,
			paymentTerms: null,
			notes: null,
			createdAt: "2030-01-01T00:00:00Z",
			updatedAt: "2030-01-01T00:00:00Z",
			productionStart: null,
			productionEnd: null,
			shipDate: null,
			deliveryDate: null,
		},
		dealId: "owned-deal",
		customer: {
			id: "owned-customer",
			name: "Owned",
			domain: null,
			country: null,
			city: null,
		},
		items: [],
	});
	for (const result of [edited, printed, filled]) {
		const output = await JSZip.loadAsync(result);
		expect(
			await output.file("xl/externalLinks/externalLink1.xml")?.async("string"),
		).toBe(part);
		expect(
			await output.file("xl/externalLinks/externalLink2.xml")?.async("string"),
		).toBe(secondPart);
		expect(
			await output
				.file("xl/externalLinks/_rels/externalLink2.xml.rels")
				?.async("string"),
		).toBe(secondRelation);
		const relations = await output
			.file("xl/_rels/workbook.xml.rels")
			?.async("string");
		expect(relations).toContain(
			'Id="rIdPreservedExternal1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink2.xml"',
		);
		expect(relations).toContain(
			'Id="rIdPreservedExternal2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink1.xml"',
		);
		const loaded = await readSalesOrderDocumentTemplate(result, bindings);
		expect(loaded.sheet.getCell("A1").formula).toBe("'[1]Second'!A1");
	}
	expect(
		(await readSalesOrderDocumentTemplate(filled, bindings)).sheet.getCell("B1")
			.value,
	).toBe("SO-OWNED");
});
