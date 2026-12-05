import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	companyBulkFollowInput,
	type companyFollowInput,
} from "./companies.contracts";

@Injectable()
export class CustomerFollowsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async setMany(userId: string, input: z.infer<typeof companyBulkFollowInput>) {
		input = companyBulkFollowInput.parse(input);
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			"companies.setFollows",
			true,
		);
		const operation = () =>
			this.db.$transaction(
				async (tx) => {
					await requireWorkspaceRole(tx, userId);
					for (const companyId of [...input.ids].sort()) {
						if (!(await customerTaskIsActive(tx, { companyId }, true)))
							throw new NotFoundException("客户不存在或已进入回收箱");
					}
					const transactionAccess = new AccessService(tx as Db);
					await transactionAccess.assert(userId, "company", "read");
					const readable = await transactionAccess.scope(userId, "company");
					const companies = await tx.company.findMany({
						where: {
							AND: [
								{ id: { in: input.ids } },
								readable,
								...(context?.scopes.Company ? [context.scopes.Company] : []),
							],
						},
						select: { id: true },
					});
					if (companies.length !== input.ids.length)
						throw new NotFoundException("所选客户不存在或无读取权限");
					if (input.followed) {
						await tx.customerFollow.createMany({
							data: input.ids.map((companyId) => ({ companyId, userId })),
							skipDuplicates: true,
						});
					} else {
						await tx.customerFollow.deleteMany({
							where: { companyId: { in: input.ids }, userId },
						});
					}
					return { ids: input.ids, followed: input.followed };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		return context ? withAccess(context, operation) : operation();
	}

	async set(userId: string, input: z.infer<typeof companyFollowInput>) {
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			"companies.setFollow",
			true,
		);
		const operation = () =>
			this.db.$transaction(
				async (tx) => {
					await requireWorkspaceRole(tx, userId);
					if (!(await customerTaskIsActive(tx, { companyId: input.id }, true)))
						throw new NotFoundException("客户不存在或已进入回收箱");
					const transactionAccess = new AccessService(tx as Db);
					await transactionAccess.assert(userId, "company", "read");
					const readable = await transactionAccess.scope(userId, "company");
					const company = await tx.company.findUnique({
						where: {
							id: input.id,
							AND: [
								readable,
								...(context?.scopes.Company ? [context.scopes.Company] : []),
							],
						},
						select: { id: true },
					});
					if (!company) throw new NotFoundException("客户不存在或无读取权限");
					if (input.followed) {
						await tx.customerFollow.createMany({
							data: [{ companyId: input.id, userId }],
							skipDuplicates: true,
						});
					} else {
						await tx.customerFollow.deleteMany({
							where: { companyId: input.id, userId },
						});
					}
					return { id: input.id, followed: input.followed };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		return context ? withAccess(context, operation) : operation();
	}
}
