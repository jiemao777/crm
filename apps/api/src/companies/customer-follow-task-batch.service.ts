import { type Db, Prisma } from "@crm/db";
import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { CustomerFollowTaskGenerationService } from "./customer-follow-task-generation.service";
import { customerFollowTaskAuthorizedScope } from "./customer-follow-task-scope";

@Injectable()
export class CustomerFollowTaskBatchService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(CustomerFollowTaskGenerationService)
		private readonly generation: CustomerFollowTaskGenerationService,
	) {}
	async generatePage(
		ruleId: string,
		executorId: string,
		now: Date,
		limit = 50,
		afterId?: string,
	) {
		if (
			![ruleId, executorId].every((id) => id.trim() && id.length <= 100) ||
			!Number.isFinite(now.getTime()) ||
			!Number.isInteger(limit) ||
			limit < 1 ||
			limit > 100 ||
			(afterId !== undefined && (!afterId.trim() || afterId.length > 100))
		)
			throw new BadRequestException("任务批次参数无效");
		const candidates = await this.db.$transaction(
			async (tx) => {
				const rule = await tx.customerFollowTaskRule.findUnique({
					where: { id: ruleId },
				});
				if (!rule?.enabled || rule.deletedAt) return [];
				const authorization = await customerFollowTaskAuthorizedScope(
					tx as Db,
					rule,
					executorId,
				);
				if (!authorization.allowed) return [];
				return tx.company.findMany({
					where: {
						AND: [
							authorization.scope,
							...(afterId ? [{ id: { gt: afterId } }] : []),
						],
					},
					orderBy: { id: "asc" },
					take: limit,
					select: { id: true },
				});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		const results = [];
		for (const company of candidates) {
			const result = await this.generation.generate(
				ruleId,
				company.id,
				executorId,
				now,
			);
			results.push({ companyId: company.id, ...result });
		}
		return {
			results,
			nextCursor:
				candidates.length === limit ? (candidates.at(-1)?.id ?? null) : null,
		};
	}
}
