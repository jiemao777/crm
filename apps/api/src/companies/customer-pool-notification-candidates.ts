import type { Db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException } from "@nestjs/common";
import { customerPoolRuleCandidates } from "./customer-pool-rule-candidates";

export async function customerPoolNotificationCandidates(
	db: Db,
	ruleId: string,
	now: Date,
	limit = 100,
	afterId?: string,
	companyId?: string,
) {
	const settings = await db.customerPoolSettings.findUnique({
		where: { id: WORKSPACE_ID },
		select: { notificationLeadDays: true, version: true },
	});
	if (!settings || settings.notificationLeadDays === null)
		return { candidates: [], nextCursor: null };
	const rule = await db.customerPoolRule.findUnique({
		where: { id: ruleId },
		select: { enabled: true, startsAt: true, version: true },
	});
	if (!rule || !rule.enabled || rule.startsAt > now)
		return { candidates: [], nextCursor: null };
	const horizon = new Date(
		now.getTime() + settings.notificationLeadDays * 86_400_000,
	);
	const forecast = await customerPoolRuleCandidates(
		db,
		ruleId,
		horizon,
		limit,
		afterId,
		companyId,
	);
	if (forecast.ruleVersion !== rule.version)
		throw new ConflictException("公海规则已变更，请重新检查提醒");
	const candidates: {
		companyId: string;
		recipientId: string;
		poolVersion: number;
		ruleVersion: number;
		settingsVersion: number;
		checkedAt: Date;
		horizon: Date;
	}[] = [];
	for (const candidate of forecast.candidates) {
		if (!candidate.ownerId) continue;
		const due = await customerPoolRuleCandidates(
			db,
			ruleId,
			now,
			1,
			undefined,
			candidate.id,
		);
		if (due.ruleVersion !== forecast.ruleVersion)
			throw new ConflictException("公海规则已变更，请重新检查提醒");
		if (due.candidates.length) continue;
		candidates.push({
			companyId: candidate.id,
			recipientId: candidate.ownerId,
			poolVersion: candidate.poolVersion,
			ruleVersion: forecast.ruleVersion,
			settingsVersion: settings.version,
			checkedAt: now,
			horizon,
		});
	}
	return { candidates, nextCursor: forecast.nextCursor };
}
