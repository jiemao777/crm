import { z } from "zod";
import {
	initialPartnerFields,
	validateInitialFields,
} from "../partner-reviews/partner-create.contracts";
import { listInput } from "../trpc/list-input";

const id = z.string().trim().min(1).max(100);
const version = z.number().int().positive();
const requiredText = (length: number) => z.string().trim().min(1).max(length);
const optionalText = (length: number) =>
	z
		.string()
		.trim()
		.max(length)
		.optional()
		.transform((value) => value || null);
const decimal = z
	.string()
	.trim()
	.regex(/^\d{1,12}(\.\d{1,6})?$/, "请输入有效的十进制金额");
const quantity = z
	.string()
	.trim()
	.regex(/^\d{1,14}(\.\d{1,4})?$/, "请输入有效数量");
const currency = z
	.string()
	.trim()
	.toUpperCase()
	.regex(/^[A-Z]{3}$/, "请输入三位币种代码");
const revision = { id: id.optional(), version: version.optional() };
const validRevision = (input: { id?: string; version?: number }) =>
	Boolean(input.id) === Boolean(input.version);
const revisionError = { message: "编辑时必须提交当前记录版本" };
const status = z.enum(["lead", "intent", "deal", "archived"]);
const businessCategory = z
	.union([z.enum(["domestic", "overseas"]), z.literal("")])
	.optional()
	.nullable()
	.transform((value) => value || null);

export const supplierListInput = listInput.extend({
	q: z.string().trim().max(200).default(""),
	status: status.optional(),
	source: z.enum(["all", "current", "fumeng"]).default("all"),
});

export const supplierDetailInput = z.object({ id });
export const supplierDeleteInput = z.object({ id, version });
export const supplierChildDeleteInput = supplierDeleteInput.extend({
	supplierId: id,
});
export const supplierSaveInput = z
	.object({
		...revision,
		...initialPartnerFields,
		code: requiredText(80).optional(),
		advantages: optionalText(2000),
		salespersonId: optionalText(100),
		name: requiredText(300),
		shortName: optionalText(160),
		businessCategory,
		legalName: optionalText(300),
		countryCode: optionalText(160),
		province: optionalText(160),
		city: optionalText(160),
		address: optionalText(1000),
		website: optionalText(1000),
		email: optionalText(320),
		phone: optionalText(100),
		whatsapp: optionalText(100),
		status: status.optional(),
		defaultCurrency: optionalText(40),
		paymentTerms: optionalText(400),
		paymentNetDays: z.number().int().min(0).max(3650).nullable().optional(),
		incoterm: optionalText(40),
		productScope: optionalText(1600),
		notes: optionalText(10000),
		contactName: optionalText(200),
		contactPhone: optionalText(100),
		contactMobile: optionalText(100),
		contactWechat: optionalText(100),
		contactIsPrimary: z.boolean().optional(),
	})
	.refine(validRevision, revisionError)
	.superRefine(validateInitialFields)
	.superRefine((input, ctx) => {
		const hasInitialContact = Boolean(
			input.contactName ||
				input.contactPhone ||
				input.contactMobile ||
				input.contactWechat ||
				input.contactIsPrimary !== undefined,
		);
		if (input.id) {
			if (hasInitialContact)
				ctx.addIssue({
					code: "custom",
					path: ["contactName"],
					message: "随附主联系人仅可用于新建档案",
				});
			return;
		}
		const required: [keyof typeof input, string][] = [
			["businessCategory", "请选择业务类别"],
			["shortName", "请填写供应商简称"],
			["address", "请填写地址"],
			["productScope", "请填写产品范围"],
			["phone", "请填写电话"],
			["advantages", "请填写优势"],
			["salespersonId", "请选择负责业务员"],
			["contactName", "请填写主联系人名字"],
			["contactPhone", "请填写主联系人电话"],
			["contactMobile", "请填写主联系人手机"],
			["contactWechat", "请填写主联系人微信"],
		];
		for (const [key, message] of required) {
			if (!input[key])
				ctx.addIssue({ code: "custom", path: [key], message });
		}
	})
	.transform((input) => ({
		...input,
		code: input.id ? input.code : undefined,
		status: input.id ? input.status : "lead",
	}));

export const supplierContactInput = z
	.object({
		...revision,
		supplierId: id,
		name: requiredText(200),
		position: optionalText(120),
		department: optionalText(120),
		email: optionalText(320),
		phone: optionalText(100),
		mobile: optionalText(100),
		wechat: optionalText(100),
		whatsapp: optionalText(100),
		fax: optionalText(100),
		isPrimary: z.boolean().default(false),
		notes: optionalText(3000),
	})
	.refine(validRevision, revisionError);

export const supplierBankInput = z
	.object({
		...revision,
		supplierId: id,
		number: z
			.string()
			.max(200)
			.optional()
			.transform((value) => (value?.trim() ? value : null)),
		holder: optionalText(300),
		bankName: requiredText(300),
		bankNameEn: optionalText(300),
		bankAddress: optionalText(1000),
		bankPhone: optionalText(100),
		swiftCode: optionalText(40),
		isDefault: z.boolean().default(false),
		notes: optionalText(3000),
	})
	.refine(validRevision, revisionError)
	.refine((input) => input.id || input.number, {
		message: "新增银行账户时请填写账号",
	});

export const supplierAccountNumberInput = z.object({ supplierId: id, id });

export const supplierQuoteListInput = listInput
	.pick({ page: true, pageSize: true })
	.extend({
		supplierId: id,
		linkId: id,
	});

export const supplierComparisonInput = z.object({ productId: id });

export const supplierQuoteInput = z
	.object({
		supplierId: id,
		productId: id,
		supplierProductName: optionalText(250),
		supplierSku: optionalText(100),
		currency,
		unitPrice: decimal,
		priceUnit: requiredText(60),
		moq: z
			.union([quantity, z.literal("")])
			.optional()
			.transform((value) => value || null),
		incoterm: optionalText(40),
		quoteDate: z.iso.date(),
		validUntil: z
			.union([z.iso.date(), z.literal("")])
			.optional()
			.transform((value) => value || null),
		notes: optionalText(3000),
	})
	.refine((input) => !input.validUntil || input.validUntil >= input.quoteDate, {
		message: "有效期不能早于报价日期",
		path: ["validUntil"],
	});
