import { randomUUID } from "node:crypto";
import type { Readable } from "node:stream";
import { type Db, Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
	type OnModuleDestroy,
	type OnModuleInit,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import { MailIngestionService } from "../mail/mail-ingestion.service";
import {
	MAX_IMPORT_BYTES,
	MAX_USER_STORAGE_BYTES,
	type MailImportFormat,
	type MailImportListPageInput,
	type MailImportOptions,
	mailImportListPageInput,
	mailImportOptions,
} from "./mail-import.contracts";
import {
	importHistoryCursor,
	parseImportHistoryCursor,
} from "./mail-import-history";
import { importCandidates } from "./mail-import-parser";
import {
	deleteImportStorage,
	receiveImportUpload,
	verifiedImportPath,
} from "./mail-import-storage";

type Job = Prisma.MailImportJobGetPayload<object>;
const LEASE_MS = 10 * 60_000;
const jobSelect = {
	id: true,
	userId: true,
	mailboxAccountId: true,
	filename: true,
	size: true,
	format: true,
	options: true,
	status: true,
	lastError: true,
	cancelRequested: true,
	storageDeletedAt: true,
	version: true,
	createdAt: true,
	updatedAt: true,
} as const;
class ImportStopped extends Error {}
function errorText(error: unknown) {
	return (error instanceof Error ? error.message : "Import failed.").slice(
		0,
		1000,
	);
}
function countEntries(rows: { status: string; _count: { _all: number } }[]) {
	const counts = Object.fromEntries(
		rows.map((row) => [row.status, row._count._all]),
	);
	return {
		total: rows.reduce((total, row) => total + row._count._all, 0),
		imported: counts.IMPORTED ?? 0,
		duplicates: counts.DUPLICATE ?? 0,
		failed: counts.FAILED ?? 0,
		pending: counts.PENDING ?? 0,
	};
}

@Injectable()
export class MailImportService implements OnModuleInit, OnModuleDestroy {
	private readonly logger = new Logger(MailImportService.name);
	private timer?: ReturnType<typeof setInterval>;
	private working = false;
	private stopping = false;
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly access: AccessService,
		private readonly ingestion: MailIngestionService,
	) {}
	onModuleInit() {
		this.timer = setInterval(() => {
			void this.runNext().catch((error: unknown) =>
				this.logger.error(
					{ message: "Mail import worker failed" },
					error instanceof Error ? error.stack : String(error),
				),
			);
		}, 5000);
		this.timer.unref();
	}
	onModuleDestroy() {
		this.stopping = true;
		if (this.timer) clearInterval(this.timer);
	}

	private async fresh<T>(userId: string, operation: () => Promise<T>) {
		await this.access.assert(userId, "mail", "update");
		await this.access.assert(userId, "mail", "read");
		const context = await this.access.requestContext(
			userId,
			"mailImport.upload",
			true,
		);
		return context ? withAccess(context, operation) : operation();
	}
	private async validateTarget(userId: string, options: MailImportOptions) {
		const account = options.mailboxAccountId
			? await this.db.mailboxAccount.findFirst({
					where: { id: options.mailboxAccountId, userId, enabled: true },
					select: { id: true, email: true },
				})
			: null;
		if (options.mailboxAccountId && !account)
			throw new ForbiddenException("Choose your own enabled mailbox account.");
		if (options.folderId) {
			const folder = await this.db.mailFolder.findFirst({
				where: { id: options.folderId, userId },
				select: { mailboxAccountId: true },
			});
			if (
				!folder ||
				(folder.mailboxAccountId &&
					folder.mailboxAccountId !== options.mailboxAccountId)
			)
				throw new ForbiddenException(
					"Choose your own folder within this mailbox account.",
				);
		}
		const user = await this.db.user.findUnique({
			where: { id: userId },
			select: { email: true },
		});
		if (!user) throw new ForbiddenException();
		return account?.email ?? user.email;
	}
	async upload(
		userId: string,
		request: Readable,
		headers: Record<string, string | string[] | undefined>,
		options: MailImportOptions,
	) {
		const storageKey = randomUUID();
		const job = await this.fresh(userId, async () => {
			await this.validateTarget(userId, options);
			return this.db.$transaction(async (tx) => {
				await tx.$queryRaw(
					Prisma.sql`SELECT "id" FROM "user" WHERE "id" = ${userId} FOR UPDATE`,
				);
				const usage = await tx.mailImportJob.aggregate({
					where: { userId, storageDeletedAt: null },
					_sum: { size: true },
				});
				if (
					Number(usage._sum.size ?? 0) + MAX_IMPORT_BYTES >
					MAX_USER_STORAGE_BYTES
				)
					throw new BadRequestException(
						"Your stored imports have reached the 4 GB quota. Cancel or clean up an earlier import.",
					);
				return tx.mailImportJob.create({
					data: {
						userId,
						mailboxAccountId: options.mailboxAccountId,
						storageKey,
						size: BigInt(MAX_IMPORT_BYTES),
						filename: "upload",
						format: "PENDING",
						options,
						status: "UPLOADING",
						failures: [],
						leaseUntil: new Date(Date.now() + LEASE_MS),
					},
				});
			});
		});
		const uploadHeartbeat = setInterval(() => {
			void this.db.mailImportJob
				.findFirst({
					where: { id: job.id, userId, status: "UPLOADING" },
					select: { cancelRequested: true },
				})
				.then(async (current) => {
					if (!current || current.cancelRequested || this.stopping) {
						request.destroy(new ImportStopped("The upload was cancelled."));
						return;
					}
					await this.db.mailImportJob.updateMany({
						where: {
							id: job.id,
							userId,
							status: "UPLOADING",
							cancelRequested: false,
						},
						data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
					});
				})
				.catch((error: unknown) => {
					request.destroy(
						error instanceof Error
							? error
							: new Error("Unable to renew the upload lease."),
					);
				});
		}, 5000);
		uploadHeartbeat.unref();
		let committed = false;
		try {
			const file = await receiveImportUpload(request, headers, storageKey);
			clearInterval(uploadHeartbeat);
			await this.fresh(userId, async () => {
				await this.validateTarget(userId, options);
				const result = await this.db.mailImportJob.updateMany({
					where: {
						id: job.id,
						userId,
						status: "UPLOADING",
						cancelRequested: false,
					},
					data: {
						filename: file.filename,
						size: BigInt(file.size),
						format: file.format,
						status: "PENDING",
						leaseUntil: null,
						version: { increment: 1 },
					},
				});
				if (!result.count)
					throw new ConflictException(
						"The import was cancelled during upload.",
					);
			});
			committed = true;
			return this.get(userId, job.id);
		} catch (error) {
			if (committed) throw error;
			let storageDeletedAt: Date | null = null;
			let lastError = errorText(error);
			try {
				await deleteImportStorage(storageKey);
				storageDeletedAt = new Date();
			} catch (cleanupError) {
				lastError =
					`${lastError} Cleanup failed: ${errorText(cleanupError)}`.slice(
						0,
						1000,
					);
			}
			const current = await this.db.mailImportJob.findFirst({
				where: { id: job.id, userId },
				select: { cancelRequested: true },
			});
			await this.db.mailImportJob.updateMany({
				where: { id: job.id, userId },
				data: {
					status: current?.cancelRequested ? "CANCELLED" : "FAILED",
					lastError,
					storageDeletedAt,
					leaseUntil: null,
					version: { increment: 1 },
				},
			});
			throw error;
		} finally {
			clearInterval(uploadHeartbeat);
		}
	}
	private async counts(jobId: string) {
		const rows = await this.db.mailImportEntry.groupBy({
			by: ["status"],
			where: { jobId },
			_count: { _all: true },
		});
		return countEntries(rows);
	}
	async list(userId: string) {
		return (await this.listPage(userId, { limit: 100 })).items;
	}
	async listPage(userId: string, input: MailImportListPageInput) {
		await this.access.assert(userId, "mail", "read");
		const { cursor, limit } = mailImportListPageInput.parse(input);
		const boundary = cursor ? parseImportHistoryCursor(cursor) : undefined;
		if (
			cursor &&
			(!boundary ||
				!(await this.db.mailImportJob.findFirst({
					where: { userId, id: boundary.id, createdAt: boundary.createdAt },
					select: { id: true },
				})))
		)
			throw new BadRequestException(
				"Import history cursor is unavailable. Refresh history.",
			);
		const jobs = await this.db.mailImportJob.findMany({
			where: {
				userId,
				...(boundary
					? {
							OR: [
								{ createdAt: { lt: boundary.createdAt } },
								{ createdAt: boundary.createdAt, id: { lt: boundary.id } },
							],
						}
					: {}),
			},
			select: jobSelect,
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			take: limit + 1,
		});
		const page = jobs.slice(0, limit);
		const ledger = await this.db.mailImportEntry.groupBy({
			by: ["jobId", "status"],
			where: { jobId: { in: page.map((job) => job.id) } },
			_count: { _all: true },
		});
		const items = page.map((job) => ({
			...job,
			size: job.size.toString(),
			options: mailImportOptions.parse(job.options),
			...countEntries(ledger.filter((row) => row.jobId === job.id)),
		}));
		const last = page.at(-1);
		return {
			items,
			nextCursor:
				jobs.length > limit && last ? importHistoryCursor(last) : null,
		};
	}
	async get(userId: string, id: string) {
		await this.access.assert(userId, "mail", "read");
		const job = await this.db.mailImportJob.findFirst({
			where: { id, userId },
			select: jobSelect,
		});
		if (!job) throw new NotFoundException("Import not found.");
		return {
			...job,
			size: job.size.toString(),
			options: mailImportOptions.parse(job.options),
			...(await this.counts(id)),
		};
	}
	async entries(
		userId: string,
		input: { id: string; cursor?: number; limit: number },
	) {
		await this.get(userId, input.id);
		const entries = await this.db.mailImportEntry.findMany({
			where: {
				jobId: input.id,
				...(input.cursor !== undefined
					? { ordinal: { gt: input.cursor } }
					: {}),
			},
			select: {
				id: true,
				entryKey: true,
				status: true,
				rfcMessageId: true,
				messageId: true,
				error: true,
				size: true,
				ordinal: true,
				updatedAt: true,
			},
			orderBy: { ordinal: "asc" },
			take: input.limit + 1,
		});
		const items = entries
			.slice(0, input.limit)
			.map((entry) => ({ ...entry, size: entry.size?.toString() ?? null }));
		return {
			items,
			nextCursor:
				entries.length > input.limit ? items.at(-1)?.ordinal : undefined,
		};
	}
	async cancel(userId: string, id: string, version: number) {
		return this.fresh(userId, async () => {
			const job = await this.db.$transaction(async (tx) => {
				await tx.$queryRaw(
					Prisma.sql`SELECT "id" FROM "mailImportJob" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`,
				);
				const current = await tx.mailImportJob.findFirst({
					where: { id, userId, version },
				});
				if (!current)
					throw new ConflictException(
						"The import changed. Refresh and try again.",
					);
				await tx.mailImportJob.updateMany({
					where: { id, userId, version },
					data: {
						cancelRequested: true,
						...(current.status === "PENDING" ? { status: "CANCELLED" } : {}),
						version: { increment: 1 },
					},
				});
				return current;
			});
			if (!["RUNNING", "UPLOADING"].includes(job.status))
				await this.cleanup(job);
			return this.get(userId, id);
		});
	}
	async retry(userId: string, id: string, version: number) {
		return this.fresh(userId, async () => {
			const job = await this.db.mailImportJob.findFirst({
				where: { id, userId },
			});
			if (!job || job.storageDeletedAt)
				throw new NotFoundException(
					"The original import file is no longer available.",
				);
			await this.validateTarget(userId, mailImportOptions.parse(job.options));
			await this.db.$transaction(async (tx) => {
				const changed = await tx.mailImportJob.updateMany({
					where: {
						id,
						userId,
						version,
						status: { in: ["FAILED", "BLOCKED", "COMPLETED"] },
						cancelRequested: false,
					},
					data: {
						status: "PENDING",
						lastError: null,
						leaseId: null,
						leaseUntil: null,
						version: { increment: 1 },
					},
				});
				if (!changed.count)
					throw new ConflictException(
						"The import cannot be retried in its current state.",
					);
				await tx.mailImportEntry.updateMany({
					where: { jobId: id, status: "FAILED" },
					data: { status: "PENDING", error: null },
				});
			});
			return this.get(userId, id);
		});
	}
	private async cleanup(job: Pick<Job, "id" | "storageKey">) {
		try {
			await deleteImportStorage(job.storageKey);
		} catch (error) {
			await this.db.mailImportJob.updateMany({
				where: { id: job.id },
				data: {
					lastError: `Storage cleanup failed: ${errorText(error)}`.slice(
						0,
						1000,
					),
					version: { increment: 1 },
				},
			});
			throw error;
		}
		await this.db.mailImportJob.updateMany({
			where: { id: job.id },
			data: { storageDeletedAt: new Date(), version: { increment: 1 } },
		});
	}
	private async claim(id?: string) {
		const now = new Date();
		const eligible: Prisma.MailImportJobWhereInput = {
			...(id ? { id } : {}),
			OR: [
				{ status: "PENDING" },
				{ status: "RUNNING", leaseUntil: { lt: now } },
			],
		};
		return this.db.$transaction(async (tx) => {
			const candidate = await tx.mailImportJob.findFirst({
				where: eligible,
				orderBy: { createdAt: "asc" },
			});
			if (!candidate) return null;
			await tx.$queryRaw(
				Prisma.sql`SELECT "id" FROM "user" WHERE "id" = ${candidate.userId} FOR UPDATE`,
			);
			if (
				await tx.mailImportJob.count({
					where: {
						userId: candidate.userId,
						id: { not: candidate.id },
						status: "RUNNING",
						leaseUntil: { gt: now },
					},
				})
			)
				return null;
			const leaseId = randomUUID();
			const changed = await tx.mailImportJob.updateMany({
				where: { AND: [eligible, { id: candidate.id }] },
				data: {
					status: "RUNNING",
					leaseId,
					leaseUntil: new Date(Date.now() + LEASE_MS),
					version: { increment: 1 },
				},
			});
			return changed.count
				? tx.mailImportJob.findUnique({ where: { id: candidate.id } })
				: null;
		});
	}
	async runNext(id?: string) {
		if (this.working || this.stopping) return false;
		this.working = true;
		try {
			await this.recoverUploads();
			const job = await this.claim(id);
			if (!job) return false;
			await this.execute(job);
			return true;
		} finally {
			this.working = false;
		}
	}
	private async recoverUploads() {
		const abandoned = await this.db.mailImportJob.findMany({
			where: { status: "UPLOADING", leaseUntil: { lt: new Date() } },
			take: 10,
		});
		for (const job of abandoned) {
			const changed = await this.db.mailImportJob.updateMany({
				where: {
					id: job.id,
					status: "UPLOADING",
					leaseUntil: { lt: new Date() },
				},
				data: {
					status: job.cancelRequested ? "CANCELLED" : "FAILED",
					lastError: "Upload interrupted before completion.",
					leaseUntil: null,
					version: { increment: 1 },
				},
			});
			if (changed.count) await this.cleanup(job);
		}
	}
	private async checkpoint(job: Job) {
		const current = await this.db.mailImportJob.findFirst({
			where: { id: job.id, status: "RUNNING", leaseId: job.leaseId },
			select: { cancelRequested: true },
		});
		if (!current || current.cancelRequested || this.stopping)
			throw new ImportStopped("Import stopped.");
	}
	private async execute(job: Job) {
		let leaseLost = false;
		const heartbeat = setInterval(() => {
			void this.db.mailImportJob
				.updateMany({
					where: { id: job.id, status: "RUNNING", leaseId: job.leaseId },
					data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
				})
				.then((result) => {
					if (!result.count) leaseLost = true;
				})
				.catch(() => {
					leaseLost = true;
				});
		}, 30_000);
		heartbeat.unref();
		try {
			await this.checkpoint(job);
			const options = mailImportOptions.parse(job.options);
			const mailboxAddress = await this.fresh(job.userId, () =>
				this.validateTarget(job.userId, options),
			);
			const path = await verifiedImportPath(job.storageKey);
			for await (const candidate of importCandidates(
				path,
				job.format as MailImportFormat,
				job.userId,
				mailboxAddress,
			)) {
				if (leaseLost) throw new ImportStopped("The import lease was lost.");
				await this.checkpoint(job);
				await this.db.mailImportEntry.createMany({
					data: [
						{
							jobId: job.id,
							entryKey: candidate.key,
							ordinal: candidate.ordinal,
							size: BigInt(Math.max(0, candidate.size)),
						},
					],
					skipDuplicates: true,
				});
				const entry = await this.db.mailImportEntry.findFirstOrThrow({
					where: { jobId: job.id, entryKey: candidate.key },
				});
				if (entry.status !== "PENDING") continue;
				try {
					const parsed = await candidate.load();
					await this.checkpoint(job);
					await this.fresh(job.userId, async () => {
						const currentAddress = await this.validateTarget(
							job.userId,
							options,
						);
						parsed.message.direction =
							parsed.message.from.email.toLowerCase() ===
							currentAddress.toLowerCase()
								? "OUTBOUND"
								: "INBOUND";
						parsed.message.originalRfcMessageId = parsed.originalRfcMessageId;
						const originalIds = parsed.originalRfcMessageId
							? [
									...new Set([
										parsed.originalRfcMessageId,
										parsed.originalRfcMessageId.replace(/^<|>$/g, ""),
									]),
								]
							: [];
						const existing = await this.db.emailMessage.findFirst({
							where: {
								AND: [
									ownMailMessages(job.userId),
									{
										OR: [
											{ rfcMessageId: parsed.message.rfcMessageId },
											...(originalIds.length
												? [
														{ originalRfcMessageId: { in: originalIds } },
														{ rfcMessageId: { in: originalIds } },
													]
												: []),
										],
									},
								],
							},
							select: {
								id: true,
								syncs: {
									where: { userId: job.userId },
									select: { providerMessageId: true, source: true },
								},
							},
						});
						const resumed = existing?.syncs.some(
							(copy) =>
								copy.source ===
									`import${job.mailboxAccountId ? `:${job.mailboxAccountId}` : ""}` &&
								copy.providerMessageId === entry.id,
						);
						if (existing) {
							if (resumed)
								await this.applyFolder(job.userId, existing.id, options);
							await this.db.mailImportEntry.update({
								where: { id: entry.id },
								data: {
									status: resumed ? "IMPORTED" : "DUPLICATE",
									rfcMessageId:
										parsed.originalRfcMessageId ?? parsed.message.rfcMessageId,
									messageId: existing.id,
									error: null,
								},
							});
							return;
						}
						parsed.message.providerMessageId = entry.id;
						const session = await this.ingestion.forMailbox({
							source: "import",
							userId: job.userId,
							mailboxAccountId: job.mailboxAccountId,
							mailboxAddress: currentAddress,
							autoCreate: false,
							skipAutomation: options.skipAutomation,
							skipRules: options.skipRules,
							createActivity: false,
						});
						const imported = await session.ingest(parsed.message);
						await this.applyFolder(job.userId, imported.messageId, options);
						await this.db.mailImportEntry.update({
							where: { id: entry.id },
							data: {
								status: "IMPORTED",
								rfcMessageId:
									parsed.originalRfcMessageId ?? parsed.message.rfcMessageId,
								messageId: imported.messageId,
								error: null,
							},
						});
					});
				} catch (error) {
					if (error instanceof ImportStopped) throw error;
					await this.db.mailImportEntry.updateMany({
						where: { id: entry.id, status: "PENDING" },
						data: { status: "FAILED", error: errorText(error) },
					});
					if (error instanceof ForbiddenException) throw error;
				}
				await this.persistCounts(job.id);
			}
			await this.finish(job, "COMPLETED");
		} catch (error) {
			if (error instanceof ImportStopped) {
				const current = await this.db.mailImportJob.findFirst({
					where: { id: job.id, status: "RUNNING", leaseId: job.leaseId },
					select: { cancelRequested: true },
				});
				if (current?.cancelRequested) {
					await this.finish(job, "CANCELLED");
				} else if (current && this.stopping) await this.finish(job, "PENDING");
			} else
				await this.finish(
					job,
					error instanceof ForbiddenException ? "BLOCKED" : "FAILED",
					errorText(error),
				);
		} finally {
			clearInterval(heartbeat);
		}
	}
	private async applyFolder(
		userId: string,
		messageId: string,
		options: MailImportOptions,
	) {
		if (!options.folderId) return;
		await this.db.mailPersonalState.createMany({
			data: [
				{
					userId,
					messageId,
					folderId: options.folderId,
					isRead: true,
					starred: false,
				},
			],
			skipDuplicates: true,
		});
		await this.db.mailPersonalState.updateMany({
			where: { userId, messageId },
			data: { folderId: options.folderId },
		});
	}
	private async persistCounts(id: string) {
		const { pending: _pending, ...counts } = await this.counts(id);
		const failures = await this.db.mailImportEntry.findMany({
			where: { jobId: id, status: "FAILED" },
			select: { entryKey: true, error: true },
			orderBy: { ordinal: "asc" },
			take: 100,
		});
		await this.db.mailImportJob.updateMany({
			where: { id },
			data: { ...counts, failures },
		});
	}
	private async finish(
		job: Job,
		status: string,
		lastError: string | null = null,
	) {
		await this.persistCounts(job.id);
		const cancelled = await this.db.$transaction(async (tx) => {
			await tx.$queryRaw(
				Prisma.sql`SELECT "id" FROM "mailImportJob" WHERE "id" = ${job.id} FOR UPDATE`,
			);
			const current = await tx.mailImportJob.findFirst({
				where: { id: job.id, status: "RUNNING", leaseId: job.leaseId },
				select: { cancelRequested: true },
			});
			if (!current) return false;
			await tx.mailImportJob.updateMany({
				where: { id: job.id, status: "RUNNING", leaseId: job.leaseId },
				data: {
					status: current.cancelRequested ? "CANCELLED" : status,
					lastError,
					leaseId: null,
					leaseUntil: null,
					version: { increment: 1 },
				},
			});
			return current.cancelRequested;
		});
		if (cancelled) await this.cleanup(job);
	}
}
