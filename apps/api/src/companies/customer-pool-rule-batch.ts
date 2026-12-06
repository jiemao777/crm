import { createHash } from "node:crypto";
import type { Db } from "@crm/db";
import { ConflictException } from "@nestjs/common";
import { customerPoolRuleCandidates } from "./customer-pool-rule-candidates";
import type { CustomerPoolTransitionsService } from "./customer-pool-transitions.service";

export function customerPoolRuleRequestId(
	ruleId: string,
	ruleVersion: number,
	companyId: string,
	poolVersion: number,
) {
	const bytes = createHash("sha256")
		.update(
			JSON.stringify([
				"AUTO_RELEASE",
				ruleId,
				ruleVersion,
				companyId,
				poolVersion,
			]),
		)
		.digest()
		.subarray(0, 16);
	bytes[6] = (bytes.readUInt8(6) & 15) | 80;
	bytes[8] = (bytes.readUInt8(8) & 63) | 128;
	const hex = bytes.toString("hex");
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function customerPoolRuleBatch(
	db: Db,
	transitions: Pick<CustomerPoolTransitionsService, "autoRelease">,
	ruleId: string,
	now: Date,
	afterId?: string,
	expectedRuleVersion?: number,
) {
	const page = await customerPoolRuleCandidates(db, ruleId, now, 100, afterId);
	if (
		expectedRuleVersion !== undefined &&
		page.ruleVersion !== expectedRuleVersion
	)
		throw new ConflictException("作业绑定的公海规则版本已变更");
	const completed: { companyId: string; eventId: string }[] = [];
	const skipped: string[] = [];
	for (const company of page.candidates) {
		const requestId = customerPoolRuleRequestId(
			page.ruleId,
			page.ruleVersion,
			company.id,
			company.poolVersion,
		);
		try {
			const receipt = await transitions.autoRelease({
				ruleId: page.ruleId,
				ruleVersion: page.ruleVersion,
				companyId: company.id,
				poolVersion: company.poolVersion,
				requestId,
			});
			completed.push({ companyId: company.id, eventId: receipt.eventId });
		} catch (failure) {
			if (failure instanceof ConflictException) {
				const current = await customerPoolRuleCandidates(
					db,
					ruleId,
					new Date(),
					1,
					undefined,
					company.id,
				);
				if (current.ruleVersion !== page.ruleVersion)
					throw new ConflictException("作业绑定的公海规则版本已变更");
				if (
					!current.candidates.some((candidate) => candidate.id === company.id)
				) {
					skipped.push(company.id);
					continue;
				}
			}
			return {
				status: "retry" as const,
				ruleId: page.ruleId,
				ruleVersion: page.ruleVersion,
				checkedAt: page.checkedAt,
				completed,
				skipped,
				failed: { companyId: company.id, requestId },
				nextCursor: afterId ?? null,
			};
		}
	}
	return {
		status:
			page.nextCursor === null ? ("complete" as const) : ("continue" as const),
		ruleId: page.ruleId,
		ruleVersion: page.ruleVersion,
		checkedAt: page.checkedAt,
		completed,
		skipped,
		failed: null,
		nextCursor: page.nextCursor,
	};
}
