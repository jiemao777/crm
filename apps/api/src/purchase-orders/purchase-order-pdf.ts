import ExcelJS from "exceljs";
import { convertSalesOrderDocumentPdf } from "../deals/sales-order-document-pdf";
import type { PurchaseOrderDetail } from "./purchase-orders.service";

export async function purchaseOrderPdf(order: PurchaseOrderDetail) {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("采购订单", {
		pageSetup: {
			paperSize: 9,
			orientation: "landscape",
			fitToPage: true,
			fitToWidth: 1,
			fitToHeight: 0,
			printTitlesRow: "1:7",
		},
	});
	sheet.columns = [
		{ width: 6 },
		{ width: 25 },
		{ width: 28 },
		{ width: 15 },
		{ width: 11 },
		{ width: 15 },
		{ width: 14 },
		{ width: 12 },
		{ width: 16 },
		{ width: 20 },
	];
	sheet.mergeCells("A1:J1");
	sheet.getCell("A1").value = order.legacySource
		? "采购订单 · 孚盟历史"
		: "采购订单 / Purchase Order";
	sheet.getCell("A1").font = { size: 18, bold: true };
	sheet.getRow(1).height = 30;
	const header = [
		[
			"采购单号",
			order.legacyNumber ?? order.poNumber,
			null,
			"供应商",
			order.supplier?.name,
		],
		["采购日期", order.orderDate, null, "预计交货", order.expectedDeliveryDate],
		["供应商单号", order.supplierOrderNumber, null, "贸易条款", order.incoterm],
		["结算币种", order.currency, null, "付款条件", order.paymentTerms],
		[
			"账期（天）",
			order.paymentNetDays,
			null,
			"发运 / 到货",
			[order.etd, order.eta].filter(Boolean).join(" / "),
		],
	];
	for (const values of header) {
		const row = sheet.addRow(values);
		sheet.mergeCells(`E${row.number}:J${row.number}`);
	}
	const titles = sheet.addRow([
		"序号",
		"产品",
		"规格",
		"供应商货号",
		"单位",
		"数量",
		"单价",
		"币种",
		"小计",
		"备注",
	]);
	titles.font = { bold: true, color: { argb: "FFFFFFFF" } };
	titles.fill = {
		type: "pattern",
		pattern: "solid",
		fgColor: { argb: "FF253952" },
	};
	titles.height = 23;
	for (const item of order.items)
		sheet.addRow([
			item.lineNo,
			item.productName,
			item.specification,
			item.supplierSku,
			item.unit,
			item.quantity,
			item.unitPrice,
			item.currency,
			item.amount,
			item.notes,
		]);
	sheet.addRow([]);
	for (const summary of [
		["小计", order.subtotal, order.currency],
		["运费", order.shippingCost, order.currency],
		["税额", order.taxAmount, order.currency],
		["应付合计", order.totalAmount, order.currency],
		["本币合计", order.baseTotalAmount, order.baseCurrency],
	])
		sheet.addRow([null, null, null, null, null, null, ...summary]).font = {
			bold: true,
		};
	if (order.notes) {
		const notes = sheet.addRow(["备注", order.notes]);
		sheet.mergeCells(`B${notes.number}:J${notes.number}`);
	}
	sheet.eachRow((row) =>
		row.eachCell((cell) => {
			cell.alignment = { vertical: "middle", wrapText: true };
		}),
	);
	return convertSalesOrderDocumentPdf(
		Buffer.from(await workbook.xlsx.writeBuffer()),
	);
}
