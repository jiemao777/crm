import type { Db } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	HttpException,
} from "@nestjs/common";
import {
	createCustomerPoolRuleRun,
	executeCustomerPoolRuleRun,
} from "./customer-pool-rule-runs";
import { customerPoolAuthorizedRuleScope } from "./customer-pool-rule-scope";
import type { CustomerPoolTransitionsService } from "./customer-pool-transitions.service";

export async function enqueueCustomerPoolRuleRuns(
	db: Db,
	checkedAt: Date,
	limit = 100,
	afterRuleId?: string,
) {
	if (
		!Number.isFinite(checkedAt.getTime()) ||
		!Number.isInteger(limit) ||
		limit < 1 ||
		limit > 200
	)
		throw new BadRequestException("规则调度参数无效");
	const rules = await db.customerPoolRule.findMany({
		where: {
			enabled: true,
			startsAt: { lte: checkedAt },
			...(afterRuleId ? { id: { gt: afterRuleId } } : {}),
		},
		orderBy: { id: "asc" },
		take: limit,
	});
	const created: string[] = [];
	const rejected: string[] = [];
	for (const rule of rules) {
		try {
			await customerPoolAuthorizedRuleScope(
				db,
				rule.configuredById,
				rule.target,
				checkedAt,
			);
			const run = await createCustomerPoolRuleRun(
				db,
				rule.id,
				rule.version,
				checkedAt,
			);
			created.push(run.id);
		} catch (failure) {
			if (!(failure instanceof HttpException) || failure.getStatus() >= 500)
				return {
					created,
					rejected,
					failed: rule.id,
					nextCursor: afterRuleId ?? null,
				};
			rejected.push(rule.id);
		}
	}
	return {
		created,
		rejected,
		failed: null,
		nextCursor: rules.length === limit ? (rules.at(-1)?.id ?? null) : null,
	};
}

export async function dispatchCustomerPoolRuleRuns(
	db: Db,
	transitions: Pick<CustomerPoolTransitionsService, "autoRelease">,
	now: Date,
	limit = 10,
) {
	if (
		!Number.isFinite(now.getTime()) ||
		!Number.isInteger(limit) ||
		limit < 1 ||
		limit > 50
	)
		throw new BadRequestException("作业调度参数无效");
	const runs = await db.customerPoolRuleRun.findMany({
		where: {
			OR: [
				{ status: "PENDING" },
				{ status: "RUNNING", leaseUntil: { lte: now } },
			],
		},
		orderBy: [{ createdAt: "asc" }, { id: "asc" }],
		take: limit,
		select: { id: true, version: true },
	});
	const results: { runId: string; status: string }[] = [];
	for (const run of runs) {
		try {
			const result = await executeCustomerPoolRuleRun(
				db,
				transitions,
				run.id,
				run.version,
			);
			results.push({ runId: result.runId, status: result.status });
		} catch (failure) {
			results.push({
				runId: run.id,
				status:
					failure instanceof ConflictException
						? "LEASE_CONFLICT"
						: "DISPATCH_FAILED",
			});
		}
	}
	return results;
}
