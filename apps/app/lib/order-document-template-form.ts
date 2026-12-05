import { z } from "zod";

export const orderDocumentFields = [
	["document.number", "单证编号", "Document number"],
	["order.number", "订单号", "Order number"],
	["order.status", "订单状态", "Order status"],
	["order.currency", "币种", "Currency"],
	["order.totalAmount", "订单金额", "Order amount"],
	["order.sampleFeeApplied", "已抵样品费", "Sample fee applied"],
	["order.outstandingAmount", "剩余应付", "Remaining to pay"],
	["order.incoterm", "价格条款", "Incoterm"],
	["order.paymentTerms", "付款条款", "Payment terms"],
	["order.notes", "订单备注", "Order notes"],
	["order.createdAt", "创建时间", "Created at"],
	["order.shipDate", "发货时间", "Shipping date"],
	["order.deliveryDate", "交货时间", "Delivery date"],
	["order.packingRequirements", "装箱要求", "Packing requirements"],
	["order.deliveryTerms", "交付条款", "Delivery terms"],
	["order.portOfLoading", "装运港", "Port of loading"],
	["order.portOfDischarge", "卸货港", "Port of discharge"],
	["customer.name", "客户名称", "Customer name"],
	["customer.domain", "客户域名", "Customer domain"],
	["customer.country", "客户国家", "Customer country"],
	["customer.city", "客户城市", "Customer city"],
	["customer.address", "客户地址", "Customer address"],
	["fundAccount.name", "资金账户名称", "Fund account"],
	["fundAccount.holder", "开户名", "Account holder"],
	["fundAccount.bank", "开户行", "Bank"],
	["fundAccount.number", "银行账号", "Bank account number"],
	["fundAccount.address", "开户行地址", "Bank address"],
	[
		"fundAccount.moreInformation",
		"银行账户补充信息",
		"Additional account information",
	],
	["seller.name", "卖方名称", "Seller name"],
	["shipment.number", "出运编号", "Shipment number"],
	["shipment.date", "出运日期", "Shipment date"],
	["shipment.etd", "预计离港日期", "ETD"],
	["shipment.eta", "预计到港日期", "ETA"],
	["shipment.portOfLoading", "出运装货港", "Shipment port of loading"],
	["shipment.portOfDischarge", "出运卸货港", "Shipment port of discharge"],
	["shipment.vessel", "船名", "Vessel"],
	["shipment.voyage", "航次", "Voyage"],
	["shipment.containerNo", "集装箱号", "Container number"],
	["shipment.billOfLadingNo", "提单号", "Bill of lading number"],
] as const;
export const orderDocumentItemFields = [
	["description", "产品名称", "Product description"],
	["sku", "产品编码", "SKU"],
	["quantity", "数量", "Quantity"],
	["unitPrice", "单价", "Unit price"],
	["totalPrice", "明细金额", "Line amount"],
	["unit", "单位", "Unit"],
	["cartonCount", "箱数", "Cartons"],
	["netWeight", "净重", "Net weight"],
	["grossWeight", "毛重", "Gross weight"],
	["volume", "体积", "Volume"],
] as const;
const field = z.enum(orderDocumentFields.map((item) => item[0]));
const itemField = z.enum(orderDocumentItemFields.map((item) => item[0]));

export const orderDocumentTemplateForm = z
	.object({
		name: z.string().trim().min(1).max(200),
		kind: z.enum(["PI", "CI", "PL", "CONTRACT"]).default("PI"),
		sheet: z.string().min(1).max(31),
		cells: z
			.array(
				z.object({
					id: z.string(),
					address: z
						.string()
						.trim()
						.toUpperCase()
						.regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/),
					field,
				}),
			)
			.max(200),
		includeItems: z.boolean(),
		startRow: z.number().int().positive().max(1048576),
		capacity: z.number().int().positive().max(1000),
		columns: z
			.array(
				z.object({
					id: z.string(),
					address: z
						.string()
						.trim()
						.toUpperCase()
						.regex(/^[A-Z]{1,3}$/),
					field: itemField,
				}),
			)
			.max(100),
	})
	.superRefine((value, context) => {
		if (
			value.kind !== "PI" &&
			value.cells.some(
				({ field }) =>
					field === "order.sampleFeeApplied" ||
					field === "order.outstandingAmount",
			)
		)
			context.addIssue({
				code: "custom",
				message: "只有 PI 模板可绑定样品费抵扣与剩余应付",
			});
		if (
			value.kind !== "PI" &&
			value.cells.filter(({ field }) => field === "document.number").length !==
				1
		)
			context.addIssue({
				code: "custom",
				message: "请配置一个单证编号单元格 / Map one document number cell",
			});
		if (
			new Set(value.cells.map((item) => item.address)).size !==
				value.cells.length ||
			(value.includeItems &&
				(new Set(value.columns.map((item) => item.address)).size !==
					value.columns.length ||
					!value.columns.length ||
					value.startRow + value.capacity - 1 > 1048576))
		)
			context.addIssue({
				code: "custom",
				message:
					"模板地址重复或明细区域无效 / Duplicate addresses or invalid item region",
			});
	});
export type OrderDocumentTemplateForm = z.infer<
	typeof orderDocumentTemplateForm
>;

export function blankOrderDocumentTemplateForm(): OrderDocumentTemplateForm {
	return {
		name: "",
		kind: "PI",
		sheet: "Sheet1",
		cells: [{ id: crypto.randomUUID(), address: "A1", field: "order.number" }],
		includeItems: true,
		startRow: 5,
		capacity: 20,
		columns: orderDocumentItemFields
			.filter((item) =>
				["description", "quantity", "unitPrice", "totalPrice"].includes(
					item[0],
				),
			)
			.map((item, index) => ({
				id: crypto.randomUUID(),
				address: String.fromCharCode(65 + index),
				field: item[0],
			})),
	};
}

export function orderDocumentTemplateBindings(raw: OrderDocumentTemplateForm) {
	const input = orderDocumentTemplateForm.parse(raw);
	return {
		sheet: input.sheet,
		cells: Object.fromEntries(
			input.cells.map((item) => [item.address, item.field]),
		),
		...(input.includeItems
			? {
					items: {
						startRow: input.startRow,
						capacity: input.capacity,
						columns: Object.fromEntries(
							input.columns.map((item) => [item.address, item.field]),
						),
					},
				}
			: {}),
	};
}
