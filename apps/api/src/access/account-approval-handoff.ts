import type { Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { canReviewPartner } from "../partner-reviews/partner-review";
import { AccessService } from "./access.service";
import { mayApprove, readApproverRestrictions } from "./approver-restriction";
import { type ApprovalFlow, hasWorkflowApproval } from "./workflow-approval";

export async function checkApprovalHandoff(
	tx: Prisma.TransactionClient,
	userId: string,
) {
	await checkPartnerReviewHandoff(tx, userId);
	const assigned = {
		OR: [{ approverId: userId }, { backupApproverId: userId }],
	};
	const select = {
		approverId: true,
		backupApproverId: true,
		submittedById: true,
	} as const;
	const [purchases, payments, sales] = await Promise.all([
		tx.purchaseOrder.findMany({
			where: { ...assigned, status: "PENDING_APPROVAL" },
			select: { ...select, poNumber: true },
		}),
		tx.paymentRequest.findMany({
			where: { ...assigned, status: "PENDING_APPROVAL" },
			select: { ...select, requestNumber: true },
		}),
		tx.salesOrder.findMany({
			where: {
				approvalState: "SUBMITTED",
				OR: [{ approverId: userId }, { fallbackApproverId: userId }],
			},
			select: {
				orderNumber: true,
				approverId: true,
				fallbackApproverId: true,
				submittedById: true,
			},
		}),
	]);
	const pending = [
		...purchases.map((row) => ({
			...row,
			number: row.poNumber,
			flow: "purchase_order" as const,
		})),
		...payments.map((row) => ({
			...row,
			number: row.requestNumber,
			flow: "payment_request" as const,
		})),
		...sales.map((row) => ({
			...row,
			number: row.orderNumber,
			backupApproverId: row.fallbackApproverId,
			flow: "sales_order" as const,
		})),
	];
	const candidates = [
		...new Set(
			pending.flatMap((row) =>
				[row.approverId, row.backupApproverId].filter(
					(id): id is string => !!id && id !== userId,
				),
			),
		),
	];
	const restrictions = await readApproverRestrictions(tx, candidates);
	const eligible = new Map<string, Set<ApprovalFlow>>();
	for (const id of candidates) {
		try {
			const access = await AccessService.effective(tx, id);
			eligible.set(
				id,
				new Set(
					(
						["sales_order", "purchase_order", "payment_request"] as const
					).filter((flow) => hasWorkflowApproval(access.grants, flow)),
				),
			);
		} catch (error) {
			if (!(error instanceof ForbiddenException)) throw error;
		}
	}
	for (const row of pending) {
		const other =
			row.approverId === userId ? row.backupApproverId : row.approverId;
		if (
			!other ||
			!eligible.get(other)?.has(row.flow) ||
			!mayApprove(restrictions, other, row.submittedById)
		)
			throw new ConflictException(
				`请先处理待审单据 ${row.number}，停用后将没有可用审批人`,
			);
	}
}

async function checkPartnerReviewHandoff(
	tx: Prisma.TransactionClient,
	userId: string,
) {
	const policy = await tx.partnerReviewPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!policy) return;
	const target = await AccessService.effective(tx, userId);
	const kinds = (["supplier", "logistics"] as const).filter((kind) =>
		canReviewPartner(target.grants, kind, policy.reviewerId === userId),
	);
	if (!kinds.length) return;
	const groups = await tx.partnerReview.groupBy({
		by: ["kind", "applicantId"],
		where: {
			kind: { in: kinds },
			status: "pending",
			applicantId: { not: userId },
		},
	});
	if (!groups.length) return;
	const members = await tx.member.findMany({
		where: {
			organizationId: WORKSPACE_ID,
			userId: { not: userId },
			user: { disabledAt: null },
		},
		select: { userId: true },
	});
	let remaining = groups;
	for (const member of members) {
		const candidate = await AccessService.effective(tx, member.userId);
		remaining = remaining.filter(
			(group) =>
				member.userId === group.applicantId ||
				!kinds.some(
					(kind) =>
						kind === group.kind &&
						canReviewPartner(
							candidate.grants,
							kind,
							policy.reviewerId === member.userId,
						),
				),
		);
		if (!remaining.length) return;
	}
	throw new ConflictException(
		"请先为待审的供应商或物流档案指定其他有权限的审核人",
	);
}
