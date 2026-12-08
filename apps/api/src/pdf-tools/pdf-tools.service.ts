import {
	PdfToolSeals,
	activeSeal,
	requireSealAccess,
	sealAccess,
	sealRoot,
} from "./pdf-tool-seals";
import type { Db, Prisma } from "@crm/db";
import {
	isSourceEdit,
	type pdfRemovalPreviewInput,
	type pdfScanLineInput,
	PDF_TOOL_MAX_SIGNATURES,
	PDF_OCR_KIND,
	PDF_OCR_MAX_PAGES,
	PDF_TOOL_ERROR_CODES,
	pdfOcrInput,
	type PdfOcrResult,
	PDF_EDIT_MAX_IMAGE_BYTES,
	PDF_EDIT_MAX_TOTAL_IMAGE_BYTES,
	pdfEditDocument,
	pdfToolAttachmentKind,
	type PdfToolPagePlan,
	type PdfToolSplitInput,
	type pdfToolListInput,
	type pdfToolSaveEditsInput,
	type pdfToolSendInput,
} from "@crm/db/pdf-tools-contracts";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { readWorkspaceAiEnabled } from "@crm/db/settings";
import { addOcrLayer } from "./engine/ocr";
import { ocrAgentAvailable, dispatchOcr } from "./pdf-ocr-bridge";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { Inject, Injectable } from "@nestjs/common";
import type { z } from "zod";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../companies/customer-document-storage";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { PDF_ENGINE, type PdfEngine } from "./pdf-engine.port";
import {
	signatureImage,
	signatureMetadata,
	signatureOwner,
	signatureRoot,
} from "./pdf-tool-signatures";
import {
	mailPdfSource,
	pdfSource,
	savePdfAttachment,
} from "./pdf-tool-sources";
import {
	externalFailure,
	PDF_TOOL_MAX_BYTES,
	PDF_TOOL_MAX_PAGES,
	PdfToolFailure,
	pdfStorageRoot,
	readPdf,
	requirePdfStorage,
	storePdf,
	storePdfParts,
	type StoredPdf,
} from "./pdf-tool-storage";

import { originalFace, coverage } from "./engine/source-font";
import { editorFace } from "./engine/font";
import { openPdf } from "./engine/inspect";
import { inventory } from "./engine/page-images";
import { scanLineCrop } from "./engine/scan-regions";
import { recognizeScanLine } from "./pdf-ocr-bridge";
import { RemovalPreviews } from "./removal-previews";

type Tx = Prisma.TransactionClient;
const metadata = {
	id: true,
	name: true,
	contentType: true,
	byteSize: true,
	pageCount: true,
	sha256: true,
	sourceKind: true,
	attachmentKind: true,
	sourceDocumentId: true,
	sourceLabel: true,
	parent: { select: { name: true } },
	sourceSha256: true,
	parentId: true,
	lastUsedAt: true,
	createdAt: true,
} satisfies Prisma.PdfToolFileSelect;
type Metadata = Prisma.PdfToolFileGetPayload<{ select: typeof metadata }>;
function present(row: Metadata) {
	return { ...row, byteSize: Number(row.byteSize) };
}
function retentionDays() {
	return Number(process.env.PDF_TOOL_RETENTION_DAYS ?? 30);
}
function owned(ownerId: string) {
	return { ownerId, organizationId: WORKSPACE_ID, deletedAt: null };
}
async function fileFor(tx: Tx, ownerId: string, id: string) {
	const row = await tx.pdfToolFile.findFirst({
		where: { ...owned(ownerId), id },
		select: { ...metadata, storageKey: true },
	});
	if (!row) throw new PdfToolFailure("FILE_NOT_FOUND");
	return row;
}
async function checkedSource(
	tx: Tx,
	userId: string,
	source: PdfToolPagePlan["sources"][number],
) {
	const row = await fileFor(tx, userId, source.fileId);
	if (row.sha256 !== source.sha256) throw new PdfToolFailure("FILE_CHANGED");
	return row;
}
function attachmentRoot() {
	const root = customerDocumentStorageRoot();
	if (!root) throw new PdfToolFailure("PDF_TOOL_DISABLED");
	return root;
}
async function touch(tx: Tx, ownerId: string, id: string) {
	const { count } = await tx.pdfToolFile.updateMany({
		where: { id, ...owned(ownerId) },
		data: { lastUsedAt: new Date() },
	});
	if (!count) throw new PdfToolFailure("FILE_NOT_FOUND");
}
const regionOcrReason = "PDF 扫描文字预填";
@Injectable()
export class PdfToolsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(PDF_ENGINE) private readonly engine: PdfEngine,
	) {}
	private readonly objectPages = new Map<
		string,
		ReturnType<PdfEngine["pageObjects"]>
	>();
	private readonly lines = new Map<string, string>();
	private readingLines = 0;
	private readonly previews = new RemovalPreviews();
	readonly seals = new PdfToolSeals((userId, run) =>
		this.transaction(userId, run),
	);

	async capabilities(userId?: string) {
		const enabled = !!pdfStorageRoot();
		const editingEnabled =
			enabled && !!(await this.engine.loadCjkFont().catch(() => null));
		return {
			...(enabled && userId
				? await this.transaction(userId, (tx) => sealAccess(tx, userId))
				: { seals: false, manageSeals: false }),
			enabled,
			editingEnabled,
			ocr: editingEnabled && (await ocrAgentAvailable()),
			organize: enabled,
			signatures: enabled,
			forms: enabled,
			removeImage: enabled,
			redaction: editingEnabled && (await this.engine.redactionAvailable()),
			retentionDays: retentionDays(),
			maxBytes: PDF_TOOL_MAX_BYTES,
			maxPages: PDF_TOOL_MAX_PAGES,
		};
	}
	private async transaction<T>(
		userId: string,
		run: (
			tx: Tx,
			onRollback: (cleanup: () => Promise<unknown>) => void,
		) => Promise<T>,
		timeout?: number,
	) {
		requirePdfStorage();
		for (let attempt = 1; ; attempt++) {
			let rollback: (() => Promise<unknown>) | undefined;
			try {
				return await this.db.$transaction(
					async (tx) => {
						await requireWorkspaceRole(tx, userId).catch((error) => {
							throw externalFailure(error, "SOURCE_FORBIDDEN");
						});
						return run(tx, (cleanup) => {
							rollback = cleanup;
						});
					},
					{ isolationLevel: "Serializable", timeout },
				);
			} catch (error) {
				await rollback?.();
				if (attempt >= 4 || !isTransactionWriteConflict(error)) throw error;
			}
		}
	}
	private async inspect(bytes: Uint8Array) {
		if (bytes.byteLength > PDF_TOOL_MAX_BYTES)
			throw new PdfToolFailure("PDF_TOO_LARGE");
		if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-")
			throw new PdfToolFailure("NOT_A_PDF");
		const inspection = await this.engine.inspectPdf(bytes).catch((error) => {
			throw externalFailure(error, "PDF_DAMAGED");
		});
		if (inspection.encrypted) throw new PdfToolFailure("PDF_ENCRYPTED");
		if (inspection.pageCount > PDF_TOOL_MAX_PAGES)
			throw new PdfToolFailure("TOO_MANY_PAGES");
		if (!Number.isInteger(inspection.pageCount) || inspection.pageCount < 1)
			throw new PdfToolFailure("PDF_DAMAGED");
		return inspection;
	}
	async startOcr(userId: string, input: z.output<typeof pdfOcrInput>) {
		if (!(await this.capabilities()).ocr)
			throw new PdfToolFailure("OCR_UNAVAILABLE");
		const resolve = (tx: Tx) =>
			checkedSource(tx, userId, {
				fileId: input.fileId,
				sha256: input.baseSha256,
			});
		const base = await this.transaction(userId, resolve);
		const end = input.end ?? base.pageCount - 1;
		if (
			(input.region && end !== input.start) ||
			end < input.start ||
			end >= base.pageCount ||
			end - input.start + 1 > PDF_OCR_MAX_PAGES
		)
			throw new PdfToolFailure("OCR_PAGE_LIMIT");
		const bytes = await readPdf(requirePdfStorage(), base, "FILE_NOT_FOUND");
		if (
			!input.region &&
			(await this.inspect(bytes)).signed &&
			!input.acknowledgeSignatureLoss
		)
			throw new PdfToolFailure("PDF_SIGNED");
		const task = await this.transaction(userId, async (tx) => {
			await resolve(tx);
			if (!(await readWorkspaceAiEnabled(tx)))
				throw new PdfToolFailure("OCR_UNAVAILABLE");
			await touch(tx, userId, base.id);
			const where = {
				userId,
				pdfFileId: base.id,
				kind: PDF_OCR_KIND,
				finishedAt: null,
			};
			const pending = await tx.agentTask.findFirst({
				where,
				select: { id: true, reason: true },
			});
			if (pending) {
				if (input.region || pending.reason === regionOcrReason)
					throw new PdfToolFailure("OCR_BUSY");
				return { id: pending.id };
			}
			return tx.agentTask.create({
				data: {
					...where,
					reason: input.region ? regionOcrReason : "PDF 文字识别",
					dueAt: new Date(),
					ocrRequest: { ...input, end },
				},
				select: { id: true },
			});
		});
		void dispatchOcr().catch(() => {});
		return task;
	}
	async ocrStatus(userId: string, fileId: string, taskId?: string) {
		return this.transaction(userId, async (tx) => {
			await fileFor(tx, userId, fileId);
			const task = await tx.agentTask.findFirst({
				where: {
					userId,
					pdfFileId: fileId,
					kind: PDF_OCR_KIND,
					...(taskId ? { id: taskId } : { reason: { not: regionOcrReason } }),
				},
				orderBy: { createdAt: "desc" },
			});
			if (!task) return null;
			const request = pdfOcrInput.parse(task.ocrRequest);
			const state = task.finishedAt
				? task.outcome === "completed"
					? "completed"
					: task.outcome === "cancelled"
						? "cancelled"
						: "failed"
				: task.startedAt
					? "processing"
					: "queued";
			return {
				id: task.id,
				prefill:
					request.region &&
					state === "completed" &&
					task.ocrRequest &&
					typeof task.ocrRequest === "object" &&
					"prefill" in task.ocrRequest &&
					typeof task.ocrRequest.prefill === "string"
						? task.ocrRequest.prefill
						: null,
				start: request.start,
				end: request.end!,
				force: request.force,
				state,
				current: Math.max(
					1,
					(task.ocrPage ?? request.start) - request.start + 1,
				),
				total: request.end! - request.start + 1,
				error:
					PDF_TOOL_ERROR_CODES.find((code) => code === task.outcome) ??
					"OCR_FAILED",
			};
		});
	}
	async cancelOcr(userId: string, taskId: string) {
		return this.transaction(userId, async (tx) => {
			const where = { id: taskId, userId, kind: PDF_OCR_KIND };
			const task = await tx.agentTask.findFirst({ where });
			if (!task?.pdfFileId) throw new PdfToolFailure("FILE_NOT_FOUND");
			await fileFor(tx, userId, task.pdfFileId);
			await tx.agentTask.updateMany({
				where: { ...where, finishedAt: null },
				data: { finishedAt: new Date(), outcome: "cancelled" },
			});
			return { id: taskId };
		});
	}
	private async activeOcr(tx: Tx, userId: string, id: string, attempt: number) {
		const task = await tx.agentTask.findFirst({
			where: {
				id,
				kind: PDF_OCR_KIND,
				userId,
				attempts: attempt,
				startedAt: { not: null },
				leasedUntil: { gt: new Date() },
				finishedAt: null,
			},
		});
		if (!task?.pdfFileId) throw new PdfToolFailure("FILE_NOT_FOUND");
		if (!(await readWorkspaceAiEnabled(tx)))
			throw new PdfToolFailure("OCR_UNAVAILABLE");
		const request = pdfOcrInput.parse(task.ocrRequest);
		const file = await checkedSource(tx, userId, {
			fileId: task.pdfFileId,
			sha256: request.baseSha256,
		});
		return { file, request };
	}
	async ocrSource(id: string, attempt: number) {
		const task = await this.db.agentTask.findFirst({
			where: { id, kind: PDF_OCR_KIND },
			select: { userId: true },
		});
		if (!task?.userId) throw new PdfToolFailure("FILE_NOT_FOUND");
		const userId = task.userId;
		const { file, request } = await this.transaction(userId, (tx) =>
			this.activeOcr(tx, userId, id, attempt),
		);
		return {
			bytes: await readPdf(requirePdfStorage(), file, "FILE_NOT_FOUND"),
			request,
			userId,
		};
	}
	async finishOcr(id: string, attempt: number, result: PdfOcrResult) {
		const { bytes, request, userId } = await this.ocrSource(id, attempt);
		if (
			result.length !== request.end! - request.start + 1 ||
			result.some((p, i) => p.page !== request.start + i)
		)
			throw new PdfToolFailure("OCR_INVALID_RESULT");
		if (request.region) {
			const region = request.region;
			const prefill = result[0]!.lines
				.filter((line) => {
					const x = line.x + line.width / 2,
						y = line.y + line.height / 2;
					return (
						x >= region.x &&
						y >= region.y &&
						x <= region.x + region.width &&
						y <= region.y + region.height
					);
				})
				.map((line) => line.text)
				.join("\n")
				.slice(0, 2000);
			return this.transaction(userId, async (tx) => {
				await this.activeOcr(tx, userId, id, attempt);
				await tx.agentTask.update({
					where: { id, finishedAt: null, attempts: attempt },
					data: {
						finishedAt: new Date(),
						outcome: "completed",
						ocrRequest: { ...request, prefill },
					},
				});
				return { id };
			});
		}
		const font = await this.engine.loadCjkFont();
		if (!font) throw new PdfToolFailure("OCR_UNAVAILABLE");
		const output = await addOcrLayer(bytes, result, font).catch((error) => {
			throw externalFailure(error, "OCR_FAILED");
		});
		return storePdf(requirePdfStorage(), output, (blob) =>
			this.transaction(userId, async (tx) => {
				const { file } = await this.activeOcr(tx, userId, id, attempt);
				await tx.agentTask.update({
					where: { id, finishedAt: null, attempts: attempt },
					data: { finishedAt: new Date(), outcome: "completed" },
				});
				await touch(tx, userId, file.id);
				return tx.pdfToolFile.create({
					data: {
						...owned(userId),
						...blob,
						name: file.name.replace(/\.pdf$/i, "") + "（文字识别）.pdf",
						sourceKind: "ocr",
						parentId: file.id,
						pageCount: file.pageCount,
						contentType: "application/pdf",
						attachmentKind: file.attachmentKind,
						sourceDocumentId: file.sourceDocumentId,
						sourceSha256: file.sourceSha256,
						sourceLabel: file.sourceLabel,
					},
					select: { id: true },
				});
			}),
		);
	}
	async upload(userId: string, file: StoredPdf & { name: string }) {
		const root = requirePdfStorage();
		try {
			const bytes = await readPdf(
				root,
				{ ...file, byteSize: BigInt(file.byteSize) },
				"FILE_NOT_FOUND",
			);
			const { pageCount } = await this.inspect(bytes);
			return await this.transaction(userId, async (tx) =>
				present(
					await tx.pdfToolFile.create({
						data: {
							...owned(userId),
							storageKey: file.storageKey,
							sha256: file.sha256,
							byteSize: file.byteSize,
							name: file.name,
							contentType: "application/pdf",
							pageCount,
							sourceKind: "upload",
						},
						select: metadata,
					}),
				),
			);
		} catch (error) {
			await deleteCustomerDocumentStorage(root, file.storageKey);
			throw error;
		}
	}
	async list(userId: string, input: z.output<typeof pdfToolListInput>) {
		return this.transaction(userId, async (tx) => {
			const rows = await tx.pdfToolFile.findMany({
				where: {
					...owned(userId),
					id: input.cursor ? { lt: input.cursor } : undefined,
				},
				select: {
					...metadata,
					ocrTasks: {
						where: { userId, kind: PDF_OCR_KIND, finishedAt: null },
						take: 1,
						select: { id: true },
					},
				},
				orderBy: { id: "desc" },
				take: input.limit + 1,
			});
			const items = rows.slice(0, input.limit).map(({ ocrTasks, ...row }) => ({
				...present(row),
				ocrPending: ocrTasks.length > 0,
			}));
			return {
				items,
				nextCursor:
					rows.length > input.limit ? (items.at(-1)?.id ?? null) : null,
			};
		});
	}
	async rename(userId: string, id: string, name: string) {
		return this.transaction(userId, async (tx) => {
			await fileFor(tx, userId, id);
			return present(
				await tx.pdfToolFile.update({
					where: { id, ...owned(userId) },
					data: { name },
					select: metadata,
				}),
			);
		});
	}
	async delete(userId: string, id: string) {
		const root = requirePdfStorage();
		const file = await this.transaction(userId, async (tx) => {
			const row = await fileFor(tx, userId, id);
			await tx.pdfToolFile.update({
				where: { id, ...owned(userId) },
				data: { deletedAt: new Date() },
			});
			return row;
		});
		await this.purge(root, file);
		return { id };
	}
	async download(userId: string, id: string) {
		const root = requirePdfStorage();
		const file = await this.transaction(userId, (tx) =>
			fileFor(tx, userId, id),
		);
		const bytes = await readPdf(root, file, "FILE_NOT_FOUND");
		const current = await this.transaction(userId, async (tx) => {
			await touch(tx, userId, id);
			const row = await fileFor(tx, userId, id);
			if (row.parentId)
				await tx.pdfToolFile.updateMany({
					where: { ...owned(userId), id: row.parentId },
					data: { lastUsedAt: new Date() },
				});
			return row;
		});
		return { bytes, name: current.name };
	}
	async pageObjects(
		userId: string,
		input: { fileId: string; baseSha256: string; page: number },
	) {
		const root = requirePdfStorage();
		const row = await this.transaction(userId, (tx) =>
			checkedSource(tx, userId, {
				fileId: input.fileId,
				sha256: input.baseSha256,
			}),
		);
		const bytes = await readPdf(root, row, "FILE_NOT_FOUND");
		const key = [userId, row.id, row.sha256, input.page].join(":");
		const cached = this.objectPages.get(key);
		if (cached) return cached;
		const result = this.engine.pageObjects(bytes, input.page).catch((error) => {
			if (this.objectPages.get(key) === result) this.objectPages.delete(key);
			throw externalFailure(error, "PDF_DAMAGED");
		});
		if (this.objectPages.size >= 32)
			this.objectPages.delete(this.objectPages.keys().next().value!);
		this.objectPages.set(key, result);
		return result;
	}
	async originalFont(
		userId: string,
		fileId: string,
		page: number,
		key: string,
	) {
		const row = await this.transaction(userId, (tx) =>
			fileFor(tx, userId, fileId),
		);
		if (
			!Number.isInteger(page) ||
			page < 0 ||
			page >= row.pageCount ||
			typeof key !== "string" ||
			key.length > 200
		)
			return null;
		const { doc } = await openPdf(
			await readPdf(requirePdfStorage(), row, "FILE_NOT_FOUND"),
		);
		const face = originalFace(doc.getPage(page), key);
		return face
			? {
					data: face.bytes.toString("base64"),
					ranges: coverage(face.face.characterSet),
					bold: face.bold,
				}
			: null;
	}
	async editorFont(userId: string, face?: string, bold = false) {
		await this.transaction(userId, async () => undefined);
		const bytes = await this.engine.loadCjkFont();
		if (!bytes) throw new PdfToolFailure("PDF_EDITING_UNAVAILABLE");
		return Buffer.from(
			face ? (await editorFace(face, bytes, bold)).bytes : bytes,
		);
	}
	async recognizeLine(userId: string, input: z.infer<typeof pdfScanLineInput>) {
		const row = await this.transaction(userId, async (tx) => {
			const row = await checkedSource(tx, userId, {
				fileId: input.fileId,
				sha256: input.baseSha256,
			});
			return (await readWorkspaceAiEnabled(tx)) ? row : null;
		});
		if (
			!row ||
			input.page >= row.pageCount ||
			row.byteSize > BigInt(24 * 1024 * 1024)
		)
			return null;
		const bytes = await readPdf(requirePdfStorage(), row, "FILE_NOT_FOUND");
		const key = JSON.stringify([
			row.id,
			row.sha256,
			input.page,
			input.imageId,
			input.box,
		]);
		const hit = this.lines.get(key);
		if (hit) return hit;
		if (this.readingLines >= 2) return null;
		this.readingLines++;
		try {
			const { doc } = await openPdf(bytes);
			const draw = inventory(doc, input.page)[input.page]?.find(
				(d) => d.imageId === input.imageId && !d.reason,
			);
			const crop = draw && (await scanLineCrop(draw, input.box));
			const value = crop && (await recognizeScanLine(crop));
			if (!value) return null;
			if (this.lines.size >= 128)
				this.lines.delete(this.lines.keys().next().value!);
			this.lines.set(key, value);
			return value;
		} catch {
			return null;
		} finally {
			this.readingLines--;
		}
	}
	async removalPreview(
		userId: string,
		input: z.infer<typeof pdfRemovalPreviewInput>,
	) {
		const row = await this.transaction(userId, (tx) =>
			checkedSource(tx, userId, {
				fileId: input.fileId,
				sha256: input.baseSha256,
			}),
		);
		if (row.byteSize > BigInt(24 * 1024 * 1024) || input.page >= row.pageCount)
			return null;
		const bytes = await readPdf(requirePdfStorage(), row, "FILE_NOT_FOUND");
		return this.previews.get(
			row.id,
			row.sha256,
			input.page,
			input.removals,
			bytes,
		);
	}
	async pageImages(userId: string, id: string) {
		const { bytes } = await this.download(userId, id);
		return this.engine.pageImages(bytes).catch((error) => {
			throw externalFailure(error, "PDF_DAMAGED");
		});
	}
	async formFields(userId: string, id: string) {
		const { bytes } = await this.download(userId, id);
		return this.engine.formFields(bytes).catch((error) => {
			throw externalFailure(error, "PDF_DAMAGED");
		});
	}
	async listSignatures(userId: string) {
		return this.transaction(userId, (tx) =>
			tx.pdfToolSignature.findMany({
				where: { ...signatureOwner(userId), deletedAt: null },
				select: signatureMetadata,
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			}),
		);
	}
	async createSignature(
		userId: string,
		input: { name: string; dataUrl: string },
	) {
		const root = signatureRoot();
		const { bytes, ...image } = signatureImage(input);
		return storePdf(root, bytes, (file) =>
			this.transaction(userId, async (tx) => {
				const owner = signatureOwner(userId);
				if (
					(await tx.pdfToolSignature.count({
						where: { ...owner, deletedAt: null },
					})) >= PDF_TOOL_MAX_SIGNATURES
				)
					throw new PdfToolFailure("SIGNATURE_LIMIT");
				return tx.pdfToolSignature.create({
					data: { ...owner, ...file, ...image },
					select: signatureMetadata,
				});
			}),
		);
	}
	async signaturePng(userId: string, id: string) {
		const root = signatureRoot();
		const row = await this.transaction(userId, async (tx) => {
			const where = { id, ...signatureOwner(userId), deletedAt: null };
			const updated = await tx.pdfToolSignature.updateMany({
				where,
				data: { lastUsedAt: new Date() },
			});
			if (!updated.count) throw new PdfToolFailure("FILE_NOT_FOUND");
			return tx.pdfToolSignature.findFirstOrThrow({ where });
		});
		return {
			bytes: await readPdf(root, row, "FILE_NOT_FOUND"),
			name: row.name + ".png",
		};
	}
	async deleteSignature(userId: string, id: string) {
		const root = signatureRoot(),
			where = { id, ...signatureOwner(userId) };
		const row = await this.transaction(userId, async (tx) => {
			const found = await tx.pdfToolSignature.findFirst({ where });
			if (!found) throw new PdfToolFailure("FILE_NOT_FOUND");
			await tx.pdfToolSignature.update({
				where,
				data: { deletedAt: new Date() },
			});
			return found;
		});
		await deleteCustomerDocumentStorage(root, row.storageKey);
		await this.transaction(userId, (tx) =>
			tx.pdfToolSignature.deleteMany({
				where: { ...where, deletedAt: { not: null } },
			}),
		);
		return { id };
	}
	async getEditSession(userId: string, id: string) {
		return this.transaction(userId, async (tx) => {
			await touch(tx, userId, id);
			const file = await tx.pdfToolFile.findFirstOrThrow({
				where: { id, ...owned(userId) },
				select: { sourceKind: true, parentId: true, sha256: true, edits: true },
			});
			if (file.sourceKind !== "edit")
				return { fileId: id, sha256: file.sha256, elements: [] };
			const edits = pdfEditDocument.parse(file.edits);
			if (
				edits.elements.some((el) => el.kind === "seal") &&
				!(await sealAccess(tx, userId)).seals
			)
				return { fileId: id, sha256: file.sha256, elements: [] };
			if (!file.parentId) throw new PdfToolFailure("FILE_NOT_FOUND");
			await touch(tx, userId, file.parentId);
			const parent = await fileFor(tx, userId, file.parentId);
			return {
				fileId: parent.id,
				sha256: parent.sha256,
				elements: edits.elements,
				...(edits.formValues && { formValues: edits.formValues }),
				...(edits.flattenForm && { flattenForm: true }),
			};
		});
	}
	async sendToToolbox(
		userId: string,
		input: z.output<typeof pdfToolSendInput>,
	) {
		const root = requirePdfStorage();
		const resolve = async (tx: Tx) =>
			input.kind === "emailAttachment"
				? mailPdfSource(tx, userId, input.documentId)
				: pdfSource(tx, userId, input.kind, input.documentId);
		const source = await this.transaction(userId, resolve);
		const bytes =
			source.kind === "emailAttachment"
				? source.bytes
				: await readPdf(attachmentRoot(), source, "SOURCE_GONE");
		const { pageCount } = await this.inspect(bytes);
		return storePdf(root, bytes, (file) =>
			this.transaction(userId, async (tx) => {
				const current = await resolve(tx);
				if (
					current.sha256 !== file.sha256 ||
					(current.kind !== "emailAttachment" &&
						source.kind !== "emailAttachment" &&
						current.storageKey !== source.storageKey)
				)
					throw new PdfToolFailure("FILE_CHANGED");
				return present(
					await tx.pdfToolFile.create({
						data: {
							...owned(userId),
							...file,
							name: current.name,
							contentType: "application/pdf",
							pageCount,
							sourceKind: input.kind,
							attachmentKind: input.kind,
							sourceDocumentId: input.documentId,
							sourceLabel: current.sourceLabel,
							sourceSha256: file.sha256,
						},
						select: metadata,
					}),
				);
			}),
		);
	}
	async saveEdits(
		userId: string,
		input: z.output<typeof pdfToolSaveEditsInput>,
	) {
		const root = requirePdfStorage();
		const placements = input.edits.elements.filter((el) => el.kind === "seal");
		const base = await this.transaction(userId, async (tx) => {
			if (placements.length) await requireSealAccess(tx, userId, "seals");
			return fileFor(tx, userId, input.fileId);
		});
		if (base.sha256 !== input.baseSha256)
			throw new PdfToolFailure("FILE_CHANGED");
		const bytes = await readPdf(root, base, "FILE_NOT_FOUND");
		let imageBytes = 0;
		for (const element of input.edits.elements) {
			if (element.page >= base.pageCount)
				throw new PdfToolFailure(
					element.kind === "removeImage"
						? "IMAGE_NOT_FOUND"
						: "ELEMENT_OUT_OF_PAGE",
				);
			if (element.kind === "image") {
				const data = element.dataUrl.slice(element.dataUrl.indexOf(",") + 1);
				const size = Buffer.from(data, "base64").length;
				imageBytes += size;
				if (
					!size ||
					size > PDF_EDIT_MAX_IMAGE_BYTES ||
					imageBytes > PDF_EDIT_MAX_TOTAL_IMAGE_BYTES
				)
					throw new PdfToolFailure("IMAGE_INVALID");
			}
		}
		if (
			input.edits.elements.some((element) => element.kind === "redact") &&
			!(await this.engine.redactionAvailable())
		)
			throw new PdfToolFailure("REDACTION_UNAVAILABLE");
		const fontBytes = await this.engine.loadCjkFont().catch((error) => {
			throw externalFailure(error, "PDF_EDITING_UNAVAILABLE");
		});
		if (!fontBytes && input.edits.elements.some((e) => !isSourceEdit(e)))
			throw new PdfToolFailure("PDF_EDITING_UNAVAILABLE");
		const render = (sealImages?: ReadonlyMap<string, Uint8Array>) =>
			this.engine
				.applyPdfEdits(bytes, input.edits, {
					fontBytes,
					sealImages,
					redactDpi: input.redactDpi,
					acknowledgeSignatureLoss: input.acknowledgeSignatureLoss,
					maxPages: PDF_TOOL_MAX_PAGES,
				})
				.catch((error) => {
					throw externalFailure(error, "PDF_DAMAGED");
				});
		const saveOutput = async (tx: Tx, file: StoredPdf) => {
			const current = await fileFor(tx, userId, input.fileId);
			if (current.sha256 !== input.baseSha256)
				throw new PdfToolFailure("FILE_CHANGED");
			await touch(tx, userId, current.id);
			return present(
				await tx.pdfToolFile.create({
					data: {
						...owned(userId),
						...file,
						sourceKind: "edit",
						parentId: current.id,
						attachmentKind: current.attachmentKind,
						sourceDocumentId: current.sourceDocumentId,
						sourceLabel: current.sourceLabel,
						sourceSha256: current.sourceSha256,
						pageCount: current.pageCount,
						contentType: "application/pdf",
						edits: input.edits,
						name: current.name.replace(/\.pdf$/i, "") + "（已编辑）.pdf",
					},
					select: metadata,
				}),
			);
		};
		if (!placements.length) {
			return storePdf(root, await render(), (file) =>
				this.transaction(userId, (tx) => saveOutput(tx, file)),
			);
		}
		return this.transaction(
			userId,
			async (tx, onRollback) => {
				await requireSealAccess(tx, userId, "seals");
				const images = new Map<string, Uint8Array>();
				const names = new Map<string, string>();
				for (const id of new Set(placements.map((el) => el.sealId))) {
					const row = await activeSeal(tx, id);
					images.set(id, await readPdf(sealRoot(), row, "SEAL_NOT_FOUND"));
					names.set(id, row.name);
				}
				const rendered = await render(images);
				if (rendered.byteLength > PDF_TOOL_MAX_BYTES)
					throw new PdfToolFailure("PDF_TOO_LARGE");
				await checkedSource(tx, userId, {
					fileId: input.fileId,
					sha256: input.baseSha256,
				});
				const staged = writeCustomerDocument(
					root,
					rendered,
					PDF_TOOL_MAX_BYTES,
				);
				onRollback(async () => {
					const file = await staged;
					await deleteCustomerDocumentStorage(root, file.storageKey);
				});
				const output = await saveOutput(tx, await staged);
				const actor = await tx.user.findUniqueOrThrow({
					where: { id: userId },
					select: { name: true },
				});
				await tx.pdfToolSealLog.createMany({
					data: placements.map((el) => ({
						organizationId: WORKSPACE_ID,
						actorId: userId,
						actorName: actor.name,
						sealId: el.sealId,
						sealName: names.get(el.sealId)!,
						sourceFileId: base.id,
						sourceFileName: output.parent!.name,
						outputFileId: output.id,
						outputFileName: output.name,
						pageNumber: el.page + 1,
					})),
				});
				return output;
			},
			120000,
		);
	}
	private async deriveFiles(
		userId: string,
		sources: PdfToolPagePlan["sources"],
		sourceKind: "organize" | "split",
		makeParts: (inputs: AsyncIterable<Uint8Array>) => AsyncIterable<Uint8Array>,
		describe: (
			index: number,
			name: string,
		) => { name: string; pageCount: number },
	) {
		const root = requirePdfStorage();
		const resolveSources = (tx: Tx) =>
			Promise.all(sources.map((source) => checkedSource(tx, userId, source)));
		const rows = await this.transaction(userId, resolveSources);
		async function* readSources() {
			for (const row of rows) yield await readPdf(root, row, "FILE_NOT_FOUND");
		}
		return storePdfParts(root, makeParts(readSources()), (files) =>
			this.transaction(userId, async (tx) => {
				const current = await resolveSources(tx);
				for (const id of new Set(current.map((row) => row.id)))
					await touch(tx, userId, id);
				const parent = current.length === 1 ? current[0] : undefined;
				const result = [];
				for (const [i, file] of files.entries()) {
					result.push(
						present(
							await tx.pdfToolFile.create({
								data: {
									...owned(userId),
									...file,
									...describe(i, parent?.name.replace(/\.pdf$/i, "") ?? ""),
									sourceKind,
									parentId: parent?.id,
									attachmentKind: parent?.attachmentKind,
									sourceDocumentId: parent?.sourceDocumentId,
									sourceLabel: parent?.sourceLabel,
									sourceSha256: parent?.sourceSha256,
									contentType: "application/pdf",
								},
								select: metadata,
							}),
						),
					);
				}
				return result;
			}),
		);
	}
	async organize(userId: string, input: PdfToolPagePlan) {
		const engine = this.engine;
		const files = await this.deriveFiles(
			userId,
			input.sources,
			"organize",
			async function* (inputs) {
				const font =
					input.watermark || input.pageNumbers
						? await engine.loadCjkFont().catch(() => null)
						: null;
				try {
					yield await engine.organizePdf(inputs, input, font);
				} catch (error) {
					throw externalFailure(error, "PDF_DAMAGED");
				}
			},
			(_, base) => ({
				name:
					input.name ??
					(input.sources.length === 1
						? base + "（已整理）.pdf"
						: "合并文件.pdf"),
				pageCount: input.pages.length,
			}),
		);
		return files[0]!;
	}
	async split(userId: string, input: PdfToolSplitInput) {
		const engine = this.engine;
		const files = await this.deriveFiles(
			userId,
			[{ fileId: input.fileId, sha256: input.baseSha256 }],
			"split",
			async function* (inputs) {
				try {
					for await (const bytes of inputs)
						yield* engine.splitPdf(bytes, input.ranges);
				} catch (error) {
					throw externalFailure(error, "PDF_DAMAGED");
				}
			},
			(i, base) => {
				const { start, end } = input.ranges[i]!;
				return {
					name: base + "（第 " + (start + 1) + "–" + (end + 1) + " 页）.pdf",
					pageCount: end - start + 1,
				};
			},
		);
		return { files };
	}
	async saveBack(userId: string, id: string) {
		const root = requirePdfStorage();
		const item = await this.transaction(userId, (tx) =>
			fileFor(tx, userId, id),
		);
		if (item.attachmentKind === "emailAttachment")
			throw new PdfToolFailure("SOURCE_FORBIDDEN");
		const kind = pdfToolAttachmentKind.safeParse(item.attachmentKind);
		const sourceId = item.sourceDocumentId;
		if (!sourceId || !kind.success) throw new PdfToolFailure("SOURCE_GONE");
		const bytes = await readPdf(root, item, "FILE_NOT_FOUND");
		return storePdf(attachmentRoot(), bytes, (file) =>
			this.transaction(userId, async (tx) => {
				await touch(tx, userId, id);
				const source = await pdfSource(
					tx,
					userId,
					kind.data,
					sourceId,
					"update",
				);
				return savePdfAttachment(tx, userId, source, file);
			}),
		);
	}
	private async purge(root: string, row: { id: string; storageKey: string }) {
		await deleteCustomerDocumentStorage(root, row.storageKey);
		await this.db.pdfToolFile.deleteMany({
			where: {
				id: row.id,
				storageKey: row.storageKey,
				deletedAt: { not: null },
			},
		});
	}
	async cleanup(now = new Date()) {
		const root = pdfStorageRoot();
		if (!root) return;
		const days = retentionDays();
		const cutoff = new Date(now.getTime() - days * 86400000);
		const expired = {
			OR: [{ deletedAt: { not: null } }, { lastUsedAt: { lt: cutoff } }],
		};
		let firstFailure: unknown;
		let cursor: string | undefined;
		for (;;) {
			const rows = await this.db.pdfToolFile.findMany({
				where: { ...expired, id: cursor ? { gt: cursor } : undefined },
				orderBy: { id: "asc" },
				select: { id: true, storageKey: true },
				take: 100,
			});
			for (const row of rows) {
				const marked = await this.db.pdfToolFile.updateMany({
					where: { id: row.id, ...expired },
					data: { deletedAt: now },
				});
				if (marked.count) {
					try {
						await this.purge(root, row);
					} catch (error) {
						firstFailure ??= error;
					}
				}
			}
			if (rows.length < 100) break;
			cursor = rows.at(-1)?.id;
		}
		if (firstFailure) throw firstFailure;
	}
}
