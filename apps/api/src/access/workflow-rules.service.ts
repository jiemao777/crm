import { WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	Injectable,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceAdmin } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	type WorkflowNumberKind,
	workflowNumberKinds,
} from "./workflow-number";
import type { workflowRulesSaveInput } from "./workflow-rules.contracts";

const reservedPrefixes = new Set(["PI", "FUMENG"]);

function present(row: {
	version: number;
	purchaseApprovalThresholdCny: Prisma.Decimal | null;
	numberPrefixes: Prisma.JsonValue;
}) {
	const prefixes = row.numberPrefixes as Record<string, string | undefined>;
	return {
		version: row.version,
		purchaseApprovalThresholdCny:
			row.purchaseApprovalThresholdCny?.toString() ?? null,
		numberPrefixes: Object.fromEntries(
			workflowNumberKinds.map((kind) => [kind, prefixes[kind] ?? kind]),
		) as Record<WorkflowNumberKind, string>,
	};
}

@Injectable()
export class WorkflowRulesService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		return present(
			await this.db.workflowRules.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
			}),
		);
	}

	async save(actorId: string, input: z.infer<typeof workflowRulesSaveInput>) {
		const entries = workflowNumberKinds.map((kind) => ({
			kind,
			prefix: input.numberPrefixes[kind],
		}));
		if (
			new Set(entries.map((row) => row.prefix)).size !== entries.length ||
			entries.some((row) => reservedPrefixes.has(row.prefix))
		) {
			throw new BadRequestException(
				"编号前缀不能重复，也不能使用 PI 或 FUMENG 保留号段",
			);
		}
		try {
			return await this.db.$transaction(
				async (tx) => {
					await requireWorkspaceAdmin(tx as Db, actorId);
					const state = await tx.workflowRules.findUniqueOrThrow({
						where: { id: WORKSPACE_ID },
					});
					if (state.version !== input.version)
						throw new ConflictException("审批与编号规则已变更，请刷新后重试");
					await tx.workflowNumberPrefix.createMany({
						data: entries,
						skipDuplicates: true,
					});
					const owned = new Map(
						(
							await tx.workflowNumberPrefix.findMany({
								where: { prefix: { in: entries.map((row) => row.prefix) } },
							})
						).map((row) => [row.prefix, row.kind]),
					);
					if (entries.some((row) => owned.get(row.prefix) !== row.kind)) {
						throw new ConflictException(
							"所选编号前缀已由其他单据类型使用，请改用未使用的前缀",
						);
					}
					const updated = await tx.workflowRules.update({
						where: { id: WORKSPACE_ID, version: input.version },
						data: {
							purchaseApprovalThresholdCny: input.purchaseApprovalThresholdCny,
							numberPrefixes: input.numberPrefixes,
							version: { increment: 1 },
						},
					});
					const before = present(state);
					const after = present(updated);
					await tx.accessAudit.create({
						data: {
							actorId,
							action: "workflowRules.save",
							targetId: WORKSPACE_ID,
							before,
							after,
						},
					});
					return after;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				isTransactionWriteConflict(error) ||
				(error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2025")
			) {
				throw new ConflictException("审批与编号规则已变更，请刷新后重试");
			}
			throw error;
		}
	}
}
