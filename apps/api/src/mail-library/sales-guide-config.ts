import { type Db, Prisma } from "@crm/db";
import {
	SALES_GUIDE_DEFAULT_FLOW,
	type SalesGuideFlow,
	type SalesGuideLink,
	salesGuideCatalog,
	salesGuideLinks,
} from "@crm/db/mail-sales-guide";
import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

const name = z.string().trim().min(1).max(50);
const id = z
	.string()
	.min(1)
	.max(100)
	.regex(/^[a-zA-Z0-9-]+$/);
export const guideLinkInput = z.object({
	stage: z.string().max(50),
	step: z.string().max(50),
	flowId: id.optional(),
	stageId: id.optional(),
	stepId: id.optional(),
});
const step = z.object({ id, name });
const stage = z.object({ id, name, steps: z.array(step).max(50) });
const flow = z.object({ id, name, stages: z.array(stage).max(20) });
export const guideConfigInput = z
	.object({
		expectedVersion: z.number().int().min(0),
		flows: z.array(flow).max(20),
	})
	.superRefine((input, ctx) => {
		const ids = new Set<string>(
			salesGuideCatalog([SALES_GUIDE_DEFAULT_FLOW]).flatMap((link) => [
				link.flowId,
				link.stageId,
				link.stepId,
			]),
		);
		const unique = (entries: { id: string; name: string }[]) => {
			const names = new Set<string>();
			for (const entry of entries) {
				if (
					ids.has(entry.id) ||
					entry.id.startsWith("standard") ||
					names.has(entry.name.toLocaleLowerCase())
				)
					ctx.addIssue({
						code: "custom",
						message: "名称不能重复，标识不能重复或占用标准流程标识",
					});
				ids.add(entry.id);
				names.add(entry.name.toLocaleLowerCase());
			}
		};
		unique(input.flows);
		if (input.flows.some((item) => item.name === SALES_GUIDE_DEFAULT_FLOW.name))
			ctx.addIssue({ code: "custom", message: "不能使用标准流程名称" });
		let count = 0;
		for (const item of input.flows) {
			unique(item.stages);
			for (const itemStage of item.stages) {
				unique(itemStage.steps);
				count += itemStage.steps.length;
			}
		}
		if (count > 1000)
			ctx.addIssue({ code: "custom", message: "最多设置 1000 个自定义环节" });
	});

type Client = Pick<Db, "salesGuideConfig">;
export async function readGuideConfig(db: Client) {
	const row = await db.salesGuideConfig.findUnique({
		where: { id: "workspace" },
	});
	return {
		version: row?.version ?? 0,
		flows: row
			? (row.flows as SalesGuideFlow[])
			: [structuredClone(SALES_GUIDE_DEFAULT_FLOW)],
	};
}
export async function lockGuideConfig(db: Prisma.TransactionClient) {
	await db.salesGuideConfig.upsert({
		where: { id: "workspace" },
		create: {
			id: "workspace",
			flows: JSON.parse(JSON.stringify([SALES_GUIDE_DEFAULT_FLOW])),
		},
		update: {},
	});
	await db.$queryRaw`SELECT "id" FROM "salesGuideConfig" WHERE "id" = 'workspace' FOR UPDATE`;
	return readGuideConfig(db);
}
export function resolveGuideLinks(
	links: SalesGuideLink[],
	flows: SalesGuideFlow[],
) {
	const catalog = salesGuideCatalog(flows);
	const result = links.map((link) => {
		const matches = catalog.filter((entry) =>
			link.stepId
				? entry.stepId === link.stepId &&
					(!link.flowId || link.flowId === entry.flowId)
				: entry.flowId === (link.flowId ?? "standard") &&
					entry.stage === link.stage &&
					entry.step === link.step,
		);
		const [match] = matches;
		if (matches.length !== 1 || !match)
			throw new BadRequestException("销售环节已变更或删除，请刷新并重新选择。");
		return match;
	});
	return Array.from(
		new Map(result.map((link) => [link.stepId, link])).values(),
	);
}
export function displayGuideLinks(
	row: { stage: string; step: string; links?: unknown },
	flows: SalesGuideFlow[],
) {
	const catalog = salesGuideCatalog(flows);
	return salesGuideLinks(row).flatMap((link) => {
		const entry = catalog.find((item) =>
			link.stepId
				? item.stepId === link.stepId
				: item.flowId === "standard" &&
					item.stage === link.stage &&
					item.step === link.step,
		);
		return entry ? [entry] : [];
	});
}
