import { type Db, Prisma } from "@crm/db";
import { CustomerCapacityExceededError } from "@crm/db/customer-capacity";
import {
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import {
	CustomerRecycleQualificationDenied,
	requireCustomerRecycleQualification,
} from "@crm/db/customer-recycle-authorization";
import { assertCustomerRestoreCapacity } from "@crm/db/customer-recycle-capacity";
import {
	applyCustomerRecycleTransition,
	CustomerRecycleTransitionConflict,
} from "@crm/db/customer-recycle-transition";
import { lockCustomerTaskSubjects } from "@crm/db/customer-task-lifecycle";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { customerDeletionLinkedInventory } from "./customer-deletion-impact";
import {
	customerRecycleListInput,
	customerRecyclePrepareInput,
	customerRecycleRestoreManyInput,
	customerRecycleTransitionInput,
} from "./customer-recycle.contracts";

@Injectable()
export class CustomerRecycleService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async deletionImpact(
		actorId: string,
		raw: z.input<typeof customerRecyclePrepareInput>,
	) {
		const input = customerRecyclePrepareInput.parse(raw);
		return executeCustomerRecycle(() =>
			this.db.$transaction(
				async (tx) => {
					await requireCustomerRecycleQualification(tx, actorId);
					const access = new AccessService(tx as Db);
					await access.assert(actorId, "company", "read");
					await access.assert(actorId, "company", "delete");
					const company = await tx.company.findFirst({
						where: {
							id: input.companyId,
							recycleEntry: { isNot: null },
							AND: [
								await access.scope(actorId, "company", "read"),
								await access.scope(actorId, "company", "delete"),
							],
						},
						select: { id: true, recycleState: { select: { version: true } } },
					});
					if (!company)
						throw new NotFoundException("回收客户不存在或没有删除权限");
					const links = await tx.$queryRaw<
						Array<{
							schema: string;
							table: string;
							field: string;
							action: string;
						}>
					>`
				SELECT n.nspname::text AS schema, c.relname::text AS table, a.attname::text AS field, k.confdeltype::text AS action
				FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
				JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum=k.conkey[1]
				WHERE k.contype='f' AND k.confrelid=to_regclass('company') AND cardinality(k.conkey)=1
				ORDER BY n.nspname,c.relname,a.attname
			`;
					const references = [];
					for (const link of links) {
						const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
						const [row] = await tx.$queryRaw<Array<{ count: bigint }>>(
							Prisma.sql`SELECT count(*) AS count FROM ${Prisma.raw(`${quote(link.schema)}.${quote(link.table)}`)} WHERE ${Prisma.raw(quote(link.field))}=${company.id}`,
						);
						if (!row)
							throw new Error("Customer deletion reference count unavailable");
						references.push({
							table: link.table,
							field: link.field,
							databaseAction: link.action,
							count: row.count.toString(),
						});
					}
					return {
						companyId: company.id,
						expectedVersion: company.recycleState?.version ?? 1,
						references,
						coverage: "DIRECT_SINGLE_COLUMN_FOREIGN_KEYS" as const,
						linkedInventory: await customerDeletionLinkedInventory(
							tx,
							company.id,
						),
						executable: false as const,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
			),
		);
	}

	async restoreMany(
		actorId: string,
		raw: z.input<typeof customerRecycleRestoreManyInput>,
	) {
		const input = customerRecycleRestoreManyInput.parse(raw);
		return executeCustomerRecycle(() =>
			this.db.$transaction(
				async (tx) => {
					await readCustomerDuplicateScope(tx);
					await requireCustomerRecycleQualification(tx, actorId);
					await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('customer-recycle-batch-restore'))`;
					for (const item of [...input.items].sort((a, b) =>
						a.requestId.localeCompare(b.requestId),
					))
						await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-recycle:${actorId}`}), hashtext(${item.requestId}))`;
					await lockCustomerTaskSubjects(tx, input.items);
					const receipts = [];
					for (const item of [...input.items].sort((a, b) =>
						a.companyId.localeCompare(b.companyId),
					)) {
						const receipt = await applyCustomerRecycleTransition(
							tx,
							{ ...item, actorId, operation: "RESTORE" },
							async (transaction) => {
								await requireCustomerRecycleQualification(transaction, actorId);
								const access = new AccessService(transaction as Db);
								await access.assert(actorId, "company", "update");
								const scope = await access.scope(actorId, "company", "update");
								if (
									!(await transaction.company.findFirst({
										where: { id: item.companyId, AND: [scope] },
										select: { id: true },
									}))
								)
									throw new NotFoundException("客户不存在或没有恢复权限");
							},
							(transaction) =>
								assertCustomerRestoreCapacity(transaction, item.companyId),
						);
						receipts.push(receipt);
					}
					return { receipts };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			),
		);
	}

	async prepare(
		actorId: string,
		raw: z.input<typeof customerRecyclePrepareInput>,
	) {
		const input = customerRecyclePrepareInput.parse(raw);
		return executeCustomerRecycle(() =>
			this.db.$transaction(
				async (tx) => {
					await requireCustomerRecycleQualification(tx, actorId);
					const access = new AccessService(tx as Db);
					await access.assert(actorId, "company", "read");
					const scope = await access.scope(actorId, "company", "read");
					const company = await tx.company.findFirst({
						where: { id: input.companyId, AND: [scope] },
						select: {
							id: true,
							name: true,
							recycleState: { select: { version: true } },
							recycleEntry: { select: { deletedAt: true } },
						},
					});
					if (!company) throw new NotFoundException("客户不存在或没有读取权限");
					return {
						companyId: company.id,
						name: company.name,
						expectedVersion: company.recycleState?.version ?? 1,
						recycled: company.recycleEntry !== null,
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
			),
		);
	}

	async list(actorId: string, raw: z.input<typeof customerRecycleListInput>) {
		const input = customerRecycleListInput.parse(raw);
		return executeCustomerRecycle(() =>
			this.db.$transaction(
				async (tx) => {
					await requireCustomerRecycleQualification(tx, actorId);
					const access = new AccessService(tx as Db);
					await access.assert(actorId, "company", "read");
					const scope = await access.scope(actorId, "company", "read");
					const where: Prisma.CustomerRecycleEntryWhereInput = {
						company: {
							is: {
								AND: [scope],
								...(input.search
									? { name: { contains: input.search, mode: "insensitive" } }
									: {}),
							},
						},
					};
					const total = await tx.customerRecycleEntry.count({ where });
					const items = await tx.customerRecycleEntry.findMany({
						where,
						orderBy: [{ deletedAt: "desc" }, { companyId: "asc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						select: {
							companyId: true,
							deletedAt: true,
							deletedById: true,
							version: true,
							company: {
								select: {
									name: true,
									countryCode: true,
									source: true,
									leadSource: true,
									customerStarRating: true,
									ownerId: true,
								},
							},
						},
					});
					return { items, total, page: input.page, pageSize: input.pageSize };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
			),
		);
	}

	async transition(
		actorId: string,
		operation: "RECYCLE" | "RESTORE",
		raw: z.input<typeof customerRecycleTransitionInput>,
	) {
		const input = customerRecycleTransitionInput.parse(raw);
		return executeCustomerRecycle(() =>
			this.db.$transaction(
				async (tx) =>
					applyCustomerRecycleTransition(
						tx,
						{ ...input, actorId, operation },
						async (transaction) => {
							await requireCustomerRecycleTransitionAccess(
								transaction as Db,
								actorId,
								input.companyId,
								operation,
							);
						},
						operation === "RESTORE"
							? (transaction) =>
									assertCustomerRestoreCapacity(transaction, input.companyId)
							: undefined,
					),
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			),
		);
	}
}

export async function requireCustomerRecycleTransitionAccess(
	db: Db,
	userId: string,
	companyId: string,
	operation: "RECYCLE" | "RESTORE",
) {
	await requireCustomerRecycleQualification(db, userId);
	const access = new AccessService(db);
	const action = operation === "RECYCLE" ? "delete" : "update";
	await access.assert(userId, "company", action);
	const scope = await access.scope(userId, "company", action);
	const company = await db.company.findFirst({
		where: { id: companyId, AND: [scope] },
		select: { fumengLegacyId: true },
	});
	if (!company) throw new NotFoundException("客户不存在或没有操作权限");
	if (operation === "RECYCLE" && company.fumengLegacyId !== null)
		throw new ForbiddenException("孚盟历史客户为只读");
}

export async function executeCustomerRecycle<T>(
	operation: () => Promise<T>,
): Promise<T> {
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return await operation();
		} catch (error) {
			if (error instanceof CustomerDuplicateScopeError)
				throw new ConflictException(error.message);
			if (error instanceof CustomerRecycleQualificationDenied)
				throw new ForbiddenException(error.message);
			if (
				error instanceof CustomerCapacityExceededError ||
				error instanceof CustomerRecycleTransitionConflict
			)
				throw new ConflictException(error.message);
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2034"
			) {
				if (attempt < 2) continue;
				throw new ConflictException("客户回收状态正在变化，请刷新后重试");
			}
			throw error;
		}
	}
	throw new ConflictException("客户回收状态正在变化，请刷新后重试");
}
