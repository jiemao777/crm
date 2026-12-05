import { expect, test } from "bun:test";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import type { SalesOrderDocumentStructureOperation } from "../src/deals/sales-order-document-structure.contracts";
import {
	shiftSalesOrderDocumentReferences,
	shiftSalesOrderDocumentWorkbookReferences,
} from "../src/deals/sales-order-document-structure-references";

const insert: SalesOrderDocumentStructureOperation = {
	sheet: "PI",
	axis: "ROW",
	action: "INSERT",
	position: 3,
	count: 2,
};
const sheets = ["PI", "Detail", "Summary"];
const shift = (formula: string, operation = insert, sheet = "PI") =>
	shiftSalesOrderDocumentReferences(formula, sheet, operation, sheets);

test("structural reference shifts preserve absolute markers and string literals", () => {
	expect(shift('SUM(A1:$B$5)+$C3+D$4+IF(A3="A3",1E10,LOG10(A3))')).toBe(
		'SUM(A1:$B$7)+$C5+D$6+IF(A5="A3",1E10,LOG10(A5))',
	);
	expect(shift('IF(A3="quote ""A3""",A3,0)')).toBe(
		'IF(A5="quote ""A3""",A5,0)',
	);
	expect(shift("A3_NAME+Table1[A3]+SUM(Table1[[#Headers],[A3]])")).toBe(
		"A3_NAME+Table1[A3]+SUM(Table1[[#Headers],[A3]])",
	);
});

test("qualified references update only their referenced worksheet", () => {
	expect(shift("PI!A3+'PI'!$B$3+Detail!A3", insert, "Detail")).toBe(
		"PI!A5+'PI'!$B$5+Detail!A3",
	);
	expect(shift("A3+PI!A3", insert, "Detail")).toBe("A3+PI!A5");
	expect(shift("SUM(PI!A1:PI!A3)")).toBe("SUM(PI!A1:A5)");
	expect(shift("SUM(A1:'PI'!A3)")).toBe("SUM('PI'!A1:A5)");
	expect(() => shift("SUM(PI!A1:Detail!A3)")).toThrow("跨工作表范围");
	expect(
		shiftSalesOrderDocumentReferences(
			"'订单 1'!A3+'Eric''s'!A3",
			"Other",
			{ ...insert, sheet: "Eric's" },
			["订单 1", "Eric's", "Other"],
		),
	).toBe("'订单 1'!A3+'Eric''s'!A5");
});

test("deleting references produces REF or clips surviving range endpoints", () => {
	const operation: SalesOrderDocumentStructureOperation = {
		...insert,
		action: "DELETE",
		position: 3,
		count: 3,
	};
	expect(shift("A3+SUM(A1:A5)+SUM(A4:A8)+SUM(A3:A5)", operation)).toBe(
		"#REF!+SUM(A1:A2)+SUM(A3:A5)+SUM(#REF!)",
	);
	expect(shift("SUM(A8:A4)", operation)).toBe("SUM(A5:A3)");
	expect(shift("SUM(A5:A1)", operation)).toBe("SUM(A2:A1)");
});

test("whole row and column ranges shift on their own axes", () => {
	expect(shift("SUM($1:$5)+SUM(A:C)")).toBe("SUM($1:$7)+SUM(A:C)");
	expect(
		shift("SUM(A:$D)+A3+$C$3", {
			...insert,
			axis: "COLUMN",
			position: 2,
			count: 26,
		}),
	).toBe("SUM(A:$AD)+A3+$AC$3");
	expect(
		shift("SUM(A:D)", {
			...insert,
			axis: "COLUMN",
			action: "DELETE",
			position: 2,
			count: 2,
		}),
	).toBe("SUM(A:B)");
});

test("three dimensional references preserve untouched sheets and reject unverified rewrites", () => {
	expect(() => shift("SUM(PI:Summary!A3)")).toThrow("三维公式引用");
	expect(() => shift("SUM('PI:Summary'!A3)")).toThrow("三维公式引用");
	expect(() => shift("SUM('PI':'Summary'!A3)")).toThrow("三维公式引用");
	expect(shift("SUM(Detail:Summary!A3)")).toBe("SUM(Detail:Summary!A3)");
	expect(shift("SUM(PI:Summary!A1)")).toBe("SUM(PI:Summary!A1)");
	expect(() => shift("SUM(PI:Missing!A3)")).toThrow("工作表不存在");
});

test("reference shifts preserve external references and reject unsupported forms and overflow", () => {
	expect(() => shift("A1048576")).toThrow("Excel 范围");
	expect(shift("[Other.xlsx]PI!A3+A3")).toBe("[Other.xlsx]PI!A3+A5");
	expect(shift("SUM([1]PI!$A$3:$B$7)+A3")).toBe("SUM([1]PI!$A$3:$B$7)+A5");
	expect(shift("[Other.xlsx]PI!NamedRange+A3")).toBe(
		"[Other.xlsx]PI!NamedRange+A5",
	);
	expect(shift("SUM([1]!Sales_A3)+A3")).toBe("SUM([1]!Sales_A3)+A5");
	expect(shift("[1]!A3_NAME+A3")).toBe("[1]!A3_NAME+A5");
	expect(shift("'[Other.xlsx]PI'!A3+A3")).toBe("'[Other.xlsx]PI'!A3+A5");
	expect(shift("'C:\\owned\\[Other.xlsx]PI'!A3")).toBe(
		"'C:\\owned\\[Other.xlsx]PI'!A3",
	);
	expect(shift("'[1]PI'!$A$3:$B$7")).toBe("'[1]PI'!$A$3:$B$7");
	expect(shift("IF(A3=\"'[Other.xlsx]PI'!A3\",A3,0)")).toBe(
		"IF(A5=\"'[Other.xlsx]PI'!A3\",A5,0)",
	);
	expect(shift("XFE3+A1048577+ABC_NAME")).toBe("XFE3+A1048577+ABC_NAME");
	expect(shift("a3# + @a3")).toBe("A5# + @A5");
	expect(() => shift("A".repeat(8193))).toThrow("公式超过");
	expect(() => shift("A9+".repeat(2048) + "A9")).toThrow("修改后的公式超过");
});

test("actual XLSX retains changed formulas across worksheets and discards stale shared results", async () => {
	const source = new ExcelJS.Workbook();
	const sheet = source.addWorksheet("PI");
	sheet.getCell("A1").value = 1;
	sheet.getCell("A3").value = 3;
	sheet.getCell("D6").value = { formula: "SUM(A1:$A$3)", result: 4 };
	const shared = {
		formula: "A3",
		result: 3,
		shareType: "shared" as const,
		ref: "E6:E7",
	};
	sheet.getCell("E6").value = shared;
	sheet.getCell("E7").value = { sharedFormula: "E6", result: 0 };
	source.addWorksheet("Detail").getCell("A1").value = {
		formula: "PI!A3",
		result: 3,
	};
	const bytes = Buffer.from(await source.xlsx.writeBuffer());
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
	const target = workbook.getWorksheet("PI");
	if (!target) throw new Error("Missing worksheet");
	shiftSalesOrderDocumentWorkbookReferences(workbook, insert);
	target.spliceRows(3, 0, [], []);
	const output = new ExcelJS.Workbook();
	const rendered = await workbook.xlsx.writeBuffer();
	await output.xlsx.load(rendered);
	expect(output.getWorksheet("PI")?.getCell("D8").formula).toBe("SUM(A1:$A$5)");
	expect(output.getWorksheet("PI")?.getCell("E8").formula).toBe("A5");
	expect(output.getWorksheet("PI")?.getCell("E9").formula).toBe("A6");
	expect(output.getWorksheet("Detail")?.getCell("A1").formula).toBe("PI!A5");
	expect(output.getWorksheet("PI")?.getCell("D8").result).toBeUndefined();
	expect(output.getWorksheet("Detail")?.getCell("A1").result).toBeUndefined();
	const archive = await JSZip.loadAsync(rendered);
	expect(await archive.file("xl/workbook.xml")?.async("string")).toContain(
		'fullCalcOnLoad="1"',
	);
	const original = new ExcelJS.Workbook();
	await original.xlsx.load(Uint8Array.from(bytes).buffer);
	expect(original.getWorksheet("PI")?.getCell("D6").formula).toBe(
		"SUM(A1:$A$3)",
	);
	expect(original.getWorksheet("PI")?.getCell("D6").result).toBe(4);
});
