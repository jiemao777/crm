import type { Db } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import type { AccessContext } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { customerImportRecordInput } from "./customer-import-record";
import { customerTagReadScope } from "./customer-tags.logic";

export type CustomerImportTarget = "PRIVATE" | "PUBLIC";

function importTargetField(value: unknown) {
	return value !== null && typeof value === "object" && "importTarget" in value
		? value.importTarget
		: undefined;
}

export async function customerImportTargetContext(
	db: Db,
	access: AccessService,
	userId: string,
	target: CustomerImportTarget = "PRIVATE",
) {
	const role = await requireWorkspaceRole(db, userId);
	if (target === "PRIVATE")
		return access.requestContext(userId, "companies.create", true);
	const permission = await access.effective(userId);
	if (
		permission.enabled
			? !(["read", "create"] as const).every((action) =>
					grantScopes(permission.grants, "customer_pool", action).includes(
						"all",
					),
				)
			: role !== "owner" && role !== "admin"
	)
		throw new ForbiddenException("没有读取全部公海客户或创建公海客户的权限");
	const company = {
		poolState: "PUBLIC",
		recycleEntry: { is: null },
		importRow: { is: { job: { is: { createdById: userId } } } },
	};
	const related = { company: { is: company } };
	const scopes = {
		CustomerImportJob: { createdById: userId },
		CustomerImportRow: { job: { is: { createdById: userId } } },
		Company: company,
		Contact: related,
		CustomerGroupMembership: related,
		CustomerTagAssignment: {
			AND: [related, { tag: { is: customerTagReadScope(userId) } }],
		},
		CustomerTag: customerTagReadScope(userId),
		AgentTask: { userId },
	};
	return {
		userId,
		grants: permission.grants,
		resource: "customer_pool",
		action: "create",
		scopes,
		writeScopes: scopes,
	} satisfies AccessContext;
}

export async function requireCustomerImportPoolUpdate(
	db: Db,
	access: AccessService,
	userId: string,
) {
	const role = await requireWorkspaceRole(db, userId);
	const permission = await access.effective(userId);
	if (
		permission.enabled
			? !grantScopes(permission.grants, "customer_pool", "update").includes(
					"all",
				)
			: role !== "owner" && role !== "admin"
	)
		throw new ForbiddenException("没有修改公海客户标签或分组的权限");
}

export async function customerImportJobTarget(
	db: Db,
	userId: string,
	jobId: string,
): Promise<CustomerImportTarget> {
	const job = await db.customerImportJob.findFirst({
		where: { id: jobId, createdById: userId },
		select: { id: true },
	});
	if (!job) throw new NotFoundException("导入任务不存在");
	const row = await db.customerImportRow.findFirst({
		where: {
			jobId,
			job: { createdById: userId },
			status: { in: ["PENDING", "IMPORTED"] },
		},
		orderBy: { recordNumber: "asc" },
		select: { data: true },
	});
	if (row)
		return customerImportRecordInput.shape.importTarget.parse(
			importTargetField(row.data),
		);
	const failed = await db.customerImportRow.findMany({
		where: { jobId, job: { createdById: userId } },
		orderBy: { recordNumber: "asc" },
		select: { data: true },
	});
	for (const item of failed) {
		if (item.data === null) continue;
		const parsed = customerImportRecordInput.shape.importTarget.safeParse(
			importTargetField(item.data),
		);
		if (parsed.success) return parsed.data;
	}
	return "PRIVATE";
}
