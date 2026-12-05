import { z } from "zod";
import { manualLeadInput } from "../google/google.contracts";

export const adviceColumns = [
	"trustLevel",
	"email",
	"personName",
	"companyName",
	"user",
	"lastMail",
	"lastContactAt",
] as const;
const adviceListFields = z.object({
	q: z.string().trim().max(200).default(""),
	ownerIds: z.array(z.string().min(1)).max(100).default([]),
	contactFrom: z.string().datetime({ offset: true }).optional(),
	contactTo: z.string().datetime({ offset: true }).optional(),
	trustLevel: z.enum(["ALL", "HIGH", "MEDIUM", "LOW"]).default("ALL"),
	status: z
		.enum(["PENDING", "REJECTED", "ACCEPTED", "ACCEPTING", "ALL"])
		.default("PENDING"),
	notAcceptTypes: z.array(z.number().int().min(1).max(5)).max(5).default([]),
	sort: z
		.enum([
			"lastContactAt",
			"updatedAt",
			"createdAt",
			"email",
			"companyName",
			"trustLevel",
		])
		.default("updatedAt"),
	direction: z.enum(["asc", "desc"]).default("desc"),
	page: z.number().int().min(1).default(1),
	pageSize: z.number().int().min(1).max(100).default(30),
});
const validContactRange = (value: {
	contactFrom?: string;
	contactTo?: string;
}) =>
	!value.contactFrom ||
	!value.contactTo ||
	new Date(value.contactFrom) < new Date(value.contactTo);
export const adviceListInput = adviceListFields.refine(validContactRange, {
	message: "最近联系时间结束值必须晚于开始值",
	path: ["contactTo"],
});
export const adviceRejectInput = z
	.object({
		id: z.string().min(1),
		reason: z.number().int().min(1).max(5),
		remark: z.string().trim().max(2000).default(""),
	})
	.refine(
		(value) => value.reason !== 5 || value.remark.length > 0,
		"其他原因需要填写备注",
	);
export const adviceAcceptInput = z.object({
	id: z.string().min(1),
	fields: manualLeadInput.omit({ threadId: true }),
});
export const advicePreferenceInput = z
	.object({
		visibleColumns: z.array(z.enum(adviceColumns)).min(1).max(7),
		columnOrder: z.array(z.enum(adviceColumns)).length(7),
		filters: adviceListFields
			.omit({ page: true, pageSize: true })
			.refine(validContactRange, {
				message: "最近联系时间结束值必须晚于开始值",
				path: ["contactTo"],
			}),
	})
	.refine(
		(value) =>
			new Set(value.columnOrder).size === 7 &&
			new Set(value.visibleColumns).size === value.visibleColumns.length,
		"列设置不可重复",
	);
