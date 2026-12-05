import { WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import {
	BadRequestException,
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { requireWorkspaceAdmin } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type {
	approverRestrictionRemoveInput,
	approverRestrictionSaveInput,
} from "./approver-restrictions.contracts";

type Tx = Prisma.TransactionClient;

async function activeMembers(db: Tx | Db, ids?: string[]) {
	return db.user.findMany({
		where: {
			...(ids ? { id: { in: ids } } : {}),
			disabledAt: null,
			members: { some: { organizationId: WORKSPACE_ID } },
		},
		select: { id: true, name: true },
		orderBy: [{ name: "asc" }, { id: "asc" }],
	});
}

@Injectable()
export class ApproverRestrictionsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		const [rows, members] = await Promise.all([
			this.db.approverRestriction.findMany({
				orderBy: { createdAt: "asc" },
			}),
			activeMembers(this.db),
		]);
		const names = new Map(
			(
				await this.db.user.findMany({
					where: {
						id: {
							in: rows.flatMap((row) => [row.approverId, ...row.submitterIds]),
						},
					},
					select: { id: true, name: true },
				})
			).map((user) => [user.id, user.name]),
		);
		return {
			members,
			rows: rows.map((row) => ({
				approverId: row.approverId,
				approverName: names.get(row.approverId) ?? "已删除成员",
				submitters: row.submitterIds.map((id) => ({
					id,
					name: names.get(id) ?? "已删除成员",
				})),
				version: row.version,
			})),
		};
	}

	private transaction<T>(operation: (tx: Tx) => Promise<T>) {
		return this.db.$transaction(operation, {
			isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
		});
	}

	save(actorId: string, input: z.infer<typeof approverRestrictionSaveInput>) {
		const submitterIds = [...new Set(input.submitterIds)];
		if (submitterIds.includes(input.approverId))
			throw new BadRequestException("审批人不能审批自己提交的单据");
		return this.transaction(async (tx) => {
			await requireWorkspaceAdmin(tx as Db, actorId);
			const found = await activeMembers(tx, [
				input.approverId,
				...submitterIds,
			]);
			if (found.length !== submitterIds.length + 1)
				throw new BadRequestException("审批人或提交人不是在职成员");
			const before = await tx.approverRestriction.findUnique({
				where: { approverId: input.approverId },
			});
			if ((before?.version ?? 0) !== input.version)
				throw new ConflictException("审批人限制已被修改，请刷新后重试");
			const after = before
				? await tx.approverRestriction.update({
						where: { approverId: input.approverId },
						data: { submitterIds, version: { increment: 1 } },
					})
				: await tx.approverRestriction.create({
						data: { approverId: input.approverId, submitterIds },
					});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "approver-restriction.save",
					targetId: input.approverId,
					before: before ? { submitterIds: before.submitterIds } : undefined,
					after: { submitterIds: after.submitterIds },
				},
			});
			return { approverId: after.approverId, version: after.version };
		});
	}

	remove(
		actorId: string,
		input: z.infer<typeof approverRestrictionRemoveInput>,
	) {
		return this.transaction(async (tx) => {
			await requireWorkspaceAdmin(tx as Db, actorId);
			const before = await tx.approverRestriction.findUnique({
				where: { approverId: input.approverId },
			});
			if (!before) throw new NotFoundException("审批人限制不存在");
			if (before.version !== input.version)
				throw new ConflictException("审批人限制已被修改，请刷新后重试");
			await tx.approverRestriction.delete({
				where: { approverId: input.approverId },
			});
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "approver-restriction.remove",
					targetId: input.approverId,
					before: { submitterIds: before.submitterIds },
				},
			});
			return { approverId: input.approverId };
		});
	}
}
