import ExcelJS from "exceljs";

export type QuotationMailDocument = {
	quoteNumber: string;
	version: number;
	issuer: string;
	customer: string;
	inquiry: string;
	currency: string;
	incoterm: string | null;
	originPort: string | null;
	destinationPort: string | null;
	paymentTerms: string | null;
	leadTimeDays: number | null;
	validUntil: string | null;
	notes: string | null;
	subtotal: string;
	total: string;
	items: {
		productName: string;
		sku: string | null;
		specification: string | null;
		quantity: string;
		unit: string | null;
		unitPrice: string;
		lineTotal: string;
	}[];
};

function textLines(value: string, width: number) {
	return value.split(/\r?\n/).flatMap((line) => {
		const characters = Array.from(line);
		if (!characters.length) return [""];
		const rows: string[] = [];
		for (let at = 0; at < characters.length; at += width)
			rows.push(characters.slice(at, at + width).join(""));
		return rows;
	});
}

export async function quotationMailWorkbook(quote: QuotationMailDocument) {
	const workbook = new ExcelJS.Workbook();
	workbook.creator = quote.issuer;
	const sheet = workbook.addWorksheet("Quotation", {
		pageSetup: {
			paperSize: 9,
			orientation: "portrait",
			fitToPage: true,
			fitToWidth: 1,
			fitToHeight: 0,
			margins: {
				left: 0.35,
				right: 0.35,
				top: 0.5,
				bottom: 0.5,
				header: 0.2,
				footer: 0.2,
			},
		},
		headerFooter: { oddFooter: "&CPage &P of &N" },
	});
	sheet.columns = [6, 46, 13, 10, 17, 19].map((width) => ({ width }));
	const fullWidth = (text: string, bold = false) => {
		for (const line of textLines(text, bold ? 30 : 45)) {
			const row = sheet.addRow([line]);
			sheet.mergeCells(row.number, 1, row.number, 6);
			row.height = bold ? 26 : 20;
			row.font = { name: "Arial", size: bold ? 15 : 11, bold };
			row.alignment = { vertical: "middle", wrapText: true };
		}
	};
	fullWidth(`Quotation ${quote.quoteNumber} (v${quote.version})`, true);
	fullWidth(quote.issuer);
	fullWidth(`Customer: ${quote.customer}`);
	fullWidth(`Inquiry: ${quote.inquiry}`);
	fullWidth(`Currency: ${quote.currency}`);
	sheet.addRow([]);
	const heading = sheet.addRow([
		"No.",
		"Description / SKU / Specification",
		"Quantity",
		"Unit",
		"Unit price",
		"Line total",
	]);
	heading.font = { name: "Arial", size: 10, bold: true };
	heading.height = 30;
	heading.alignment = { wrapText: true, vertical: "middle" };
	sheet.pageSetup.printTitlesRow = `1:${heading.number}`;
	quote.items.forEach((item, index) => {
		const description = [
			item.productName,
			item.sku ? `SKU: ${item.sku}` : null,
			item.specification,
		]
			.filter((value): value is string => value !== null)
			.join("\n");
		const descriptions = textLines(description, 22);
		const units = textLines(item.unit ?? "", 4);
		Array.from({ length: Math.max(descriptions.length, units.length) }).forEach(
			(_, continuation) => {
				const row = sheet.addRow([
					continuation ? "" : index + 1,
					descriptions[continuation] ?? "",
					continuation ? "" : Number(item.quantity),
					units[continuation] ?? "",
					continuation ? "" : Number(item.unitPrice),
					continuation ? "" : Number(item.lineTotal),
				]);
				row.font = { name: "Arial", size: 10 };
				row.height = 20;
				row.alignment = { vertical: "middle", wrapText: true };
				row.getCell(3).numFmt = "0.###";
				row.getCell(5).numFmt = "#,##0.00";
				row.getCell(6).numFmt = "#,##0.00";
				for (const column of [3, 5, 6])
					row.getCell(column).alignment = {
						vertical: "middle",
						horizontal: "right",
						shrinkToFit: true,
					};
			},
		);
	});
	sheet.addRow([]);
	fullWidth(`Subtotal: ${quote.currency} ${quote.subtotal}`);
	fullWidth(`Total: ${quote.currency} ${quote.total}`, true);
	for (const text of [
		quote.incoterm
			? `Terms: ${[quote.incoterm, quote.originPort, quote.destinationPort].filter(Boolean).join(" · ")}`
			: null,
		quote.paymentTerms ? `Payment: ${quote.paymentTerms}` : null,
		quote.leadTimeDays !== null
			? `Lead time: ${quote.leadTimeDays} days`
			: null,
		quote.validUntil ? `Valid until: ${quote.validUntil}` : null,
		quote.notes ? `Notes: ${quote.notes}` : null,
	])
		if (text) fullWidth(text);
	sheet.pageSetup.printArea = `A1:F${sheet.rowCount}`;
	return Buffer.from(await workbook.xlsx.writeBuffer());
}
