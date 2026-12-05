import type { Db } from "@crm/db";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { customerConfiguredContactFacts } from "./customer-follow-contact-facts";
import { customerFollowRulesSaveInput } from "./customer-follow-rules.contracts";
import { customerPoolRecordedCommunicationWhere } from "./customer-pool-contact-facts";
import { customerPoolAuthorizedRuleScope } from "./customer-pool-rule-scope";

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
		!Number.isFinite(now.getTime()) ||
		!Number.isInteger(limit) ||
		limit < 1 ||
		limit > 200 ||
		(afterId !== undefined && (!afterId.trim() || afterId.length > 100))
	)
		throw new BadRequestException("规则查询时间或数量无效");
	const rule = await db.customerPoolRule.findUnique({ where: { id: ruleId } });
	if (!rule) throw new ConflictException("公海规则已删除");
	const scope = await customerPoolAuthorizedRuleScope(
		db,
		rule.configuredById,
		rule.target,
		now,
	);
	if (!rule.enabled || rule.startsAt > forecastAt)
		return {
			ruleId: rule.id,
			ruleVersion: rule.version,
			checkedAt: now.toISOString(),
			candidates: [],
			nextCursor: null,
		};
	if (
		rule.condition !== "NO_CONTACT" ||
		!Number.isInteger(rule.days) ||
		rule.days < 1
	)
		throw new ConflictException("公海规则条件无效，请重新配置");
	const cutoff = new Date(
		Math.min(
			now.getTime(),
			forecastAt.getTime() - rule.days * 24 * 60 * 60 * 1000,
		),
	);
	if (!Number.isFinite(cutoff.getTime()))
		throw new ConflictException("公海规则时间范围无效");
	const whitelist = await db.customerPoolWhitelist.findMany({
		select: { userId: true },
	});
	const settings = await db.customerFollowRuleSettings.findUnique({
		where: { section: "CONTACT" },
		select: { events: true, version: true },
	});
	let contactWhere = customerPoolRecordedCommunicationWhere(cutoff, now);
	if (settings) {
		const parsed = customerFollowRulesSaveInput.safeParse({
			section: "CONTACT",
			...settings,
		});
		if (!parsed.success || parsed.data.section !== "CONTACT")
			throw new ConflictException("客户联系规则配置无效，请重新配置");
		const facts = customerConfiguredContactFacts(
			parsed.data.events,
			cutoff,
			now,
		);
		if (facts.unsupported.length)
			throw new ConflictException(
				"客户联系规则包含尚未接入的事件来源，无法执行自动移入公海",
			);
		contactWhere = facts.where;
	}
	const candidates = await db.company.findMany({
		where: {
			AND: [
				scope,
				{ poolState: "PRIVATE", createdAt: { lte: cutoff } },
				{
					OR: [
						{ ownerId: null },
						{ ownerId: { notIn: whitelist.map((row) => row.userId) } },
					],
				},
				{ NOT: contactWhere },
				...(afterId === undefined ? [] : [{ id: { gt: afterId } }]),
				...(companyId === undefined ? [] : [{ id: companyId }]),
			],
		},
		orderBy: { id: "asc" },
		take: limit,
		select: { id: true, ownerId: true, poolVersion: true },
	});
	return {
		ruleId: rule.id,
		ruleVersion: rule.version,
		checkedAt: now.toISOString(),
		candidates,
		nextCursor:
			candidates.length === limit ? (candidates.at(-1)?.id ?? null) : null,
	};
}
