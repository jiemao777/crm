import { type Db, Prisma } from "@crm/db";
import { type AccessGrant, grantScopes } from "@crm/db/access-policy";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { AccessService } from "./access.service";
import { assertMayApprove } from "./approver-restriction";

const approvalFlows = {
	sales_order: { label: "销售合同审核", party: "申请人" },
	purchase_order: { label: "采购审批", party: "经办人" },
	payment_request: { label: "请款审批", party: "申请人" },
} as const;

export type ApprovalFlow = keyof typeof approvalFlows;

export function hasWorkflowApproval(grants: AccessGrant[], flow: ApprovalFlow) {
	return (
		grantScopes(grants, flow, "approve").includes("all") &&
		(flow === "sales_order" ||
			grantScopes(grants, flow, "read").includes("all"))
	);
}

export async function validateWorkflowApprovers(
	tx: Prisma.TransactionClient,
	flow: Exclude<ApprovalFlow, "sales_order">,
	submitterId: string,
	ownerId: string | null,
	primaryId: string,
	backupId?: string | null,
) {
	const { label, party } = approvalFlows[flow];
	const candidates = backupId ? [primaryId, backupId] : [primaryId];
	if (
		primaryId === backupId ||
		candidates.some((id) => id === submitterId || id === ownerId)
	) {
		throw new BadRequestException(
			`审批人与备用审批人须分别指定，${party}和提交人不能自审`,
		);
	}
	for (const candidate of candidates) {
		const approver = await AccessService.effective(tx, candidate).catch(
			(error: unknown) => {
				if (error instanceof ForbiddenException)
					throw new BadRequestException(`${label}人未启用或无审批权限`);
				throw error;
			},
		);
		if (!hasWorkflowApproval(approver.grants, flow))
			throw new BadRequestException(`${label}人没有独立的${label}权限`);
	}
	await assertMayApprove(tx, candidates, submitterId);
}

export async function purchaseApprovalPolicy(
	db: Pick<Db, "workflowRules">,
	amountCny: Prisma.Decimal | null,
) {
	const rules = await db.workflowRules.findUniqueOrThrow({
		where: { id: "workspace" },
	});
	const threshold = rules.purchaseApprovalThresholdCny;
	return {
		version: rules.version,
		thresholdCny: threshold?.toString() ?? null,
		required:
			threshold === null || amountCny === null || amountCny.gte(threshold),
	};
}
