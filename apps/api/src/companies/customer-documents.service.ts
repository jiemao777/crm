import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	ConflictException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { requireCustomerDocumentAccess } from "./customer-document-access";
import {
	ordinaryCustomerDocument,
	requireNumberedArchiveAccess,
} from "./customer-document-order-archive";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
	inspectCustomerDocumentStorageMetadata,
} from "./customer-document-storage";
import { customerDocumentTypeFilter } from "./customer-document-type-filter";
import {
	customerDocumentBundleInput,
	customerDocumentDeleteInput,
	customerDocumentIdInput,
	customerDocumentListInput,
	customerDocumentMoveInput,
	customerDocumentSelectionInput,
} from "./customer-documents.contracts";

@Injectable()
export class CustomerDocumentsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async documentsForBundle(
		userId: string,
		raw: z.input<typeof customerDocumentBundleInput>,
		publicPool = false,
	) {
		const input = customerDocumentBundleInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const { company, where } = await requireCustomerDocumentAccess(
					tx as Db,
					userId,
					input.companyId,
					"download",
					publicPool,
				);
				const rows = await tx.customerDocument.findMany({
					where: {
						id: { in: input.documents.map((document) => document.id) },
						companyId: company.id,
						company: { is: where },
						status: "READY",
						deletedAt: null,
						AND: [ordinaryCustomerDocument],
					},
					select: {
						id: true,
						companyId: true,
						name: true,
						contentType: true,
						byteSize: true,
						sha256: true,
						storageKey: true,
						version: true,
					},
				});
				const byId = new Map(rows.map((row) => [row.id, row]));
				return input.documents.map((selected) => {
					const row = byId.get(selected.id);
					if (!row) throw new NotFoundException("文档不存在或没有下载权限");
					if (row.version !== selected.version)
						throw new ConflictException("文档已变更，请重新选择");
					return row;
				});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async selection(
		userId: string,
		raw: z.input<typeof customerDocumentSelectionInput>,
		publicPool = false,
	) {
		const input = customerDocumentSelectionInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const { company, where } = await requireCustomerDocumentAccess(
					tx as Db,
					userId,
					input.companyId,
					"update",
					publicPool,
				);
				const rows = await tx.customerDocument.findMany({
					where: {
						id: { in: input.documentIds },
						companyId: company.id,
						company: { is: where },
						status: "READY",
					},
					select: { id: true, name: true, version: true },
					orderBy: { id: "asc" },
				});
				if (rows.length !== input.documentIds.length)
					throw new ConflictException(
						"部分所选文档已不存在或不可读取，请重新选择",
					);
				return rows;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async move(
		userId: string,
		raw: z.input<typeof customerDocumentMoveInput>,
		publicPool = false,
	) {
		const input = customerDocumentMoveInput.parse(raw);
		return this.db
			.$transaction(
				async (tx) => {
					const { company, where } = await requireCustomerDocumentAccess(
						tx as Db,
						userId,
						input.companyId,
						"update",
						publicPool,
					);
					if (
						input.folderId !== null &&
						!(await tx.customerDocumentFolder.findFirst({
							where: {
								id: input.folderId,
								companyId: company.id,
								company: { is: where },
							},
							select: { id: true },
						}))
					)
						throw new NotFoundException("目标文件夹不存在或不属于当前客户");
					const rows = await tx.customerDocument.findMany({
						where: {
							companyId: company.id,
							company: { is: where },
							status: "READY",
							OR: input.documents.map(({ id, version }) => ({ id, version })),
							AND: [ordinaryCustomerDocument],
						},
						select: { id: true, version: true, folderId: true },
						orderBy: { id: "asc" },
					});
					if (rows.length !== input.documents.length)
						throw new ConflictException(
							"文档已变更或不属于当前客户，请刷新后重试",
						);
					const changed = rows.filter((row) => row.folderId !== input.folderId);
					for (const row of changed) {
						const result = await tx.customerDocument.updateMany({
							where: {
								id: row.id,
								companyId: company.id,
								status: "READY",
								version: row.version,
								folderId: row.folderId,
								AND: [ordinaryCustomerDocument],
							},
							data: { folderId: input.folderId, version: { increment: 1 } },
						});
						if (result.count !== 1)
							throw new ConflictException("文档已变更，请刷新后重试");
					}
					if (changed.length)
						await tx.accessAudit.create({
							data: {
								actorId: userId,
								action: "customer_document.move",
								targetId: company.id,
								before: { documents: changed },
								after: {
									folderId: input.folderId,
									publicPool,
									documentIds: changed.map((row) => row.id),
								},
							},
						});
					return {
						moved: changed.length,
						documents: rows.map((row) => ({
							id: row.id,
							folderId: input.folderId,
							version: row.version + (row.folderId === input.folderId ? 0 : 1),
						})),
					};
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			)
			.catch((error: unknown) => {
				if (
					error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2034"
				)
					throw new ConflictException("文档正在被其他操作修改，请刷新后重试");
				throw error;
			});
	}

	async countUnreferencedStorage(keys: string[]) {
		if (!keys.length) return 0;
		const references = await this.db.customerDocument.findMany({
			where: { storageKey: { in: keys } },
			select: { storageKey: true },
		});
		return keys.length - references.length;
	}

	async inspectReadyStorage(root: string, afterId?: string) {
		const rows = await this.db.customerDocument.findMany({
			where: { status: "READY", ...(afterId ? { id: { gt: afterId } } : {}) },
			select: {
				id: true,
				storageKey: true,
				byteSize: true,
				version: true,
				companyId: true,
			},
			orderBy: { id: "asc" },
			take: 100,
		});
		let missingCount = 0;
		let invalidCount = 0;
		let detachedCount = 0;
		for (const row of rows) {
			if (row.companyId === null) detachedCount++;
			const failure = await inspectCustomerDocumentStorageMetadata(
				root,
				row.storageKey,
				row.byteSize,
			);
			if (
				!failure ||
				!(await this.db.customerDocument.findFirst({
					where: {
						id: row.id,
						storageKey: row.storageKey,
						version: row.version,
						status: "READY",
					},
					select: { id: true },
				}))
			)
				continue;
			if (failure === "MISSING") missingCount++;
			else invalidCount++;
		}
		return {
			scanned: rows.length,
			missingCount,
			invalidCount,
			detachedCount,
			nextCursor: rows.length === 100 ? (rows.at(-1)?.id ?? null) : null,
		};
	}

	async recoverPendingDeletions(afterId?: string) {
		if (!customerDocumentStorageRoot())
			return {
				available: false,
				deleted: [] as string[],
				failed: [] as string[],
				nextCursor: null as string | null,
			};
		const rows = await this.db.customerDocument.findMany({
			where: {
				status: "DELETING",
				...(afterId ? { id: { gt: afterId } } : {}),
			},
			select: { id: true, storageKey: true, version: true },
			orderBy: { id: "asc" },
			take: 100,
		});
		const deleted: string[] = [];
		const failed: string[] = [];
		for (const row of rows) {
			try {
				await this.finishReservedDeletion(row);
				deleted.push(row.id);
			} catch {
				failed.push(row.id);
			}
		}
		return {
			available: true,
			deleted,
			failed,
			nextCursor: rows.length === 100 ? (rows.at(-1)?.id ?? null) : null,
		};
	}

	async finishReservedDeletion(target: {
		id: string;
		storageKey: string;
		version: number;
	}) {
		const where = {
			id: target.id,
			storageKey: target.storageKey,
			version: target.version,
			status: "DELETING" as const,
		};
		if (
			!(await this.db.customerDocument.findFirst({
				where,
				select: { id: true },
			}))
		)
			throw new ConflictException("文档删除状态已变更");
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		await deleteCustomerDocumentStorage(root, target.storageKey);
		const changed = await this.db.customerDocument.updateMany({
			where,
			data: { status: "DELETED", deletedAt: new Date() },
		});
		if (changed.count !== 1)
			throw new ConflictException("文件已清理，删除状态需要恢复处理");
		return { id: target.id, deleted: true as const };
	}

	async beginDeletion(
		userId: string,
		raw: z.input<typeof customerDocumentDeleteInput>,
		publicPool = false,
	) {
		const input = customerDocumentDeleteInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const { company, where } = await requireCustomerDocumentAccess(
					tx as Db,
					userId,
					input.companyId,
					"delete_document",
					publicPool,
				);
				const documentWhere: Prisma.CustomerDocumentWhereInput = {
					id: input.documentId,
					companyId: company.id,
					company: { is: where },
					status: "READY",
					version: input.version,
					AND: [ordinaryCustomerDocument],
					sampleRevisions: {
						none: {
							revision: {
								OR: [{ shippedAt: { not: null } }, { status: "APPROVED" }],
							},
						},
					},
				};
				const document = await tx.customerDocument.findFirst({
					where: documentWhere,
					select: { id: true, storageKey: true },
				});
				if (!document)
					throw new ConflictException("文档已变更或不可删除，请刷新后重试");
				const changed = await tx.customerDocument.updateMany({
					where: documentWhere,
					data: { status: "DELETING", version: { increment: 1 } },
				});
				if (changed.count !== 1)
					throw new ConflictException("文档已变更，请刷新后重试");
				return {
					id: document.id,
					storageKey: document.storageKey,
					version: input.version + 1,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async documentForOperation(
		userId: string,
		raw: z.input<typeof customerDocumentIdInput>,
		action: "download" | "delete_document",
		publicPool = false,
	) {
		const input = customerDocumentIdInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				const { company, where } = await requireCustomerDocumentAccess(
					tx as Db,
					userId,
					input.companyId,
					action,
					publicPool,
				);
				const document = await tx.customerDocument.findFirst({
					where: {
						id: input.documentId,
						companyId: company.id,
						company: { is: where },
						status: "READY",
					},
					select: {
						id: true,
						companyId: true,
						name: true,
						contentType: true,
						byteSize: true,
						sha256: true,
						storageKey: true,
						version: true,
					},
				});
				if (!document) throw new NotFoundException("文档不存在或没有操作权限");
				await requireNumberedArchiveAccess(tx, userId, document.id, company.id);
				return document;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async list(
		userId: string,
		raw: z.input<typeof customerDocumentListInput>,
		publicPool = false,
	) {
		const input = customerDocumentListInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				if (!(await customerTaskIsActive(tx, { companyId: input.companyId })))
					throw new NotFoundException("客户不存在或已进入回收箱");
				const role = await requireWorkspaceRole(tx, userId);
				const access = new AccessService(tx as Db);
				const permission = await access.effective(userId);
				const scopes: Prisma.CompanyWhereInput[] = [];
				if (
					!publicPool &&
					(!permission.enabled ||
						grantScopes(permission.grants, "company", "read").length)
				)
					scopes.push({
						AND: [
							{ poolState: "PRIVATE" },
							await access.scope(userId, "company", "read"),
						],
					});
				if (
					publicPool &&
					(permission.enabled
						? grantScopes(permission.grants, "customer_pool", "read").includes(
								"all",
							)
						: role === "owner" || role === "admin")
				)
					scopes.push({ poolState: "PUBLIC" });
				if (!scopes.length)
					throw new NotFoundException("客户不存在或没有文档读取权限");
				const companyWhere: Prisma.CompanyWhereInput = {
					id: input.companyId,
					OR: scopes,
				};
				const company = await tx.company.findFirst({
					where: companyWhere,
					select: { id: true },
				});
				if (!company)
					throw new NotFoundException("客户不存在或没有文档读取权限");
				const folder = input.folderId
					? await tx.customerDocumentFolder.findFirst({
							where: {
								id: input.folderId,
								companyId: company.id,
								company: { is: companyWhere },
							},
							select: { id: true, name: true, parentId: true },
						})
					: null;
				if (input.folderId && !folder)
					throw new NotFoundException("文件夹不存在或没有读取权限");
				const folderPath: Array<{
					id: string;
					name: string;
					parentId: string | null;
				}> = folder ? [folder] : [];
				const visited = new Set(folderPath.map((item) => item.id));
				let currentFolder = folder;
				while (currentFolder?.parentId) {
					if (visited.has(currentFolder.parentId) || folderPath.length >= 32)
						throw new ConflictException("文件夹层级无效");
					const parent = await tx.customerDocumentFolder.findFirst({
						where: {
							id: currentFolder.parentId,
							companyId: company.id,
							company: { is: companyWhere },
						},
						select: { id: true, name: true, parentId: true },
					});
					if (!parent)
						throw new NotFoundException("上级文件夹不存在或没有读取权限");
					visited.add(parent.id);
					folderPath.unshift(parent);
					currentFolder = parent;
				}
				const where: Prisma.CustomerDocumentWhereInput = {
					companyId: company.id,
					company: { is: companyWhere },
					status: "READY",
					...(input.source ? { source: input.source } : {}),
					AND: [
						ordinaryCustomerDocument,
						...(input.fileType
							? [customerDocumentTypeFilter(input.fileType)]
							: []),
					],
					...(input.createdFrom || input.createdBefore
						? {
								createdAt: {
									...(input.createdFrom
										? { gte: new Date(input.createdFrom) }
										: {}),
									...(input.createdBefore
										? { lt: new Date(input.createdBefore) }
										: {}),
								},
							}
						: {}),
					...(input.folderId !== undefined ? { folderId: input.folderId } : {}),
					...(input.q
						? { name: { contains: input.q, mode: "insensitive" } }
						: {}),
				};
				const folderWhere: Prisma.CustomerDocumentFolderWhereInput = {
					companyId: company.id,
					company: { is: companyWhere },
					parentId: input.folderId ?? null,
				};
				const folderPageSize = 100;
				const [rows, total, folders, folderTotal] = await Promise.all([
					tx.customerDocument.findMany({
						where,
						select: {
							id: true,
							name: true,
							folder: { select: { id: true, name: true } },
							contentType: true,
							source: true,
							byteSize: true,
							version: true,
							createdAt: true,
							updatedAt: true,
						},
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
					}),
					tx.customerDocument.count({ where }),
					tx.customerDocumentFolder.findMany({
						where: folderWhere,
						select: { id: true, name: true, parentId: true },
						orderBy: [{ name: "asc" }, { id: "asc" }],
						skip: (input.folderPage - 1) * folderPageSize,
						take: folderPageSize,
					}),
					tx.customerDocumentFolder.count({ where: folderWhere }),
				]);
				return {
					storageAvailable: customerDocumentStorageRoot() !== null,
					folder,
					folderPath,
					folders,
					folderTotal,
					folderPage: input.folderPage,
					folderPageSize,
					rows: rows.map((row) => ({
						...row,
						byteSize: row.byteSize.toString(),
						createdAt: row.createdAt.toISOString(),
						updatedAt: row.updatedAt.toISOString(),
					})),
					total,
					page: input.page,
					pageSize: input.pageSize,
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
