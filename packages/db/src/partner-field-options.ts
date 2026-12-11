export const supplierBusinessCategoryOptions = [
	{ value: "domestic", label: "国内" },
	{ value: "overseas", label: "国外" },
] as const;

export function normalizeSupplierBusinessCategory(value: string) {
	return (
		supplierBusinessCategoryOptions.find((option) => option.label === value)
			?.value ?? value
	);
}

export function supplierBusinessCategoryLabel(value: string) {
	return (
		supplierBusinessCategoryOptions.find(
			(option) => option.value === value || option.label === value,
		)?.label ?? value
	);
}

export const logisticsKindOptions = [
	{ value: "freight_forwarder", label: "货运/货代" },
	{ value: "express", label: "快递" },
	{ value: "bank", label: "银行" },
	{ value: "inspection", label: "检验/认证" },
	{ value: "insurance", label: "保险" },
	{ value: "other", label: "其他" },
] as const;

export function normalizeLogisticsKind(value: string) {
	return (
		logisticsKindOptions.find((option) => option.label === value)?.value ??
		value
	);
}

export function logisticsKindLabel(value: string) {
	return (
		logisticsKindOptions.find((option) => option.value === value)?.label ??
		value
	);
}

export const partnerDocumentOptions = [
	{ value: "business_license", label: "营业执照" },
	{ value: "bank_info", label: "银行信息/开户资料" },
	{ value: "other", label: "其他附件" },
] as const;

export function partnerDocumentLabel(value: string) {
	if (value === "银行信息、开户资料") return "银行信息/开户资料";
	return (
		partnerDocumentOptions.find(
			(option) => option.value === value || option.label === value,
		)?.label ?? "其他附件"
	);
}
