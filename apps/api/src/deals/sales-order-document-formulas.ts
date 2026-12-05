import type ExcelJS from "exceljs";

export function invalidateSalesOrderDocumentFormulas(
	workbook: ExcelJS.Workbook,
) {
	const formulas: {
		cell: ExcelJS.Cell;
		value: ExcelJS.CellFormulaValue | ExcelJS.CellSharedFormulaValue;
		formula: string;
	}[] = [];
	for (const sheet of workbook.worksheets) {
		sheet.eachRow((row) => {
			row.eachCell((cell) => {
				const value = cell.value;
				if (
					cell.master.address !== cell.address ||
					!value ||
					typeof value !== "object" ||
					!("formula" in value || "sharedFormula" in value)
				)
					return;
				formulas.push({ cell, value, formula: cell.formula });
			});
		});
	}
	for (const { cell, value, formula } of formulas) {
		if (
			"sharedFormula" in value ||
			("shareType" in value && value.shareType === "shared")
		) {
			cell.value = { formula };
		} else {
			const updated = { ...value };
			delete updated.result;
			cell.value = updated;
		}
	}
	workbook.calcProperties.fullCalcOnLoad = true;
}
