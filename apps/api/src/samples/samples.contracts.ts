import { z } from "zod";

const id = z.string().min(1).max(200);
const date = z.iso.date();
const text = z.string().trim().max(2000).nullable().optional();

export const sampleStatus = z.enum([
	"REQUESTED",
	"PREPARING",
	"SHIPPED",
	"DELIVERED",
	"APPROVED",
	"REJECTED",
]);
export const sampleKey = z.object({ id });
export const sampleCompany = z.object({ companyId: id });
export const sampleList = z.object({
	companyId: id.optional(),
	status: sampleStatus.optional(),
	q: z.string().trim().max(200).optional(),
	archived: z.boolean().optional(),
	page: z.number().int().min(1).max(5000).default(1),
});

const revision = z.object({
	product: z.string().trim().min(1, "请填写产品").max(200),
	quantity: z.number().int().min(1).max(1000000),
	variant: text,
	requirements: text,
	notes: text,
	shipTo: text,
	items: z
		.array(
			z.object({
				productId: id.nullable().optional(),
				productName: z.string().trim().min(1).max(200),
				specification: text,
				unit: z.string().trim().max(32).nullable().optional(),
				quantity: z.number().positive().max(1000000),
				unitPrice: z
					.number()
					.nonnegative()
					.max(1000000000)
					.nullable()
					.optional(),
				notes: text,
			}),
		)
		.max(100)
		.default([]),
	documentIds: z.array(id).max(25).default([]),
});

export const createSample = sampleCompany.extend({
	kind: z.enum(["STOCK", "CUSTOM"]),
	revision,
});
export const sampleVersion = sampleKey.extend({
	expectedVersion: z.number().int().positive(),
});
export const editSampleRevision = sampleVersion.extend({ revision });
export const sampleShipment = sampleVersion.extend({
	shipTo: z.string().trim().min(1, "请填写收件信息").max(2000),
	courier: z.string().trim().min(1, "请填写承运商").max(200),
	trackingNo: z.string().trim().min(1, "请填写运单号").max(120),
	shippedAt: date,
});
export const sampleDelivery = sampleVersion.extend({ deliveredAt: date });
export const sampleFeedback = sampleVersion.extend({
	feedback: z.string().trim().min(1, "请填写客户反馈").max(2000),
	feedbackDate: date,
	decision: z.enum(["RECORDED", "APPROVED", "REJECTED"]),
});

export type SampleRevisionInput = z.input<typeof revision>;
