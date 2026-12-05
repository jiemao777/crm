import { type Db, Prisma } from "@crm/db";
import {
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { companyListInput } from "./companies.contracts";
import { companyListScope } from "./company-list-scope";
import { companyRecentContactWhere } from "./company-recent-contact";
import { customerResolvedListFilterWhere } from "./customer-continent-filter";
import { customerCriteriaWhere } from "./customer-criteria-query";
import { customerPoolForecast } from "./customer-pool-forecast";
import {
	customerSegmentDeleteInput,
	customerSegmentFilters,
	customerSegmentSaveInput,
} from "./customer-segments.contracts";

@Injectable()
export class CustomerSegmentsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	private async authorize(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await this.access.assert(userId, "company", "read");
	}

	async list(userId: string) {
		await this.authorize(userId);
		const rows = await this.db.customerSegment.findMany({
			where: { userId },
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			select: {
				id: true,
				name: true,
				filters: true,
				version: true,
				kind: true,
				note: true,
			},
		});
		return rows.map((row) => ({
			...row,
			filters: customerSegmentFilters.parse(row.filters),
		}));
	}

	async counts(userId: string, scope: "all" | "mine") {
		await this.authorize(userId);
		const visible = await this.access.scope(userId, "company", "read");
		const now = new Date();
		const rows = await this.list(userId);
		const result: Record<string, number> = {};
		for (const row of rows) {
			const input = companyListInput.parse(row.filters);
			result[row.id] = await this.db.company.count({
				where: {
					AND: [
						visible,
						{ recycleEntry: null },
						companyListScope(scope, userId),
						companyListScope(input.scope, userId),
						await customerResolvedListFilterWhere(this.db, input, userId),
						...(input.contactWindow === "last7days"
							? [companyRecentContactWhere(userId, now)]
							: []),
					],
				},
			});
		}
		return result;
	}

	async poolForecast(userId: string, scope: "all" | "mine") {
		await this.authorize(userId);
		return customerPoolForecast(this.db, {
			AND: [
				await this.access.scope(userId, "company", "read"),
				companyListScope(scope, userId),
			],
		});
	}

	async save(userId: string, input: z.infer<typeof customerSegmentSaveInput>) {
		input = customerSegmentSaveInput.parse(input);
		await this.authorize(userId);
		if (input.filters.criteria)
			customerCriteriaWhere(input.filters.criteria, { userId });
		const data = {
			name: input.name,
			normalizedName: input.name.normalize("NFKC").toLocaleLowerCase("en-US"),
			filters: customerSegmentFilters.parse(input.filters),
		};
		try {
			return await this.db.$transaction(
				async (tx) => {
					await requireWorkspaceRole(tx, userId);
					await new AccessService(tx as Db).assert(userId, "company", "read");
					if (!input.id) {
						const row = await tx.customerSegment.create({
							data: { ...data, userId },
							select: { id: true, version: true },
						});
						return row;
					}
					const row = await tx.customerSegment.findFirst({
						where: { id: input.id, userId },
						select: { version: true },
					});
					if (!row) throw new NotFoundException("客群不存在");
					if (row.version !== input.version)
						throw new ConflictException("客群已更新，请刷新后重试");
					const updated = await tx.customerSegment.updateMany({
						where: { id: input.id, userId, version: input.version },
						data: { ...data, version: { increment: 1 } },
					});
					if (updated.count !== 1)
						throw new ConflictException("客群已更新，请刷新后重试");
					return { id: input.id, version: row.version + 1 };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2002"
			)
				throw new ConflictException("已有同名客群");
			throw error;
		}
	}

	async delete(
		userId: string,
		input: z.infer<typeof customerSegmentDeleteInput>,
	) {
		input = customerSegmentDeleteInput.parse(input);
		await this.authorize(userId);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx, userId);
				await new AccessService(tx as Db).assert(userId, "company", "read");
				const row = await tx.customerSegment.findFirst({
					where: { id: input.id, userId },
					select: { version: true },
				});
				if (!row) throw new NotFoundException("客群不存在");
				if (row.version !== input.version)
					throw new ConflictException("客群已更新，请刷新后重试");
				const result = await tx.customerSegment.deleteMany({
					where: { id: input.id, userId, version: input.version },
				});
				if (result.count !== 1)
					throw new ConflictException("客群已更新，请刷新后重试");
				return { id: input.id };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
