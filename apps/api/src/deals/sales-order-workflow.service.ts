import { randomUUID } from "node:crypto";
import { WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { grantScopes, parseGrants } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import {
	allowedApprovers,
	assertMayApprove,
	restrictedSubmitters,
} from "../access/approver-restriction";
import { hasWorkflowApproval } from "../access/workflow-approval";
import { assertCanMutateOwner, requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type {
	reviewSalesOrderInput,
	salesMilestoneInput,
	submitSalesOrderInput,
} from "./deals.contracts";
import {
	rejectHistoricalSalesOrderWrite,
	requireSalesOrderOperational,
} from "./sales-order-scope";

const currentSalesOrder = {
	legacySource: null,
	company: {
		is: {
			poolState: "PRIVATE",
			fumengLegacyId: null,
			recycleEntry: { is: null },
		},
	},
} satisfies Prisma.SalesOrderWhereInput;

const workflowOrder = {
	id: true,
	companyId: true,
	status: true,
	approvalState: true,
	approvalRound: true,
	submittedById: true,
	approverId: true,
	fallbackApproverId: true,
	company: { select: { ownerId: true } },
	deal: { select: { ownerId: true } },
} satisfies Prisma.SalesOrderSelect;

export function affirmSeparation(
	applicantId: string,
	approverId: string,
	fallbackId?: string | null,
) {
	if (applicantId === approverId || applicantId === fallbackId)
		throw new ForbiddenException("申请人不能审核自己的销售订单");
	if (approverId === fallbackId)
		throw new BadRequestException("主审核人与备用审核人须不同");
}

export async function assignedSalesOrderWhere(
	db: Db,
	userId: string,
	includeReviewed = false,
): Promise<Prisma.SalesOrderWhereInput | null> {
	const { grants } = await withAccess(null, () =>
		AccessService.effective(db, userId),
	);
	const canApprove = hasWorkflowApproval(grants, "sales_order");
	const canTrack = grantScopes(grants, "sales_order", "track").includes("all");
	if (!canApprove && !canTrack) return null;
	const approvalState: Prisma.SalesOrderWhereInput["approvalState"] =
		includeReviewed
			? { in: ["SUBMITTED", "APPROVED", "REJECTED"] }
			: "SUBMITTED";
	const submitters = canApprove ? await restrictedSubmitters(db, userId) : null;
	const submittedBy = submitters
		? { submittedById: { in: [...submitters] } }
		: {};
	return {
		...currentSalesOrder,
		OR: [
			...(canApprove
				? [
						{ approvalState, approverId: userId, ...submittedBy },
						{
							approvalState,
							fallbackApproverId: userId,
							...submittedBy,
						},
					]
				: []),
			...(canTrack ? [{ milestones: { some: { ownerId: userId } } }] : []),
		],
	};
}

function optionalDate(value?: string | null) {
	return value == null ? value : new Date(`${value}T00:00:00.000Z`);
}

@Injectable()
export class SalesOrderWorkflowService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async approvers(userId: string) {
		return withAccess(null, async () => {
			await requireWorkspaceRole(this.db, userId);
			const roles = await this.db.accessRole.findMany({
				select: { id: true, grants: true },
			});
			const ids = roles
				.filter(({ grants }) =>
					grantScopes(parseGrants(grants), "sales_order", "approve").includes(
						"all",
					),
				)
				.map(({ id }) => id);
			const members = await this.db.accessMember.findMany({
				where: { roleIds: { hasSome: ids } },
				select: { userId: true },
			});
			const users = await this.db.user.findMany({
				where: {
					id: { in: members.map((member) => member.userId), not: userId },
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
				},
				select: { id: true, name: true },
				orderBy: [{ name: "asc" }, { id: "asc" }],
			});
			return allowedApprovers(this.db, users, userId);
		});
	}

	private async transaction<T>(
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		try {
			return await withAccess(null, () =>
				this.db.$transaction(operation, {
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
				}),
			);
		} catch (error) {
			if (isTransactionWriteConflict(error))
				throw new ConflictException("销售订单流程已更新，请刷新后重试");
			throw error;
		}
	}

	private async current(
		tx: Prisma.TransactionClient,
		userId: string,
		id: string,
	) {
		const order = await tx.salesOrder.findFirst({
			where: { ...currentSalesOrder, id },
			select: workflowOrder,
		});
		if (!order) await rejectHistoricalSalesOrderWrite(tx as Db, userId, id);
		if (!order || !(await customerTaskIsActive(tx, order, true)))
			throw new NotFoundException("销售订单不存在或不能操作");
		return order;
	}

	private async requireApprovalGrant(
		tx: Prisma.TransactionClient,
		userId: string,
	) {
		const { grants } = await AccessService.effective(tx, userId);
		if (!hasWorkflowApproval(grants, "sales_order"))
			throw new ForbiddenException("所选用户没有销售合同审核权限");
	}

	submit(userId: string, input: z.infer<typeof submitSalesOrderInput>) {
		return this.transaction(async (tx) => {
			const order = await this.current(tx, userId, input.id);
			await assertCanMutateOwner(
				tx as Db,
				userId,
				order.deal?.ownerId ?? order.company.ownerId,
			);
			affirmSeparation(userId, input.approverId, input.fallbackApproverId);
			if (
				order.status !== "DRAFT" ||
				order.approvalState === "SUBMITTED" ||
				order.approvalState === "APPROVED"
			)
				throw new ConflictException("当前销售订单不可提交审核");
			await this.requireApprovalGrant(tx, input.approverId);
			if (input.fallbackApproverId)
				await this.requireApprovalGrant(tx, input.fallbackApproverId);
			await assertMayApprove(
				tx,
				[input.approverId, input.fallbackApproverId],
				userId,
			);
			return tx.salesOrder.update({
				where: { id: order.id },
				data: {
					approvalState: "SUBMITTED",
					approvalRound: { increment: 1 },
					submittedById: userId,
					approverId: input.approverId,
					fallbackApproverId: input.fallbackApproverId ?? null,
					approvalEvents: {
						create: {
							round: order.approvalRound + 1,
							event: "SUBMITTED",
							actorId: userId,
							reviewerId: input.approverId,
							comment: input.comment || null,
						},
					},
				},
				select: { id: true, approvalState: true, approvalRound: true },
			});
		});
	}

	review(userId: string, input: z.infer<typeof reviewSalesOrderInput>) {
		return this.transaction(async (tx) => {
			const order = await this.current(tx, userId, input.id);
			await this.requireApprovalGrant(tx, userId);
			if (
				order.submittedById === userId ||
				(order.approverId !== userId && order.fallbackApproverId !== userId)
			)
				throw new ForbiddenException("仅可审核指派给本人的销售订单");
			await assertMayApprove(tx, [userId], order.submittedById);
			if (
				order.approvalState !== "SUBMITTED" ||
				order.approvalRound !== input.round
			)
				throw new ConflictException("审核已处理或轮次已变更");
			if (input.decision === "REJECTED" && !input.comment?.trim())
				throw new BadRequestException("请填写驳回原因");
			return tx.salesOrder.update({
				where: { id: order.id },
				data: {
					approvalState: input.decision,
					approvalEvents: {
						create: {
							round: order.approvalRound,
							event: input.decision,
							actorId: userId,
							reviewerId: order.approverId,
							comment: input.comment || null,
						},
					},
				},
				select: { id: true, approvalState: true, approvalRound: true },
			});
		});
	}

	saveMilestone(userId: string, input: z.infer<typeof salesMilestoneInput>) {
		return this.transaction(async (tx) => {
			const order = await this.current(tx, userId, input.id);
			requireSalesOrderOperational(order);
			const existing = input.milestoneId
				? await tx.salesOrderMilestone.findFirst({
						where: {
							id: input.milestoneId,
							orderId: order.id,
							legacySourceId: null,
						},
					})
				: null;
			if (input.milestoneId && !existing)
				throw new NotFoundException("跟单节点不存在");
			const access = await AccessService.effective(tx, userId);
			const manages =
				["owner", "admin"].includes(access.systemRole) ||
				(order.deal?.ownerId ?? order.company.ownerId) === userId;
			const tracks =
				existing?.ownerId === userId &&
				grantScopes(access.grants, "sales_order", "track").includes("all");
			const tracking = {
				status: input.status,
				actualDate: optionalDate(input.actualDate),
				note: input.note,
			};
			if (!manages) {
				if (!tracks || !existing)
					throw new ForbiddenException("没有维护该跟单节点的权限");
				return tx.salesOrderMilestone.update({
					where: { id: existing.id },
					data: tracking,
					select: { id: true },
				});
			}
			if (input.ownerId) await requireWorkspaceRole(tx, input.ownerId);
			const data = {
				...tracking,
				name: input.name,
				ownerId: input.ownerId,
				plannedDate: optionalDate(input.plannedDate),
				dueDate: optionalDate(input.dueDate),
			};
			if (existing)
				return tx.salesOrderMilestone.update({
					where: { id: existing.id },
					data,
					select: { id: true },
				});
			const last = await tx.salesOrderMilestone.findFirst({
				where: { orderId: order.id },
				orderBy: { sortOrder: "desc" },
				select: { sortOrder: true },
			});
			return tx.salesOrderMilestone.create({
				data: {
					...data,
					orderId: order.id,
					code: randomUUID(),
					sortOrder: (last?.sortOrder ?? 0) + 1,
				},
				select: { id: true },
			});
		});
	}
}
