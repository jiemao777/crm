import { z } from "zod";

export const systemFeedbackStatuses = [
	"OPEN",
	"IN_PROGRESS",
	"RESOLVED",
	"CLOSED",
] as const;

const id = z.string().trim().min(1).max(200);
const version = z.number().int().positive().max(2_147_483_646);

export const feedbackListInput = z.object({
	scope: z.enum(["mine", "all"]).default("mine"),
	status: z.enum(systemFeedbackStatuses).optional(),
	page: z.number().int().min(1).default(1),
	pageSize: z.number().int().min(1).max(50).default(20),
});

export const feedbackCreateInput = z.object({
	title: z.string().trim().min(1, "请填写问题标题").max(200),
	description: z.string().trim().min(1, "请填写问题描述").max(5000),
	pagePath: z.string().trim().max(500).nullish(),
});

export const feedbackDetailInput = z.object({ id });

export const feedbackUpdateInput = z.object({
	id,
	version,
	status: z.enum(systemFeedbackStatuses),
	adminReply: z.string().trim().max(5000).nullish(),
});

export const feedbackMarkReadInput = z.object({ id });

export type SystemFeedbackStatus = (typeof systemFeedbackStatuses)[number];
