import { type Db, Prisma } from "@crm/db";
import { readCustomerDuplicateScope } from "@crm/db/customer-duplicate-check";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { requireCustomerBulkAssignmentAccess } from "./customer-assignment-access";
import {
	customerBulkFieldInput,
	customerBulkPoolGroupOptionsInput,
} from "./customer-bulk-fields.contracts";
import { applyCustomerBulkPoolGroup } from "./customer-bulk-pool-group";
import { appendCustomerHistory } from "./customer-history";

@Injectable()
export class CustomerBulkFieldsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async apply(userId: string, input: z.infer<typeof customerBulkFieldInput>) {
		input = customerBulkFieldInput.parse(input);
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			"companies.update",
			true,
		);
		const operation = () =>
			this.db.$transaction(
				async (tx) => {
					if (input.field === "poolGroupId")
						await readCustomerDuplicateScope(tx);
					await requireCustomerBulkAssignmentAccess(
						tx as Db,
						userId,
						input.companyIds,
					);
					if (input.field === "poolGroupId")
						return applyCustomerBulkPoolGroup(tx, userId, input);
					if (
						input.field === "businessTypeId" &&
						!(await tx.customerBusinessType.findUnique({
							where: { id: input.value },
							select: { id: true },
						}))
					)
						throw new NotFoundException("客户类型已删除，请重新选择");
					if (
						input.field === "customerStageId" &&
						!(await tx.customerStage.findUnique({
							where: { id: input.value },
							select: { id: true },
						}))
					)
						throw new NotFoundException("客户阶段已删除，请重新选择");
					const snapshotSelect = {
						id: true,
						customerStarRating: true,
						purchaseIntent: true,
						annualPurchaseBand: true,
						businessType: { select: { id: true, name: true } },
						customerStage: { select: { id: true, name: true } },
					} as const;
					const before = await tx.company.findMany({
						where: { id: { in: input.companyIds }, poolState: "PRIVATE" },
						select: snapshotSelect,
					});
					if (before.length !== input.companyIds.length)
						throw new ConflictException("客户已更新，请刷新后重试");
					const result = await tx.company.updateMany({
						where: { id: { in: input.companyIds }, poolState: "PRIVATE" },
						data:
							input.field === "purchaseIntent"
								? { purchaseIntent: input.value }
								: input.field === "annualPurchaseBand"
									? { annualPurchaseBand: input.value }
									: input.field === "customerStarRating"
										? { customerStarRating: input.value }
										: input.field === "businessTypeId"
											? { businessTypeId: input.value }
											: { customerStageId: input.value },
					});
					if (result.count !== input.companyIds.length)
						throw new ConflictException("客户已更新，请刷新后重试");
					const after = await tx.company.findMany({
						where: { id: { in: input.companyIds }, poolState: "PRIVATE" },
						select: snapshotSelect,
					});
					const updatedById = new Map(
						after.map((company) => [company.id, company]),
					);
					for (const company of before) {
						const updated = updatedById.get(company.id);
						if (!updated)
							throw new ConflictException("客户已更新，请刷新后重试");
						if (
							input.field === "customerStageId" ||
							input.field === "businessTypeId"
						) {
							const relation =
								input.field === "customerStageId"
									? "customerStage"
									: "businessType";
							if (company[relation]?.id !== updated[relation]?.id)
								await appendCustomerHistory(tx, {
									companyId: company.id,
									actorId: userId,
									kind: "COMPANY_EDIT",
									changes: [
										{
											field:
												relation === "customerStage" ? "stage" : "businessType",
											before: company[relation]?.name ?? null,
											after: updated[relation]?.name ?? null,
										},
									],
								});
						} else if (company[input.field] !== updated[input.field]) {
							const beforeValue = company[input.field];
							const afterValue = updated[input.field];
							await appendCustomerHistory(tx, {
								companyId: company.id,
								actorId: userId,
								kind: "COMPANY_EDIT",
								changes: [
									{
										field:
											input.field === "customerStarRating"
												? "starRating"
												: input.field,
										before: beforeValue === null ? null : String(beforeValue),
										after: afterValue === null ? null : String(afterValue),
									},
								],
							});
						}
					}
					return {
						companyIds: input.companyIds,
						field: input.field,
						value: input.value,
						updated: result.count,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		try {
			return await (context ? withAccess(context, operation) : operation());
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2034"
			)
				throw new ConflictException("客户已更新，请刷新后重试");
			throw error;
		}
	}

	async poolGroupOptions(
		userId: string,
		raw: z.infer<typeof customerBulkPoolGroupOptionsInput>,
	) {
		const input = customerBulkPoolGroupOptionsInput.parse(raw);
		const context = await this.access.requestContext(
			userId,
			"companies.update",
			true,
		);
		const operation = () =>
			this.db.$transaction(
				async (tx) => {
					const settings = await readCustomerDuplicateScope(tx);
					await requireCustomerBulkAssignmentAccess(
						tx as Db,
						userId,
						input.companyIds,
					);
					if (!settings.enabled)
						return {
							enabled: false,
							groups: [] as { id: string; name: string }[],
						};
					const companies = await tx.company.findMany({
						where: { id: { in: input.companyIds }, poolState: "PRIVATE" },
						select: {
							ownerId: true,
							followingMembers: { select: { userId: true } },
						},
					});
					const people = new Set<string>();
					for (const company of companies) {
						const followers = [
							...company.followingMembers.map((item) => item.userId),
							...(company.ownerId ? [company.ownerId] : []),
						];
						if (!followers.length)
							return {
								enabled: true,
								groups: [] as { id: string; name: string }[],
							};
						for (const person of followers) people.add(person);
					}
					if (
						(await tx.user.count({
							where: {
								id: { in: [...people] },
								disabledAt: null,
								members: { some: { organizationId: WORKSPACE_ID } },
							},
						})) !== people.size
					)
						return {
							enabled: true,
							groups: [] as { id: string; name: string }[],
						};
					const groups = await tx.customerPoolGroup.findMany({
						where: {
							AND: [...people].map((userId) => ({
								members: { some: { userId } },
							})),
						},
						select: { id: true, name: true },
						orderBy: [{ name: "asc" }, { id: "asc" }],
					});
					return { enabled: true, groups };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		return context ? withAccess(context, operation) : operation();
	}
}
