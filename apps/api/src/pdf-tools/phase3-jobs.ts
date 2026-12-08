import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import {
	PDF_CONVERT_ARTIFACT_TTL_MS,
	PDF_CONVERT_CONCURRENCY,
	PDF_CONVERT_JOBS_PER_OWNER,
	PDF_CONVERT_MAX_ARTIFACT_BYTES,
	PDF_PHASE3_ERROR_CODES,
	type PdfConvertJobState,
	type PdfConvertJobStats,
	type PdfConvertJobStatus,
	type PdfConvertKind,
	type PdfPhase3ErrorCode,
} from "@crm/db/pdf-tools-phase3-contracts";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	HttpException,
	Inject,
	Injectable,
	Logger,
	type OnModuleDestroy,
	Optional,
} from "@nestjs/common";
import {
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
	writeCustomerDocument,
} from "../companies/customer-document-storage";
import { pdfStorageRoot } from "./pdf-tool-storage";
import type { PdfPhase3Artifact } from "./phase3-engine.port";

const failureStatus: Record<PdfPhase3ErrorCode, number> = {
	CONVERT_UNAVAILABLE: 503,
	CONVERT_BUSY: 409,
	CONVERT_FAILED: 422,
	CONVERT_TIMEOUT: 504,
	CONVERT_JOB_NOT_FOUND: 404,
	CONVERT_CANCELLED: 409,
	OFFICE_UNSUPPORTED_TYPE: 400,
	OFFICE_TOO_LARGE: 413,
	PDF_WRONG_PASSWORD: 400,
	PASSWORD_REQUIRED: 400,
	PAGE_RANGE_INVALID: 400,
	ARTIFACT_NOT_FOUND: 404,
	ARTIFACT_EXPIRED: 410,
	FILE_NOT_FOUND: 404,
	FILE_CHANGED: 409,
	NOT_A_PDF: 400,
	PDF_ENCRYPTED: 400,
	PDF_DAMAGED: 400,
	PDF_TOO_LARGE: 413,
	TOO_MANY_PAGES: 400,
	PDF_TOOL_DISABLED: 503,
	SOURCE_FORBIDDEN: 403,
};

const failureMessage: Record<PdfPhase3ErrorCode, string> = {
	CONVERT_UNAVAILABLE: "当前服务器未安装对应的转换组件",
	CONVERT_BUSY: "转换任务较多，请等待现有任务完成",
	CONVERT_FAILED: "转换失败，请稍后重试",
	CONVERT_TIMEOUT: "转换超时，请稍后重试",
	CONVERT_JOB_NOT_FOUND: "转换任务不存在或已过期",
	CONVERT_CANCELLED: "转换任务已取消",
	OFFICE_UNSUPPORTED_TYPE: "仅支持 Word、Excel 和 PowerPoint 文件",
	OFFICE_TOO_LARGE: "Office 文件不能超过 30 MiB",
	PDF_WRONG_PASSWORD: "PDF 密码不正确",
	PASSWORD_REQUIRED: "该 PDF 需要密码",
	PAGE_RANGE_INVALID: "页码范围无效",
	ARTIFACT_NOT_FOUND: "转换产物不存在",
	ARTIFACT_EXPIRED: "转换产物已超过 30 分钟保留期",
	FILE_NOT_FOUND: "文件不存在",
	FILE_CHANGED: "文件已变化，请刷新后重试",
	NOT_A_PDF: "文件不是有效的 PDF",
	PDF_ENCRYPTED: "PDF 已加密，请先解密",
	PDF_DAMAGED: "PDF 已损坏或无法读取",
	PDF_TOO_LARGE: "文件超过大小上限",
	TOO_MANY_PAGES: "PDF 页数超过上限",
	PDF_TOOL_DISABLED: "PDF 工具箱尚未配置存储目录",
	SOURCE_FORBIDDEN: "无权访问该文件",
};

export function pdfPhase3FailureMessage(code: PdfPhase3ErrorCode) {
	return failureMessage[code];
}

export class PdfConvertFailure extends HttpException {
	constructor(
		readonly code: PdfPhase3ErrorCode,
		readonly relatedPages?: number[],
	) {
		super(
			{
				message: failureMessage[code],
				code,
				relatedPages,
			},
			failureStatus[code],
		);
	}
}

export function pdfPhase3ErrorCode(
	error: unknown,
	fallback: PdfPhase3ErrorCode = "CONVERT_FAILED",
): PdfPhase3ErrorCode {
	if (error && typeof error === "object" && "code" in error) {
		const code = PDF_PHASE3_ERROR_CODES.find(
			(value) => value === (error as { code?: unknown }).code,
		);
		if (code) return code;
	}
	return fallback;
}

export function pdfPhase3ExternalFailure(
	error: unknown,
	fallback: PdfPhase3ErrorCode = "CONVERT_FAILED",
) {
	if (error instanceof PdfConvertFailure) return error;
	return new PdfConvertFailure(pdfPhase3ErrorCode(error, fallback));
}

export function pdfConvertArtifactsRoot(
	storageDir: string | null | undefined = pdfStorageRoot(),
) {
	return storageDir ? resolve(storageDir, "convert-artifacts") : null;
}

export type PdfConvertOutcome = {
	result?: { fileId: string; fileName: string; pageCount?: number };
	artifact?: PdfPhase3Artifact;
	stats?: PdfConvertJobStats;
};

export type PdfConvertJobContext = {
	jobId: string;
	signal: AbortSignal;
};

export type PdfConvertWorker = (
	context: PdfConvertJobContext,
) => Promise<PdfConvertOutcome>;

export type PdfConvertJobsOptions = {
	concurrency?: number;
	perOwnerLimit?: number;
	artifactTtlMs?: number;
	jobTtlMs?: number;
	timeoutMs?: number;
	maxArtifactBytes?: number;
	storageDir?: string | null;
	autoCleanup?: boolean;
	now?: () => number;
};

export const PDF_CONVERT_JOBS_OPTIONS = Symbol("PDF_CONVERT_JOBS_OPTIONS");

type StoredArtifact = {
	storageKey: string;
	sha256: string;
	byteSize: number;
	name: string;
	contentType: string;
	createdAt: number;
	expiresAt: number;
};

type JobRecord = {
	id: string;
	ownerId: string;
	organizationId: typeof WORKSPACE_ID;
	kind: PdfConvertKind;
	sourceFileId?: string;
	sourceName: string;
	createdAt: number;
	status: PdfConvertJobState;
	startedAt?: number;
	finishedAt?: number;
	errorCode?: PdfPhase3ErrorCode;
	resultFileId?: string;
	resultFileName?: string;
	artifact?: StoredArtifact;
	artifactExpired?: boolean;
	stats?: PdfConvertJobStats;
	controller: AbortController;
	worker: PdfConvertWorker;
};

function positiveInteger(value: number | undefined, fallback: number) {
	return value !== undefined && Number.isInteger(value) && value > 0
		? value
		: fallback;
}

function downloadName(name: string | undefined, fallback: string) {
	const base = (name ?? "").split(/[\\/]/).pop()?.trim();
	const cleaned = [...(base ?? "")]
		.filter((character) => {
			const code = character.codePointAt(0) ?? 0;
			return code > 31 && code !== 127;
		})
		.join("");
	const candidate =
		cleaned && cleaned !== "." && cleaned !== ".." ? cleaned : fallback;
	return candidate.slice(0, 200);
}

function contentType(value: string | undefined) {
	return value && /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(value)
		? value.toLowerCase()
		: "application/octet-stream";
}

@Injectable()
export class PdfConvertJobs implements OnModuleDestroy {
	private readonly logger = new Logger(PdfConvertJobs.name);
	private readonly jobs = new Map<string, JobRecord>();
	private pending: string[] = [];
	private running = 0;
	private timer?: ReturnType<typeof setInterval>;
	private readonly concurrency: number;
	private readonly perOwnerLimit: number;
	private readonly artifactTtlMs: number;
	private readonly jobTtlMs: number;
	private readonly timeoutMs: number;
	private readonly maxArtifactBytes: number;
	private readonly storageDir: string | null | undefined;
	private readonly now: () => number;

	constructor(
		@Optional()
		@Inject(PDF_CONVERT_JOBS_OPTIONS)
		options: PdfConvertJobsOptions = {},
	) {
		this.concurrency = positiveInteger(
			options.concurrency,
			PDF_CONVERT_CONCURRENCY,
		);
		this.perOwnerLimit = positiveInteger(
			options.perOwnerLimit,
			PDF_CONVERT_JOBS_PER_OWNER,
		);
		this.artifactTtlMs = positiveInteger(
			options.artifactTtlMs,
			PDF_CONVERT_ARTIFACT_TTL_MS,
		);
		this.jobTtlMs = positiveInteger(options.jobTtlMs, this.artifactTtlMs);
		this.timeoutMs = positiveInteger(options.timeoutMs, 5 * 60_000);
		this.maxArtifactBytes = positiveInteger(
			options.maxArtifactBytes,
			PDF_CONVERT_MAX_ARTIFACT_BYTES,
		);
		this.storageDir = options.storageDir;
		this.now = options.now ?? Date.now;
		const autoCleanup = options.autoCleanup ?? process.env.NODE_ENV !== "test";
		if (autoCleanup) {
			this.timer = setInterval(
				() => void this.cleanup().catch(() => {}),
				60_000,
			);
			this.timer.unref?.();
		}
	}

	onModuleDestroy() {
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
	}

	private artifactRoot() {
		return pdfConvertArtifactsRoot(
			this.storageDir === undefined ? pdfStorageRoot() : this.storageDir,
		);
	}

	private requireArtifactRoot() {
		const root = this.artifactRoot();
		if (!root) throw new PdfConvertFailure("PDF_TOOL_DISABLED");
		return root;
	}

	private ownedJobs(ownerId: string) {
		return [...this.jobs.values()].filter(
			(job) => job.ownerId === ownerId && job.organizationId === WORKSPACE_ID,
		);
	}

	assertCapacity(ownerId: string) {
		const active = this.ownedJobs(ownerId).filter(
			(job) => job.status === "pending" || job.status === "running",
		).length;
		if (active >= this.perOwnerLimit)
			throw new PdfConvertFailure("CONVERT_BUSY");
	}

	async enqueue(
		input: {
			ownerId: string;
			kind: PdfConvertKind;
			sourceFileId?: string;
			sourceName: string;
		},
		worker: PdfConvertWorker,
	): Promise<{ jobId: string }> {
		this.requireArtifactRoot();
		this.assertCapacity(input.ownerId);
		const jobId = randomUUID();
		const job: JobRecord = {
			id: jobId,
			ownerId: input.ownerId,
			organizationId: WORKSPACE_ID,
			kind: input.kind,
			sourceFileId: input.sourceFileId,
			sourceName: downloadName(input.sourceName, "文件"),
			createdAt: this.now(),
			status: "pending",
			controller: new AbortController(),
			worker,
		};
		this.jobs.set(jobId, job);
		this.pending.push(jobId);
		this.pump();
		if (this.jobs.size > 200) void this.cleanup().catch(() => {});
		return { jobId };
	}

	private pump() {
		while (this.running < this.concurrency) {
			const jobId = this.pending.shift();
			if (!jobId) return;
			const job = this.jobs.get(jobId);
			if (job?.status !== "pending") continue;
			this.running++;
			void this.execute(job).finally(() => {
				this.running--;
				this.pump();
			});
		}
	}

	private timeoutFailure() {
		return new PdfConvertFailure("CONVERT_TIMEOUT");
	}

	private cancelled(job: JobRecord) {
		return job.status === "cancelled";
	}

	private async execute(job: JobRecord) {
		if (job.status !== "pending") return;
		job.status = "running";
		job.startedAt = this.now();
		try {
			const outcome = await new Promise<PdfConvertOutcome>(
				(resolve, reject) => {
					const timer = setTimeout(() => {
						job.controller.abort(this.timeoutFailure());
						reject(this.timeoutFailure());
					}, this.timeoutMs);
					job.controller.signal.addEventListener(
						"abort",
						() => {
							clearTimeout(timer);
							reject(
								job.controller.signal.reason instanceof Error
									? job.controller.signal.reason
									: new PdfConvertFailure("CONVERT_CANCELLED"),
							);
						},
						{ once: true },
					);
					job.controller.signal.throwIfAborted();
					job.worker({ jobId: job.id, signal: job.controller.signal }).then(
						(value) => {
							clearTimeout(timer);
							resolve(value);
						},
						(error: unknown) => {
							clearTimeout(timer);
							reject(error);
						},
					);
				},
			);
			if (this.cancelled(job) || job.controller.signal.aborted) {
				await this.discard(job);
				return;
			}
			job.stats = outcome.stats;
			if (outcome.result) {
				job.resultFileId = outcome.result.fileId;
				job.resultFileName = downloadName(
					outcome.result.fileName,
					outcome.result.fileName,
				);
				if (
					outcome.result.pageCount !== undefined &&
					outcome.result.pageCount > 0
				)
					job.stats = {
						...job.stats,
						pageCount: outcome.result.pageCount,
					};
			}
			if (outcome.artifact) {
				const stored = await this.storeArtifact(job, outcome.artifact);
				if (stored) job.artifact = stored;
			}
			if (this.cancelled(job)) {
				await this.discard(job);
				return;
			}
			job.status = "completed";
			job.finishedAt = this.now();
		} catch (error) {
			if (this.cancelled(job)) {
				await this.discard(job);
				return;
			}
			const code = pdfPhase3ErrorCode(error, "CONVERT_FAILED");
			job.status = "failed";
			job.errorCode = code;
			job.finishedAt = this.now();
		}
	}

	private async storeArtifact(
		job: JobRecord,
		artifact: PdfPhase3Artifact,
	): Promise<StoredArtifact | undefined> {
		job.controller.signal.throwIfAborted();
		const root = this.requireArtifactRoot();
		const bytes = artifact.bytes;
		if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0)
			throw new PdfConvertFailure("CONVERT_FAILED");
		if (bytes.byteLength > this.maxArtifactBytes)
			throw new PdfConvertFailure("PDF_TOO_LARGE");
		const stored = await writeCustomerDocument(
			root,
			bytes,
			this.maxArtifactBytes,
		);
		if (job.status === "cancelled" || job.controller.signal.aborted) {
			await deleteCustomerDocumentStorage(root, stored.storageKey);
			return undefined;
		}
		const createdAt = this.now();
		return {
			...stored,
			byteSize: stored.byteSize,
			name: downloadName(artifact.name, `${job.sourceName}.bin`),
			contentType: contentType(artifact.contentType),
			createdAt,
			expiresAt: createdAt + this.artifactTtlMs,
		};
	}

	private async discard(job: JobRecord) {
		const artifact = job.artifact;
		job.artifact = undefined;
		job.status = "cancelled";
		job.finishedAt ??= this.now();
		if (artifact) {
			const root = this.artifactRoot();
			if (root)
				await deleteCustomerDocumentStorage(root, artifact.storageKey).catch(
					() => {},
				);
		}
	}

	private owned(ownerId: string, jobId: string) {
		const job = this.jobs.get(jobId);
		if (!job || job.ownerId !== ownerId || job.organizationId !== WORKSPACE_ID)
			throw new PdfConvertFailure("CONVERT_JOB_NOT_FOUND");
		return job;
	}

	private status(job: JobRecord): PdfConvertJobStatus {
		return {
			jobId: job.id,
			kind: job.kind,
			status: job.status,
			...(job.sourceFileId ? { sourceFileId: job.sourceFileId } : {}),
			sourceName: job.sourceName,
			createdAt: new Date(job.createdAt).toISOString(),
			...(job.finishedAt
				? { finishedAt: new Date(job.finishedAt).toISOString() }
				: {}),
			...(job.errorCode
				? {
						errorCode: job.errorCode,
						errorMessage: failureMessage[job.errorCode],
					}
				: {}),
			...(job.resultFileId ? { resultFileId: job.resultFileId } : {}),
			...(job.resultFileName ? { resultFileName: job.resultFileName } : {}),
			...(job.artifact
				? {
						artifactName: job.artifact.name,
						artifactContentType: job.artifact.contentType,
						artifactBytes: job.artifact.byteSize,
					}
				: {}),
			...(job.stats ? { stats: job.stats } : {}),
		};
	}

	async get(ownerId: string, jobId: string) {
		await this.cleanup(new Date(this.now()));
		return this.status(this.owned(ownerId, jobId));
	}

	async listForOwner(ownerId: string) {
		await this.cleanup(new Date(this.now()));
		return this.ownedJobs(ownerId)
			.sort((left, right) => right.createdAt - left.createdAt)
			.slice(0, 50)
			.map((job) => this.status(job));
	}

	async cancel(ownerId: string, jobId: string) {
		const job = this.owned(ownerId, jobId);
		if (job.status === "pending" || job.status === "running") {
			job.status = "cancelled";
			job.finishedAt = this.now();
			this.pending = this.pending.filter((id) => id !== jobId);
			job.controller.abort(new PdfConvertFailure("CONVERT_CANCELLED"));
		}
		return this.status(job);
	}

	async artifact(ownerId: string, jobId: string) {
		await this.cleanup(new Date(this.now()));
		const job = this.owned(ownerId, jobId);
		const artifact = job.artifact;
		if (!artifact) {
			if (job.artifactExpired) throw new PdfConvertFailure("ARTIFACT_EXPIRED");
			throw new PdfConvertFailure("ARTIFACT_NOT_FOUND");
		}
		if (this.now() >= artifact.expiresAt) {
			await this.expireArtifact(job, artifact);
			throw new PdfConvertFailure("ARTIFACT_EXPIRED");
		}
		const root = this.artifactRoot();
		if (!root) throw new PdfConvertFailure("PDF_TOOL_DISABLED");
		if (artifact.byteSize > this.maxArtifactBytes)
			throw new PdfConvertFailure("ARTIFACT_NOT_FOUND");
		try {
			const bytes = await readVerifiedCustomerDocument(
				root,
				artifact.storageKey,
				{ byteSize: BigInt(artifact.byteSize), sha256: artifact.sha256 },
				this.maxArtifactBytes,
			);
			return {
				bytes,
				name: artifact.name,
				contentType: artifact.contentType,
			};
		} catch (error) {
			if (
				error &&
				typeof error === "object" &&
				"code" in error &&
				error.code === "ENOENT"
			)
				throw new PdfConvertFailure("ARTIFACT_NOT_FOUND");
			throw new PdfConvertFailure("ARTIFACT_NOT_FOUND");
		}
	}

	private async expireArtifact(job: JobRecord, artifact: StoredArtifact) {
		job.artifact = undefined;
		job.artifactExpired = true;
		const root = this.artifactRoot();
		if (root)
			await deleteCustomerDocumentStorage(root, artifact.storageKey).catch(
				() => {},
			);
	}

	async cleanup(now = new Date()) {
		const current = now.getTime();
		let removedJobs = 0;
		let removedArtifacts = 0;
		for (const [id, job] of this.jobs) {
			if (job.artifact && current >= job.artifact.expiresAt) {
				await this.expireArtifact(job, job.artifact);
				removedArtifacts++;
			}
			if (job.finishedAt && current - job.finishedAt >= this.jobTtlMs) {
				if (job.artifact) {
					await this.expireArtifact(job, job.artifact);
					removedArtifacts++;
				}
				this.jobs.delete(id);
				this.pending = this.pending.filter((pending) => pending !== id);
				removedJobs++;
			}
		}
		if (removedJobs || removedArtifacts)
			this.logger.debug(
				`PDF conversion cleanup removed ${removedJobs} jobs and ${removedArtifacts} artifacts`,
			);
		return { removedJobs, removedArtifacts };
	}
}
