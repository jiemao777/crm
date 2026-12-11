import { normalizeLogisticsKind } from "@crm/db/partner-field-options";
import { z } from "zod";
import {
	initialPartnerFields,
	validateInitialFields,
} from "../partner-reviews/partner-create.contracts";
import { listInput } from "../trpc/list-input";

export const shipmentStatuses = [
	"DRAFT",
	"CONFIRMED",
	"SHIPPED",
	"DELIVERED",
	"CANCELLED",
	"HISTORICAL",
] as const;
export const shipmentTypes = [
	"SEA",
	"AIR",
	"LAND",
	"COURIER",
	"OTHER",
] as const;
export const shipmentTransitions = [
	"confirm",
	"ship",
	"deliver",
	"cancel",
] as const;

const id = z.string().trim().min(1).max(200);
const searchText = z.string().trim().max(200);
const optionalText = (limit: number) => z.string().trim().max(limit).nullish();
const version = z.number().int().min(1).max(2_147_483_646);
const source = z.enum(["current", "fumeng", "all"]);
const date = z.iso.date().refine((value) => Number(value.slice(0, 4)) >= 1900);
const positive = (value: string) => /[1-9]/.test(value);
const decimal = (scale: number) =>
	z
		.string()
		.trim()
		.regex(new RegExp(`^\\d{1,${18 - scale}}(?:\\.\\d{1,${scale}})?$`));
const shipmentItemInput = z
	.object({
		salesOrderItemId: id,
		quantity: decimal(4).refine(positive),
		cartonCount: z.number().int().min(0).max(2_147_483_647).nullish(),
		unitsPerCarton: decimal(4).refine(positive).nullish(),
		netWeight: decimal(4).nullish(),
		grossWeight: decimal(4).nullish(),
		volume: decimal(6).nullish(),
		hsCode: optionalText(32),
		notes: optionalText(2000),
	})
	.strict();

export const shipmentListInput = listInput.extend({
	q: searchText.default(""),
	page: z.number().int().min(1).max(100000).default(1),
	source: source.default("current"),
	status: z.enum(shipmentStatuses).optional(),
});
export const shipmentDetailInput = z.object({ id }).strict();
export const shipmentOptionsInput = z
	.object({
		q: searchText.optional(),
		orderId: id.optional(),
		shipmentId: id.optional(),
		logisticsQuery: searchText.optional(),
		page: z.number().int().min(1).max(1000).default(1),
		pageSize: z.number().int().min(1).max(100).default(50),
	})
	.strict();
export const shipmentSaveInput = z
	.object({
		id: id.optional(),
		version: version.optional(),
		shipmentDate: date,
		shipmentType: z.enum(shipmentTypes),
		logisticsCompanyId: id.nullish(),
		etd: date.nullish(),
		eta: date.nullish(),
		portOfLoading: optionalText(200),
		portOfDischarge: optionalText(200),
		trackingNo: optionalText(120),
		containerNo: optionalText(120),
		bookingNo: optionalText(120),
		vessel: optionalText(160),
		voyage: optionalText(120),
		carrier: optionalText(200),
		billOfLadingNo: optionalText(120),
		customsDeclarationNo: optionalText(120),
		notes: optionalText(4000),
		items: z.array(shipmentItemInput).min(1).max(200),
	})
	.strict()
	.superRefine((value, context) => {
		if (Boolean(value.id) !== (value.version !== undefined))
			context.addIssue({
				code: "custom",
				path: ["version"],
				message: "修改出运安排须提供当前版本",
			});
		if (value.etd && value.eta && value.etd > value.eta)
			context.addIssue({
				code: "custom",
				path: ["eta"],
				message: "预计到达日期不能早于预计出运日期",
			});
		if (
			new Set(value.items.map((item) => item.salesOrderItemId)).size !==
			value.items.length
		)
			context.addIssue({
				code: "custom",
				path: ["items"],
				message: "同一销售明细在一张出运安排中只能出现一次",
			});
	});
export const shipmentTransitionInput = z
	.object({
		id,
		version,
		action: z.enum(shipmentTransitions),
		note: optionalText(2000),
	})
	.strict();

export const logisticsListInput = listInput.extend({
	q: searchText.default(""),
	page: z.number().int().min(1).max(100000).default(1),
	source: source.default("current"),
	active: z.boolean().optional(),
});
export const logisticsDetailInput = z.object({ id }).strict();
export const logisticsBankNumberInput = z
	.object({ logisticsCompanyId: id, id })
	.strict();
export const logisticsRemoveBankInput = z
	.object({ logisticsCompanyId: id, id, version })
	.strict();
export const logisticsSaveBankInput = z
	.object({
		logisticsCompanyId: id,
		id: id.optional(),
		version: version.optional(),
		bankName: z.string().trim().min(1).max(300),
		number: z
			.string()
			.max(200)
			.optional()
			.transform((value) => (value?.trim() ? value : undefined)),
		accountName: z.string().max(300),
		branch: optionalText(300),
		swiftCode: optionalText(40),
		currency: optionalText(40),
		notes: optionalText(3000),
		isDefault: z.boolean().default(false),
	})
	.strict()
	.refine(
		(v) => Boolean(v.id) === Boolean(v.version),
		"编辑时必须提交当前记录版本",
	)
	.refine((v) => v.id || v.number?.trim(), "新增银行账户时请填写账号");
export const logisticsSaveInput = z
	.object({
		id: id.optional(),
		version: version.optional(),
		...initialPartnerFields,
		code: z.string().trim().min(1).max(120).optional(),
		name: z.string().trim().min(1).max(250),
		shortName: optionalText(120),
		englishName: optionalText(250),
		kind: z.string().max(80).nullish(),
		contactPerson: optionalText(150),
		phone: optionalText(100),
		fax: optionalText(100),
		email: z.union([z.email().max(250), z.literal("")]).nullish(),
		address: optionalText(1000),
		website: optionalText(500),
		countryCode: optionalText(16),
		province: optionalText(120),
		city: optionalText(120),
		postcode: optionalText(50),
		taxNumber: optionalText(100),
		advantages: optionalText(2000),
		settlementCurrency: optionalText(40),
		notes: optionalText(4000),
		active: z.boolean().default(true),
	})
	.strict()
	.superRefine((value, context) => {
		if (Boolean(value.id) !== (value.version !== undefined))
			context.addIssue({
				code: "custom",
				path: ["version"],
				message: "修改物流公司须提供当前版本",
			});
		if (!value.id) {
			if (!value.address)
				context.addIssue({
					code: "custom",
					path: ["address"],
					message: "请填写地址",
				});
			if (!value.phone)
				context.addIssue({
					code: "custom",
					path: ["phone"],
					message: "请填写电话",
				});
			if (!value.advantages)
				context.addIssue({
					code: "custom",
					path: ["advantages"],
					message: "请填写优势",
				});
		}
	})
	.superRefine(validateInitialFields)
	.transform((input) => ({
		...input,
		code: input.id ? input.code : undefined,
		kind: input.kind
			? normalizeLogisticsKind(input.kind)
			: input.id
				? input.kind
				: "other",
	}));
export const logisticsDeleteInput = z.object({ id, version }).strict();

export type ShipmentTransition = (typeof shipmentTransitions)[number];
export type ShipmentAction = ShipmentTransition | "edit";
