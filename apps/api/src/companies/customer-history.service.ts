import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import {
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	customerCompanyHistoryChanges,
	customerContactEditHistoryChanges,
	customerContactHistoryChanges,
} from "./customer-history";
import { customerPoolTimelineInput } from "./customer-pool.contracts";
import {
	customerTimelineBoundary,
	customerTimelinePage,
} from "./customer-timeline";

@Injectable()
export class CustomerHistoryService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async timeline(
		userId: string,
		raw: z.infer<typeof customerPoolTimelineInput>,
	) {
		const input = customerPoolTimelineInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				await access.assert(userId, "company", "read");
				const scope = await access.scope(userId, "company", "read");
				const company = await tx.company.findFirst({
					where: { id: input.companyId, poolState: "PRIVATE", AND: [scope] },
					select: { id: true },
				});
				if (!company) throw new NotFoundException("客户不存在或没有读取权限");
				const permission = await access.effective(userId);
				const contacts =
					!permission.enabled ||
					grantScopes(permission.grants, "contact", "read").length
						? await tx.contact.findMany({
								where: {
									companyId: company.id,
									AND: [await access.scope(userId, "contact", "read")],
								},
								select: { id: true },
							})
						: [];
				const base = {
					companyId: company.id,
					company: {
						is: { id: company.id, poolState: "PRIVATE" as const, AND: [scope] },
					},
					createdAt: { lte: new Date() },
				};
				const [changes, pool] = await Promise.all([
					tx.customerHistoryEvent.findMany({
						where: {
							AND: [
								base,
								customerTimelineBoundary("CUSTOMER", input.cursor),
								{
									OR: [
										{ kind: "COMPANY_EDIT", contactId: null },
										...(contacts.length
											? [
													{
														kind: {
															in: [
																"CONTACT_CREATE" as const,
																"CONTACT_EDIT" as const,
															],
														},
														contactId: { in: contacts.map((row) => row.id) },
													},
												]
											: []),
									],
								},
							],
						},
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						take: input.pageSize + 1,
						select: {
							id: true,
							kind: true,
							actorName: true,
							changes: true,
							createdAt: true,
						},
					}),
					tx.customerPoolEvent.findMany({
						where: {
							AND: [base, customerTimelineBoundary("POOL", input.cursor)],
						},
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						take: input.pageSize + 1,
						select: {
							id: true,
							kind: true,
							createdAt: true,
							reasonName: true,
							actorId: true,
							previousOwnerId: true,
							nextOwnerId: true,
						},
					}),
				]);
				const page = customerTimelinePage(
					[
						changes.map((row) => ({ ...row, source: "CUSTOMER" as const })),
						pool.map((row) => ({ ...row, source: "POOL" as const })),
					],
					input.pageSize,
				);
				const userIds = [
					...new Set(
						page.rows.flatMap((row) =>
							row.source === "POOL"
								? [row.actorId, row.previousOwnerId, row.nextOwnerId].filter(
										(id): id is string => id !== null,
									)
								: [],
						),
					),
				];
				const users = userIds.length
					? await tx.user.findMany({
							where: { id: { in: userIds } },
							select: { id: true, name: true },
						})
					: [];
				const names = new Map(users.map((row) => [row.id, row.name]));
				return {
					rows: page.rows.map((row) => {
						if (row.source === "POOL")
							return {
								source: row.source,
								id: row.id,
								kind: row.kind,
								createdAt: row.createdAt.toISOString(),
								reason: row.reasonName,
								actorName: names.get(row.actorId) ?? null,
								previousOwnerName: row.previousOwnerId
									? (names.get(row.previousOwnerId) ?? null)
									: null,
								nextOwnerName: row.nextOwnerId
									? (names.get(row.nextOwnerId) ?? null)
									: null,
							};
						const parsed =
							row.kind === "COMPANY_EDIT"
								? customerCompanyHistoryChanges.safeParse(row.changes)
								: row.kind === "CONTACT_EDIT"
									? customerContactEditHistoryChanges.safeParse(row.changes)
									: customerContactHistoryChanges.safeParse(row.changes);
						if (!parsed.success)
							throw new ConflictException("暂时无法读取客户操作历史");
						return {
							source: row.source,
							id: row.id,
							kind: row.kind,
							actorName: row.actorName,
							changes: parsed.data,
							createdAt: row.createdAt.toISOString(),
						};
					}),
					nextCursor: page.nextCursor,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
