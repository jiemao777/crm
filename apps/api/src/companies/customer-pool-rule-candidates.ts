import type { Db, Prisma } from "@crm/db";
import type { CustomerContactEvent } from "@crm/db/customer-follow-rules";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { customerConfiguredContactFacts } from "./customer-follow-contact-facts";
import { customerFollowRulesSaveInput } from "./customer-follow-rules.contracts";
import { customerPoolRecordedCommunicationWhere } from "./customer-pool-contact-facts";
import { customerPoolAuthorizedRuleScope } from "./customer-pool-rule-scope";

const DAY_MS = 86_400_000;

async function prepareRule(db: Db, ruleId: string, now: Date, through: Date) {
	if (!Number.isFinite(+now) || !Number.isFinite(+through))
		throw new BadRequestException("规则查询时间或数量无效");
	const rule = await db.customerPoolRule.findUnique({ where: { id: ruleId } });
	if (!rule) throw new ConflictException("公海规则已删除");
	const scope = await customerPoolAuthorizedRuleScope(
		db,
		rule.configuredById,
		rule.target,
		now,
	);
	if (!rule.enabled || rule.startsAt > through)
		return { rule, conditions: null };
	if (
		rule.condition !== "NO_CONTACT" ||
		!Number.isInteger(rule.days) ||
		rule.days < 1
	)
		throw new ConflictException("公海规则条件无效，请重新配置");
	const [whitelist, settings] = await Promise.all([
		db.customerPoolWhitelist.findMany({ select: { userId: true } }),
		db.customerFollowRuleSettings.findUnique({
			where: { section: "CONTACT" },
			select: { events: true, version: true },
		}),
	]);
	const protectedOwners = whitelist.map((row) => row.userId);
	let events: CustomerContactEvent[] | undefined;
	if (settings) {
		const parsed = customerFollowRulesSaveInput.safeParse({
			section: "CONTACT",
			...settings,
		});
		if (!parsed.success || parsed.data.section !== "CONTACT")
			throw new ConflictException("客户联系规则配置无效，请重新配置");
		events = parsed.data.events;
	}
	const interval = rule.days * DAY_MS;
	function conditions(forecastAt: Date): Prisma.CompanyWhereInput[] {
		const cutoff = new Date(Math.min(+now, +forecastAt - interval));
		if (!Number.isFinite(+cutoff))
			throw new ConflictException("公海规则时间范围无效");
		const facts = events && customerConfiguredContactFacts(events, cutoff, now);
		if (facts?.unsupported.length)
			throw new ConflictException(
				"客户联系规则包含尚未接入的事件来源，无法执行自动移入公海",
			);
		return [
			scope,
			{ poolState: "PRIVATE", createdAt: { lte: cutoff } },
			{ OR: [{ ownerId: null }, { ownerId: { notIn: protectedOwners } }] },
			{
				NOT:
					facts?.where ?? customerPoolRecordedCommunicationWhere(cutoff, now),
			},
		];
	}
	return { rule, conditions };
}

export async function customerPoolForecastWindows(
	db: Db,
	ruleId: string,
	now: Date,
	horizon: Date,
) {
	const { rule, conditions } = await prepareRule(db, ruleId, now, horizon);
	const windows: { dueAt: string; filters: Prisma.CompanyWhereInput[] }[] = [];
	if (!conditions) return windows;
	for (let day = 0; +now + day * DAY_MS <= +horizon; day++) {
		const forecastAt = new Date(+now + day * DAY_MS);
		if (forecastAt < rule.startsAt) continue;
		windows.push({
			dueAt: forecastAt.toISOString(),
			filters: conditions(forecastAt),
		});
		if (day >= rule.days) break;
	}
	return windows;
}

export async function customerPoolRuleCandidates(
	db: Db,
	ruleId: string,
	now: Date,
	limit = 100,
	afterId?: string,
	companyId?: string,
	forecastAt = now,
) {
	if (
		!Number.isInteger(limit) ||
		limit < 1 ||
		limit > 200 ||
		(afterId !== undefined && (!afterId.trim() || afterId.length > 100))
	)
		throw new BadRequestException("规则查询时间或数量无效");
	const { rule, conditions } = await prepareRule(db, ruleId, now, forecastAt);
	const metadata = {
		ruleId: rule.id,
		ruleVersion: rule.version,
		checkedAt: now.toISOString(),
	};
	if (!conditions) return { ...metadata, candidates: [], nextCursor: null };
	const candidates = await db.company.findMany({
		where: {
			AND: [
				...conditions(forecastAt),
				...(afterId === undefined ? [] : [{ id: { gt: afterId } }]),
				...(companyId === undefined ? [] : [{ id: companyId }]),
			],
		},
		orderBy: { id: "asc" },
		take: limit,
		select: { id: true, ownerId: true, poolVersion: true },
	});
	return {
		...metadata,
		candidates,
		nextCursor:
			candidates.length === limit ? (candidates.at(-1)?.id ?? null) : null,
	};
}
