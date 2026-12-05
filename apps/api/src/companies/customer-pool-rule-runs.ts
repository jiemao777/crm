import { randomUUID } from "node:crypto";
import type { Db } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	HttpException,
} from "@nestjs/common";
import { customerPoolRuleBatch } from "./customer-pool-rule-batch";
import type { CustomerPoolTransitionsService } from "./customer-pool-transitions.service";

export async function createCustomerPoolRuleRun(
	db: Db,
	ruleId: string,
	ruleVersion: number,
	checkedAt: Date,
) {
	if (
		!ruleId.trim() ||
		ruleId.length > 100 ||
		!Number.isInteger(ruleVersion) ||
		ruleVersion < 1 ||
		!Number.isFinite(checkedAt.getTime())
	)
		throw new BadRequestException("公海规则作业参数无效");
	return db.customerPoolRuleRun.upsert({
		where: { ruleId_ruleVersion_checkedAt: { ruleId, ruleVersion, checkedAt } },
		create: { ruleId, ruleVersion, checkedAt },
		update: {},
	});
}

export async function leaseCustomerPoolRuleRun(
	db: Db,
	id: string,
	version: number,
	now: Date,
) {
	if (
		!Number.isInteger(version) ||
		version < 1 ||
		!Number.isFinite(now.getTime())
	)
		throw new BadRequestException("作业租约参数无效");
	const leaseId = randomUUID();
	const leaseUntil = new Date(now.getTime() + 60_000);
	const updated = await db.customerPoolRuleRun.updateMany({
		where: {
			id,
			version,
			OR: [
				{ status: "PENDING" },
				{ status: "RUNNING", leaseUntil: { lte: now } },
			],
		},
		data: {
			status: "RUNNING",
			leaseId,
			leaseUntil,
			attempts: { increment: 1 },
			version: { increment: 1 },
			failureCode: null,
		},
	});
	if (updated.count !== 1)
		throw new ConflictException("公海作业已被领取或版本已变更");
	const run = await db.customerPoolRuleRun.findFirst({
		where: { id, leaseId, version: version + 1, status: "RUNNING" },
	});
	if (!run) throw new ConflictException("公海作业租约已失效");
	return run;
}

export async function checkpointCustomerPoolRuleRun(
	db: Db,
	run: { id: string; version: number; leaseId: string | null },
	status: "PENDING" | "COMPLETE" | "FAILED",
	cursor: string | null,
	failureCode: string | null,
	now: Date,
) {
	if (
		!run.leaseId ||
		!Number.isFinite(now.getTime()) ||
		(failureCode !== null && !/^[A-Z_]{1,64}$/.test(failureCode))
	)
		throw new BadRequestException("公海作业检查点参数无效");
	const updated = await db.customerPoolRuleRun.updateMany({
		where: {
			id: run.id,
			version: run.version,
			leaseId: run.leaseId,
			status: "RUNNING",
			leaseUntil: { gt: now },
		},
		data: {
			status,
			cursor,
			failureCode,
			leaseId: null,
			leaseUntil: null,
			version: { increment: 1 },
			...(failureCode === null ? { attempts: 0 } : {}),
		},
	});
	if (updated.count !== 1)
		throw new ConflictException("公海作业租约已失效，不能保存进度");
}

export async function executeCustomerPoolRuleRun(
	db: Db,
	transitions: Pick<CustomerPoolTransitionsService, "autoRelease">,
	id: string,
	version: number,
) {
	const run = await leaseCustomerPoolRuleRun(db, id, version, new Date());
	if (!run.leaseId) throw new ConflictException("公海作业租约已失效");
	const lease = { id: run.id, version: run.version, leaseId: run.leaseId };
	let result: Awaited<ReturnType<typeof customerPoolRuleBatch>>;
	try {
		result = await customerPoolRuleBatch(
			db,
			{ autoRelease: (input) => transitions.autoRelease(input, lease) },
			run.ruleId,
			run.checkedAt,
			run.cursor ?? undefined,
			run.ruleVersion,
		);
	} catch (failure) {
		const statusCode =
			failure instanceof HttpException ? failure.getStatus() : 500;
		const status = statusCode < 500 || run.attempts >= 3 ? "FAILED" : "PENDING";
		await checkpointCustomerPoolRuleRun(
			db,
			run,
			status,
			run.cursor,
			statusCode === 403
				? "PERMISSION_DENIED"
				: statusCode === 409
					? "RULE_CHANGED"
					: "RUN_FAILED",
			new Date(),
		);
		return { runId: run.id, status, completed: 0, nextCursor: run.cursor };
	}
	const status =
		result.status === "complete"
			? "COMPLETE"
			: run.attempts >= 3 && result.status === "retry"
				? "FAILED"
				: "PENDING";
	await checkpointCustomerPoolRuleRun(
		db,
		run,
		status,
		result.nextCursor,
		result.status === "retry" ? "TRANSITION_FAILED" : null,
		new Date(),
	);
	return {
		runId: run.id,
		status,
		completed: result.completed.length,
		nextCursor: result.nextCursor,
	};
}
