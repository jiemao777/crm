import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import {
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateScopeError,
	readCustomerDuplicateScope,
	resolveNewCustomerPoolGroup,
} from "@crm/db/customer-duplicate-check";
import {
	COMPANY_FIELD_CATALOG,
	customerBuiltinValuePresent,
} from "@crm/db/customer-field-access";
import {
	CustomerContactIntakeBlockedError,
	customerIntakeBlacklistMatch,
	parseCustomerIntakeBlacklistPattern,
} from "@crm/db/customer-intake-blacklist";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { CustomerFieldAccessService } from "../access/customer-field-access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { visibleTransferFields } from "./customer-field-transfer";
import { CustomerFieldValueError } from "./customer-field-values";
import type {
	customerImportHistoryInput,
	customerImportInput,
	customerImportInspectInput,
	customerImportRemainingPreviewInput,
	customerImportStartInput,
} from "./customer-import.contracts";
import { customerImportRemainingApplyInput } from "./customer-import.contracts";
import {
	customerImportTargetContext,
	requireCustomerImportPoolUpdate,
} from "./customer-import-access";
import {
	assertImportFieldSnapshot,
	importCustomFieldValues,
} from "./customer-import-custom-fields";
import { parseCustomerImportFile } from "./customer-import-file";
import {
	customerImportCompanyContentSignature,
	groupCustomerImportRows,
} from "./customer-import-grouping";
import { customerImportHash } from "./customer-import-hash";
import { assertCustomerImportOrganizationSnapshot } from "./customer-import-organization-snapshot";
import {
	CustomerImportPoolGroupSelectionRequired,
	customerImportPoolGroupResolver,
} from "./customer-import-pool-group";
import { previewCustomerImport } from "./customer-import-preview";
import { customerImportRecordInput } from "./customer-import-record";
import { customerImportErrorCsv } from "./customer-import-report";
import {
	CustomerImportStageSelectionRequired,
	customerImportStageResolver,
} from "./customer-import-stage";
import {
	CustomerImportTagSelectionRequired,
	customerImportTagResolver,
} from "./customer-import-tags";
import {
	CustomerSourceSelectionRequired,
	resolveCustomerSourceValue,
} from "./customer-source-value";
import { customerTagReadScope } from "./customer-tags.logic";

@Injectable()
export class CustomerImportService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}
	private transactionClient?: Prisma.TransactionClient;

	private inTransaction<T>(
		operation: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		return this.transactionClient
			? operation(this.transactionClient)
			: this.db.$transaction(operation);
	}

	private async authorized<T>(userId: string, operation: () => Promise<T>) {
		await requireWorkspaceRole(this.db, userId);
		const context = await this.access.requestContext(
			userId,
			"customerImport.job",
			true,
		);
		return context ? withAccess(context, operation) : operation();
	}

	start(userId: string, input: z.infer<typeof customerImportStartInput>) {
		return this.authorized(userId, async () => {
			const inputHash = customerImportHash(input);
			const existing = await this.db.customerImportJob.findFirst({
				where: { createdById: userId, requestId: input.requestId },
				select: { id: true, inputHash: true },
			});
			if (existing) {
				if (existing.inputHash !== inputHash)
					throw new ConflictException("请求编号已用于不同的导入内容");
				return this.job(userId, existing.id);
			}
			const preview = await this.preview(userId, input);
			if (
				input.mapping.some((item) => item.field.startsWith("custom_")) ||
				input.expectedCustomFieldDefinitions !== undefined
			) {
				if (
					JSON.stringify(input.expectedCustomFieldDefinitions ?? []) !==
					JSON.stringify(preview.customFieldDefinitions)
				)
					throw new ConflictException("自定义字段配置已变化，请重新预览导入");
			}
			if (
				JSON.stringify(input.expectedOrganizationPoolSelection ?? null) !==
				JSON.stringify(preview.organizationPoolSelection)
			)
				throw new ConflictException("公海组归属配置已变化，请重新预览后提交");
			const currentValid = preview.rows
				.filter((row) => row.valid)
				.map((row) => row.recordNumber)
				.sort((a, b) => a - b);
			if (
				JSON.stringify(currentValid) !==
				JSON.stringify(
					[...input.expectedValidRecordNumbers].sort((a, b) => a - b),
				)
			)
				throw new ConflictException("可导入记录已变化，请重新预览后提交");
			if (!preview.total || !preview.valid)
				throw new BadRequestException("没有可导入的有效客户记录");
			const raw = new Map(
				(await parseCustomerImportFile(input)).rows.map((row) => [
					row.recordNumber,
					row.values,
				]),
			);
			let jobId: string;
			try {
				jobId = await this.db.$transaction(
					async (tx) => {
						await requireWorkspaceRole(tx as Db, userId);
						await customerImportTargetContext(
							tx as Db,
							new AccessService(tx as Db),
							userId,
							input.target,
						);
						const settings = await readCustomerDuplicateScope(tx);
						const selection = preview.organizationPoolSelection;
						if (settings.enabled) {
							const groupId = await resolveNewCustomerPoolGroup(tx, {
								ownerId: input.target === "PUBLIC" ? null : userId,
								poolGroupId: input.poolGroupId,
							});
							const group = groupId
								? await tx.customerPoolGroup.findUnique({
										where: { id: groupId },
										select: { version: true },
									})
								: null;
							if (
								!selection ||
								selection.groupId !== groupId ||
								selection.settingsVersion !== settings.version ||
								selection.groupVersion !== group?.version
							)
								throw new ConflictException(
									"公海组归属配置已变化，请重新预览后提交",
								);
						} else if (selection)
							throw new ConflictException("公海分组已关闭，请重新预览后提交");
						const job = await tx.customerImportJob.create({
							data: {
								createdById: userId,
								requestId: input.requestId,
								inputHash,
								headers: preview.headers,
							},
							select: { id: true },
						});
						for (let offset = 0; offset < preview.rows.length; offset += 500)
							await tx.customerImportRow.createMany({
								data: preview.rows.slice(offset, offset + 500).map((row) => ({
									jobId: job.id,
									recordNumber: row.recordNumber,
									data: row.data
										? JSON.parse(JSON.stringify(row.data))
										: Prisma.DbNull,
									rawValues: raw.get(row.recordNumber) ?? [],
									errors: row.errors,
									status: row.valid ? "PENDING" : "FAILED",
								})),
							});
						return job.id;
					},
					{
						isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
						timeout: 30000,
					},
				);
			} catch (error) {
				if (
					!(error instanceof Prisma.PrismaClientKnownRequestError) ||
					error.code !== "P2002"
				)
					throw error;
				const concurrent = await this.db.customerImportJob.findFirst({
					where: { createdById: userId, requestId: input.requestId },
					select: { id: true, inputHash: true },
				});
				if (!concurrent || concurrent.inputHash !== inputHash)
					throw new ConflictException("导入请求冲突，请重新加载");
				jobId = concurrent.id;
			}
			return this.job(userId, jobId);
		});
	}

	job(userId: string, jobId: string) {
		return this.authorized(userId, () =>
			this.db.$transaction(async (tx) => {
				await readCustomerDuplicateScope(tx);
				const job = await tx.customerImportJob.findFirst({
					where: { id: jobId, createdById: userId },
					select: {
						id: true,
						status: true,
						headers: true,
						createdAt: true,
						updatedAt: true,
						rows: {
							orderBy: { recordNumber: "asc" },
							select: {
								id: true,
								recordNumber: true,
								status: true,
								errors: true,
								data: true,
								companyId: true,
								importedCompany: { select: { id: true } },
							},
						},
					},
				});
				if (!job) throw new NotFoundException("导入任务不存在");
				let organizationSnapshotIssue: string | null = null;
				const checkedSelections = new Set<string>();
				for (const row of job.rows) {
					if (row.status !== "PENDING") continue;
					const input = customerImportRecordInput.safeParse(row.data);
					if (!input.success) {
						organizationSnapshotIssue = "导入数据快照格式无效，请重新预览导入";
						break;
					}
					const selectionKey = JSON.stringify([
						input.data.importTarget,
						input.data.poolGroupId,
						input.data.organizationPoolSelection,
					]);
					if (checkedSelections.has(selectionKey)) continue;
					try {
						await assertCustomerImportOrganizationSnapshot(
							tx,
							userId,
							input.data,
						);
						checkedSelections.add(selectionKey);
					} catch (error) {
						if (
							!(error instanceof ConflictException) &&
							!(error instanceof CustomerDuplicateScopeError)
						)
							throw error;
						organizationSnapshotIssue = error.message;
						break;
					}
				}
				return { ...job, organizationSnapshotIssue };
			}),
		);
	}

	cancel(userId: string, jobId: string) {
		return this.authorized(userId, async () => {
			const job = await this.db.customerImportJob.findFirst({
				where: { id: jobId, createdById: userId },
				select: { status: true },
			});
			if (!job) throw new NotFoundException("导入任务不存在");
			if (job.status === "CANCELED") return { canceled: true };
			const canceled = await this.db.customerImportJob.updateMany({
				where: {
					id: jobId,
					createdById: userId,
					status: { in: ["READY", "RUNNING"] },
				},
				data: { status: "CANCELED", leaseToken: null, leaseExpiresAt: null },
			});
			return { canceled: canceled.count === 1 };
		});
	}

	errors(userId: string, jobId: string) {
		return this.authorized(userId, async () => {
			const job = await this.db.customerImportJob.findFirst({
				where: { id: jobId, createdById: userId },
				select: { headers: true },
			});
			if (!job) throw new NotFoundException("导入任务不存在");
			const rows = await this.db.customerImportRow.findMany({
				where: { jobId, job: { createdById: userId }, status: "FAILED" },
				orderBy: { recordNumber: "asc" },
				select: { recordNumber: true, rawValues: true, errors: true },
			});
			return {
				filename: `customer-import-errors-${jobId}.csv`,
				csv: customerImportErrorCsv(job.headers, rows),
				total: rows.length,
			};
		});
	}

	history(userId: string, input: z.infer<typeof customerImportHistoryInput>) {
		return this.authorized(userId, async () => {
			const where = { createdById: userId };
			const [rows, total] = await Promise.all([
				this.db.customerImportJob.findMany({
					where,
					orderBy: [{ createdAt: "desc" }, { id: "desc" }],
					skip: (input.page - 1) * input.pageSize,
					take: input.pageSize,
					select: {
						id: true,
						status: true,
						createdAt: true,
						updatedAt: true,
						_count: { select: { rows: true } },
					},
				}),
				this.db.customerImportJob.count({ where }),
			]);
			return { rows, total };
		});
	}

	async inspect(
		userId: string,
		input: string | z.infer<typeof customerImportInspectInput>,
	) {
		await requireWorkspaceRole(this.db, userId);
		await this.access.requestContext(userId, "customerImport.inspect", true);
		const parsed = await parseCustomerImportFile(
			typeof input === "string" ? { csv: input } : input,
		);
		return {
			headers: parsed.headers,
			total: parsed.rows.length,
			customFields: await visibleTransferFields(this.db),
		};
	}

	async poolGroups(userId: string, target?: "PRIVATE" | "PUBLIC") {
		await requireWorkspaceRole(this.db, userId);
		const context = await customerImportTargetContext(
			this.db,
			this.access,
			userId,
			target,
		);
		const operation = () =>
			this.db.$transaction(async (tx) => {
				const settings = await readCustomerDuplicateScope(tx);
				if (!settings.enabled)
					return {
						enabled: false,
						settingsVersion: settings.version,
						groups: [],
						defaultGroupId: null,
					};
				const groups = await tx.customerPoolGroup.findMany({
					where: target === "PUBLIC" ? {} : { members: { some: { userId } } },
					select: { id: true, name: true, version: true },
					orderBy: [{ name: "asc" }, { id: "asc" }],
				});
				const configuration =
					await tx.customerPoolOrganizationSettings.findUnique({
						where: { id: WORKSPACE_ID },
						select: { defaultGroupId: true },
					});
				return {
					enabled: true,
					settingsVersion: settings.version,
					groups,
					defaultGroupId:
						target === "PUBLIC"
							? (configuration?.defaultGroupId ?? null)
							: groups.length === 1
								? (groups[0]?.id ?? null)
								: null,
				};
			});
		return context ? withAccess(context, operation) : operation();
	}

	async preview(userId: string, input: z.infer<typeof customerImportInput>) {
		await requireWorkspaceRole(this.db, userId);
		const context = await customerImportTargetContext(
			this.db,
			this.access,
			userId,
			input.target,
		);
		const parsed = previewCustomerImport(
			input,
			await parseCustomerImportFile(input),
			false,
			await visibleTransferFields(this.db),
		);
		const operation = () => this.previewRecords(userId, input, parsed);
		return context ? withAccess(context, operation) : operation();
	}

	remainingPreview(
		userId: string,
		input: z.infer<typeof customerImportRemainingPreviewInput>,
	): Promise<{
		jobId: string;
		target: "PRIVATE" | "PUBLIC";
		previewToken: string;
		total: number;
		valid: number;
		organizationPoolSelection: {
			groupId: string;
			settingsVersion: number;
			groupVersion: number;
		} | null;
		rows: Array<{
			rowId: string;
			recordNumber: number;
			valid: boolean;
			errors: string[];
			data: z.output<typeof customerImportRecordInput> | null;
		}>;
	}> {
		return this.authorized(userId, async () => {
			const job = await this.db.customerImportJob.findFirst({
				where: { id: input.jobId, createdById: userId },
				include: { rows: { orderBy: { recordNumber: "asc" } } },
			});
			if (!job) throw new NotFoundException("导入任务不存在");
			if (
				job.status === "RUNNING" &&
				job.leaseExpiresAt &&
				job.leaseExpiresAt > new Date()
			)
				throw new ConflictException(
					"导入任务正在运行，请等待本批处理完成后重新预览",
				);
			const pending = job.rows.filter((row) => row.status === "PENDING");
			const sourceRows = new Map(
				job.rows.map((row) => [row.recordNumber, row]),
			);
			const storedRoots = new Map(
				job.rows
					.filter((row) => row.status === "IMPORTED")
					.map((row) => [
						row.recordNumber,
						customerImportRecordInput.safeParse(row.data),
					]),
			);
			if (!pending.length)
				throw new BadRequestException("没有待导入的剩余记录");
			const parsed = pending.map((row) => ({
				row,
				input: customerImportRecordInput.safeParse(row.data),
			}));
			const targets = new Set(
				parsed.flatMap((row) =>
					row.input.success ? [row.input.data.importTarget] : [],
				),
			);
			if (targets.size !== 1)
				throw new BadRequestException("导入目标快照不一致，请重新检查任务");
			const target = [...targets][0];
			if (!target) throw new BadRequestException("导入目标快照缺失");
			const context = await customerImportTargetContext(
				this.db,
				this.access,
				userId,
				target,
			);
			const operation = async () => {
				const preview = await this.previewRecords(
					userId,
					{ target, poolGroupId: input.poolGroupId },
					{
						headers: job.headers,
						rows: parsed.map(({ row, input: record }) => ({
							recordNumber: row.recordNumber,
							valid: record.success,
							data: record.success ? record.data : null,
							errors: record.success ? [] : ["导入数据快照格式无效"],
						})),
					},
					false,
				);
				const parentStates: unknown[] = [];
				const previewRows = new Map(
					preview.rows.map((row) => [row.recordNumber, row]),
				);
				const checkedParents = new Map<string, string | null>();
				const rows = await this.inTransaction(async (tx) => {
					await requireWorkspaceRole(tx, userId);
					const settings = await readCustomerDuplicateScope(tx);
					const firstValid = preview.rows.find(
						(row) => row.valid && row.data,
					)?.data;
					if (firstValid)
						await assertCustomerImportOrganizationSnapshot(
							tx,
							userId,
							firstValid,
						);
					const scope =
						target === "PUBLIC"
							? {}
							: await new AccessService(tx as Db).scope(
									userId,
									"company",
									"read",
								);
					const result = [];
					for (const row of preview.rows) {
						const rootNumber = row.data?.groupRootRecordNumber;
						if (!row.valid || !row.data || rootNumber === undefined) {
							result.push(row);
							continue;
						}
						const root = sourceRows.get(rootNumber);
						const storedRoot = storedRoots.get(rootNumber);
						const rootData =
							root?.status === "PENDING"
								? previewRows.get(rootNumber)?.data
								: storedRoot?.success
									? storedRoot.data
									: null;
						let issue: string | null = null;
						if (
							!root ||
							!rootData ||
							rootNumber >= row.recordNumber ||
							rootData.groupRootRecordNumber !== undefined ||
							customerImportCompanyContentSignature(rootData) !==
								customerImportCompanyContentSignature(row.data)
						)
							issue = "同一客户的首条记录缺失或公司信息不一致";
						else if (root.status === "IMPORTED" && root.companyId) {
							if (!checkedParents.has(root.id)) {
								const parent = await tx.company.findFirst({
									where: {
										AND: [
											{
												id: root.companyId,
												importRowId: root.id,
												ownerId: target === "PUBLIC" ? null : userId,
												poolState: target,
												recycleEntry: { is: null },
												...(settings.enabled
													? {
															poolGroupId:
																preview.organizationPoolSelection?.groupId ??
																null,
														}
													: {}),
											},
											scope,
										],
									},
									select: {
										id: true,
										poolGroupId: true,
										poolVersion: true,
										followingVersion: true,
										updatedAt: true,
									},
								});
								if (!parent)
									issue = "已导入的客户归属或可操作范围已变化，请先检查原客户";
								else {
									try {
										await assertStoredCustomerPoolOwnership(tx, parent.id);
										parentStates.push(parent);
									} catch (error) {
										if (!(error instanceof CustomerDuplicateScopeError))
											throw error;
										issue = error.message;
									}
								}
								checkedParents.set(root.id, issue);
							}
							issue = checkedParents.get(root.id) ?? null;
						} else if (root.status !== "PENDING")
							issue = "同一客户的首条记录未导入成功";
						result.push(
							issue
								? { ...row, valid: false, data: null, errors: [issue] }
								: row,
						);
					}
					return result;
				});
				const previewToken = createHash("sha256")
					.update(
						JSON.stringify({
							jobId: job.id,
							status: job.status,
							updatedAt: job.updatedAt,
							source: job.rows.map((row) => [
								row.id,
								row.status,
								row.updatedAt,
								row.data,
								row.companyId,
								row.contactId,
							]),
							rows,
							selection: preview.organizationPoolSelection,
							parentStates,
						}),
					)
					.digest("hex");
				return {
					total: preview.total,
					organizationPoolSelection: preview.organizationPoolSelection,
					jobId: job.id,
					target,
					previewToken,
					rows: rows.map((row) => ({
						...row,
						rowId: sourceRows.get(row.recordNumber)?.id ?? "",
					})),
					valid: rows.filter((row) => row.valid).length,
				};
			};
			return context ? withAccess(context, operation) : operation();
		});
	}

	remainingApply(
		userId: string,
		raw: z.input<typeof customerImportRemainingApplyInput>,
	) {
		const input = customerImportRemainingApplyInput.parse(raw);
		const requestHash = createHash("sha256")
			.update(
				JSON.stringify({
					jobId: input.jobId,
					poolGroupId: input.poolGroupId ?? null,
					previewToken: input.previewToken,
					validRowIds: [...input.expectedValidRowIds].sort(),
				}),
			)
			.digest("hex");
		return this.authorized(userId, async () => {
			try {
				await this.db.$transaction(
					async (tx) => {
						await requireWorkspaceRole(tx, userId);
						await readCustomerDuplicateScope(tx);
						await tx.$queryRaw`SELECT id FROM "customerImportJob" WHERE id = ${input.jobId} AND "createdById" = ${userId} FOR UPDATE`;
						const job = await tx.customerImportJob.findFirst({
							where: { id: input.jobId, createdById: userId },
							include: { rows: { orderBy: { recordNumber: "asc" } } },
						});
						if (!job) throw new NotFoundException("导入任务不存在");
						const first = job.rows
							.map((row) => customerImportRecordInput.safeParse(row.data))
							.find((record) => record.success);
						if (!first?.success)
							throw new BadRequestException("导入目标快照缺失");
						await customerImportTargetContext(
							tx as Db,
							new AccessService(tx as Db),
							userId,
							first.data.importTarget,
						);
						const previous = await tx.accessAudit.findFirst({
							where: {
								actorId: userId,
								action: "customer.import.remaining_rebuild",
								targetId: input.jobId,
								after: { path: ["requestId"], equals: input.requestId },
							},
							select: { after: true },
						});
						if (previous) {
							if (
								!previous.after ||
								typeof previous.after !== "object" ||
								Array.isArray(previous.after) ||
								previous.after.requestHash !== requestHash
							)
								throw new ConflictException("恢复请求编号已用于不同内容");
							return;
						}
						const bound = new CustomerImportService(
							tx as Db,
							new AccessService(tx as Db),
						);
						bound.transactionClient = tx;
						const preview = await bound.remainingPreview(userId, {
							jobId: input.jobId,
							poolGroupId: input.poolGroupId,
						});
						if (preview.previewToken !== input.previewToken)
							throw new ConflictException(
								"任务、配置或客户归属已变化，请重新预览剩余记录",
							);
						const validRows = preview.rows.filter(
							(row) => row.valid && row.data,
						);
						if (
							JSON.stringify(validRows.map((row) => row.rowId).sort()) !==
							JSON.stringify([...input.expectedValidRowIds].sort())
						)
							throw new ConflictException("可恢复记录已变化，请重新预览");
						for (const row of preview.rows) {
							const changed = await tx.customerImportRow.updateMany({
								where: { id: row.rowId, jobId: job.id, status: "PENDING" },
								data:
									row.valid && row.data
										? { data: JSON.parse(JSON.stringify(row.data)), errors: [] }
										: { status: "FAILED", errors: row.errors },
							});
							if (changed.count !== 1)
								throw new ConflictException("剩余记录已变化，请重新预览");
						}
						await tx.customerImportJob.update({
							where: { id: job.id },
							data: { status: "READY", leaseToken: null, leaseExpiresAt: null },
						});
						await tx.accessAudit.create({
							data: {
								actorId: userId,
								action: "customer.import.remaining_rebuild",
								targetId: job.id,
								before: {
									status: job.status,
									updatedAt: job.updatedAt.toISOString(),
								},
								after: {
									requestId: input.requestId,
									requestHash,
									previewToken: input.previewToken,
									poolGroupId:
										preview.organizationPoolSelection?.groupId ?? null,
									validRowIds: validRows.map((row) => row.rowId),
									failedRowIds: preview.rows
										.filter((row) => !row.valid)
										.map((row) => row.rowId),
								},
							},
						});
					},
					{
						isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
						timeout: 30000,
					},
				);
			} catch (error) {
				if (
					isTransactionWriteConflict(error) ||
					error instanceof CustomerDuplicateScopeError
				)
					throw new ConflictException(
						"任务、配置或客户归属已变化，请重新预览剩余记录",
					);
				throw error;
			}
			return { jobId: input.jobId };
		});
	}

	private async previewRecords(
		userId: string,
		input: Pick<z.infer<typeof customerImportInput>, "poolGroupId" | "target">,
		preview: Pick<ReturnType<typeof previewCustomerImport>, "headers" | "rows">,
		regroup = true,
	) {
		const organizationPoolSelection = await this.inTransaction(async (tx) => {
			const settings = await readCustomerDuplicateScope(tx);
			const groupId = await resolveNewCustomerPoolGroup(tx, {
				ownerId: input.target === "PUBLIC" ? null : userId,
				poolGroupId: input.poolGroupId,
			});
			if (!settings.enabled || !groupId) return null;
			const group = await tx.customerPoolGroup.findUniqueOrThrow({
				where: { id: groupId },
				select: { version: true },
			});
			return {
				groupId,
				settingsVersion: settings.version,
				groupVersion: group.version,
			};
		}).catch((error: unknown) => {
			if (error instanceof CustomerDuplicateScopeError)
				throw new BadRequestException(error.message);
			throw error;
		});
		if (preview.rows.some((row) => row.valid && row.data?.contact))
			await this.access.assert(userId, "contact", "create");
		const addresses = new Set<string>();
		for (const row of preview.rows) {
			const address = row.valid && row.data?.contact?.email;
			if (address)
				addresses.add(parseCustomerIntakeBlacklistPattern(address).value);
		}
		const suffixes = new Set(
			[...addresses].map((address) => address.slice(address.lastIndexOf("@"))),
		);
		const blacklist = addresses.size
			? await this.db.customerIntakeBlacklist.findMany({
					where: {
						OR: [
							{ kind: "EMAIL", value: { in: [...addresses] } },
							{ kind: "EMAIL_SUFFIX", value: { in: [...suffixes] } },
						],
					},
					select: { kind: true, value: true },
				})
			: [];
		const sources = await this.db.customerSource.findMany({
			select: {
				normalizedName: true,
				name: true,
				enabled: true,
				targets: true,
				parent: { select: { enabled: true, targets: true } },
			},
		});
		const lookup = {
			customerSource: {
				async findUnique(query: { where: { normalizedName: string } }) {
					return (
						sources.find(
							(source) => source.normalizedName === query.where.normalizedName,
						) ?? null
					);
				},
				async count(query: {
					where: { targets: { has: "LEAD" | "CUSTOMER" | "DEAL" } };
				}) {
					const target = query.where.targets.has;
					return sources.filter(
						(source) =>
							source.targets.includes(target) &&
							(!source.parent || source.parent.targets.includes(target)),
					).length;
				},
			},
		};
		const resolveStage = customerImportStageResolver(
			preview.rows.some((row) => row.data?.customerStageName)
				? await this.db.customerStage.findMany({
						select: { id: true, name: true, version: true },
					})
				: [],
		);
		const hasTags = preview.rows.some((row) =>
			row.data?.tagNames?.split(/[;；]/).some((name) => name.trim()),
		);
		if (hasTags) {
			if (input.target === "PUBLIC")
				await requireCustomerImportPoolUpdate(this.db, this.access, userId);
			else {
				await this.access.assert(userId, "company", "read");
				await this.access.requestContext(userId, "companies.update", true);
			}
		}
		const hasPoolGroups = preview.rows.some(
			(row) => row.valid && row.data?.poolGroupName,
		);
		if (hasPoolGroups)
			await requireCustomerImportPoolUpdate(this.db, this.access, userId);
		const resolvePoolGroup = customerImportPoolGroupResolver(
			hasPoolGroups
				? await this.db.customerGroup.findMany({
						select: { id: true, name: true, parentId: true, version: true },
					})
				: [],
		);
		const resolveTags = customerImportTagResolver(
			hasTags
				? await this.db.customerTag.findMany({
						where: customerTagReadScope(userId),
						select: {
							id: true,
							name: true,
							version: true,
							scope: true,
							ownerId: true,
						},
					})
				: [],
		);
		const customFieldDefinitions = await visibleTransferFields(this.db);
		const builtin = await new CustomerFieldAccessService(
			this.db,
		).builtinRules();
		const catalog = new Map<string, string>(
			COMPANY_FIELD_CATALOG.map(([key, name]) => [key, name]),
		);
		const rows = [];
		for (const row of preview.rows) {
			if (!row.valid || !row.data) {
				rows.push(row);
				continue;
			}
			try {
				if (
					row.data.customFieldDefinitions !== undefined ||
					row.data.customFields !== undefined
				) {
					assertImportFieldSnapshot(
						customFieldDefinitions,
						row.data.customFieldDefinitions,
					);
					importCustomFieldValues(
						customFieldDefinitions,
						row.data.customFields ?? {},
					);
				}
				if (customerIntakeBlacklistMatch(row.data.contact?.email, blacklist))
					throw new CustomerContactIntakeBlockedError();
				const leadSource = await resolveCustomerSourceValue(
					lookup,
					row.data.leadSource,
					row.data.customerType === "LEAD" ? "LEAD" : "CUSTOMER",
				);
				const stage = resolveStage(row.data.customerStageName);
				const companyValues: Record<string, unknown> = {
					...row.data,
					leadSource,
					website: row.data.website || row.data.domain,
					customerStageId: stage?.id,
				};
				const contactValues: Record<string, unknown> | undefined =
					row.data.contact;
				for (const rule of builtin) {
					const contact = rule.fieldKey.startsWith("contact.");
					const values = contact ? contactValues : companyValues;
					if (
						!values ||
						(!contact && row.data.groupRootRecordNumber !== undefined)
					)
						continue;
					const hasValue = customerBuiltinValuePresent(
						values[contact ? rule.fieldKey.slice(8) : rule.fieldKey],
					);
					const label = catalog.get(rule.fieldKey) ?? rule.fieldKey;
					if (rule.required && !hasValue && rule.fieldKey !== "customerNumber")
						throw new BadRequestException(`请填写必填字段：${label}`);
					if (
						!rule.visible &&
						hasValue &&
						!(
							rule.fieldKey === "customerType" && values.customerType === "LEAD"
						)
					)
						throw new BadRequestException(
							`字段已隐藏，请移除导入映射：${label}`,
						);
				}
				const tagSelections = resolveTags(row.data.tagNames);
				const poolGroupSelection = resolvePoolGroup(row.data.poolGroupName);
				rows.push({
					...row,
					data: {
						...row.data,
						poolGroupId: organizationPoolSelection?.groupId ?? null,
						organizationPoolSelection,
						leadSource,
						customerStageName: stage?.name ?? null,
						customerStageId: stage?.id ?? null,
						customerStageVersion: stage?.version ?? null,
						tagNames: tagSelections.length
							? tagSelections.map((tag) => tag.name).join(";")
							: null,
						tagSelections,
						poolGroupName: poolGroupSelection?.name ?? null,
						poolGroupSelection,
					},
				});
			} catch (error) {
				if (
					!(error instanceof CustomerFieldValueError) &&
					!(error instanceof BadRequestException) &&
					!(error instanceof CustomerSourceSelectionRequired) &&
					!(error instanceof CustomerContactIntakeBlockedError) &&
					!(error instanceof CustomerImportStageSelectionRequired) &&
					!(error instanceof CustomerImportTagSelectionRequired) &&
					!(error instanceof CustomerImportPoolGroupSelectionRequired)
				)
					throw error;
				rows.push({
					recordNumber: row.recordNumber,
					valid: false as const,
					data: null,
					errors: [error.message],
				});
			}
		}
		const groupedRows = regroup ? groupCustomerImportRows(rows) : rows;
		if (
			input.target !== "PUBLIC" &&
			groupedRows.some((row) => row.data?.groupRootRecordNumber !== undefined)
		)
			await this.access.assert(userId, "company", "read");
		return {
			headers: preview.headers,
			customFieldDefinitions,
			organizationPoolSelection,
			rows: groupedRows,
			total: groupedRows.length,
			valid: groupedRows.filter((row) => row.valid).length,
		};
	}
}
