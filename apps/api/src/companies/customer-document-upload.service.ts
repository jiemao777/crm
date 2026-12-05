import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	ConflictException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { InjectDatabase } from "../database/database.constants";
import { requireCustomerDocumentAccess } from "./customer-document-access";
import { customerDocumentFolderManifest } from "./customer-document-folders";
import {
	findCommittedCustomerDocumentUpload,
	persistUploadedCustomerDocument,
	persistUploadedCustomerDocumentFolder,
} from "./customer-document-persistence";
import {
	customerDocumentRequestAuditId,
	customerDocumentRequestSnapshot,
	customerDocumentRequestStopped,
	findCustomerDocumentRequestReceipt,
} from "./customer-document-request-receipt";
import { customerDocumentUploadTransaction } from "./customer-document-upload-transaction";
import { customerDocumentUploadInput } from "./customer-documents.contracts";

type Target = z.input<typeof customerDocumentUploadInput>;
type UploadedFile = {
	name: string;
	contentType: string;
	byteSize: number;
	sha256: string;
	storageKey: string;
};

@Injectable()
export class CustomerDocumentUploadService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async authorize(userId: string, raw: Target, publicPool = false) {
		const input = customerDocumentUploadInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.requireTarget(tx as Db, userId, input, publicPool);
				return input;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async commit(
		userId: string,
		raw: Target,
		file: UploadedFile,
		publicPool = false,
		requestId?: string,
	) {
		const input = customerDocumentUploadInput.parse(raw);
		const auditId =
			requestId !== undefined
				? customerDocumentRequestAuditId(userId, requestId)
				: undefined;
		return customerDocumentUploadTransaction(this.db, async (tx) => {
			await this.requireTarget(tx as Db, userId, input, publicPool);
			const document = await persistUploadedCustomerDocument(tx, {
				...file,
				...input,
				uploadedById: userId,
			});
			await tx.accessAudit.create({
				data: {
					...(auditId ? { id: auditId } : {}),
					actorId: userId,
					action: "customer_document.upload",
					targetId: document.id,
					after: {
						companyId: input.companyId,
						folderId: input.folderId,
						publicPool,
						byteSize: file.byteSize,
						version: document.version,
						...(auditId
							? {
									uploadReceipt: await customerDocumentRequestSnapshot(
										tx,
										input.companyId,
										input.folderId,
										publicPool,
										"FILE",
										[document],
									),
								}
							: {}),
					},
				},
			});
			return document;
		});
	}

	async receipt(
		userId: string,
		raw: Target,
		file: UploadedFile,
		publicPool = false,
	) {
		const input = customerDocumentUploadInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.requireTarget(tx as Db, userId, input, publicPool);
				return findCommittedCustomerDocumentUpload(tx, {
					...file,
					...input,
					uploadedById: userId,
				});
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async commitFolder(
		userId: string,
		raw: Target,
		files: Array<Omit<UploadedFile, "name"> & { relativePath: string }>,
		publicPool = false,
		requestId?: string,
	) {
		const input = customerDocumentUploadInput.parse(raw);
		const auditId =
			requestId !== undefined
				? customerDocumentRequestAuditId(userId, requestId)
				: undefined;
		return customerDocumentUploadTransaction(this.db, async (tx) => {
			await this.requireTarget(tx as Db, userId, input, publicPool);
			const documents = await persistUploadedCustomerDocumentFolder(
				tx,
				input.companyId,
				userId,
				files,
				input.folderId,
			);
			await tx.accessAudit.create({
				data: {
					...(auditId ? { id: auditId } : {}),
					actorId: userId,
					action: "customer_document.upload_folder",
					targetId: input.companyId,
					after: {
						folderId: input.folderId,
						publicPool,
						documentIds: documents.map((document) => document.id),
						count: documents.length,
						...(auditId
							? {
									uploadReceipt: await customerDocumentRequestSnapshot(
										tx,
										input.companyId,
										input.folderId,
										publicPool,
										"FOLDER",
										documents,
									),
								}
							: {}),
					},
				},
			});
			return documents;
		});
	}

	async requestReceipt(
		userId: string,
		raw: Target,
		requestId: string,
		publicPool = false,
	) {
		const input = customerDocumentUploadInput.parse(raw);
		customerDocumentRequestAuditId(userId, requestId);
		return this.db.$transaction(
			async (tx) => {
				await this.requireTarget(tx as Db, userId, input, publicPool);
				return findCustomerDocumentRequestReceipt(
					tx,
					userId,
					requestId,
					input,
					publicPool,
				);
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async requestStatus(
		userId: string,
		raw: Target,
		requestId: string,
		publicPool = false,
	) {
		const input = customerDocumentUploadInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await this.requireTarget(tx as Db, userId, input, publicPool);
				if (
					await customerDocumentRequestStopped(
						tx,
						userId,
						requestId,
						input,
						publicPool,
					)
				)
					return { status: "STOPPED" as const, receipt: null };
				const receipt = await findCustomerDocumentRequestReceipt(
					tx,
					userId,
					requestId,
					input,
					publicPool,
				);
				return receipt
					? { status: "COMMITTED" as const, receipt }
					: { status: "UNCONFIRMED" as const, receipt: null };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	async stopRequest(
		userId: string,
		raw: Target,
		requestId: string,
		publicPool = false,
	) {
		const input = customerDocumentUploadInput.parse(raw);
		const id = customerDocumentRequestAuditId(userId, requestId);
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				return await this.db.$transaction(
					async (tx) => {
						await this.requireTarget(tx as Db, userId, input, publicPool);
						if (
							await customerDocumentRequestStopped(
								tx,
								userId,
								requestId,
								input,
								publicPool,
							)
						)
							return { status: "STOPPED" as const, receipt: null };
						const receipt = await findCustomerDocumentRequestReceipt(
							tx,
							userId,
							requestId,
							input,
							publicPool,
						);
						if (receipt) return { status: "COMMITTED" as const, receipt };
						await tx.accessAudit.create({
							data: {
								id,
								actorId: userId,
								action: "customer_document.upload_stopped",
								targetId: input.companyId,
								after: { ...input, publicPool },
							},
						});
						return { status: "STOPPED" as const, receipt: null };
					},
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				);
			} catch (error) {
				if (
					!(error instanceof Prisma.PrismaClientKnownRequestError) ||
					!["P2002", "P2034"].includes(error.code)
				)
					throw error;
			}
		}
		throw new ConflictException("上传状态正在变化，请重新检查");
	}

	async folderReceipt(
		userId: string,
		raw: Target,
		files: Array<Omit<UploadedFile, "name"> & { relativePath: string }>,
		publicPool = false,
	) {
		const input = customerDocumentUploadInput.parse(raw);
		const manifest = customerDocumentFolderManifest(
			files.map((file) => file.relativePath),
		);
		return this.db.$transaction(
			async (tx) => {
				await this.requireTarget(tx as Db, userId, input, publicPool);
				const documents: Array<{
					id: string;
					name: string;
					version: number;
					relativePath: string;
				}> = [];
				for (const [index, file] of files.entries()) {
					const row = await tx.customerDocument.findUnique({
						where: { storageKey: file.storageKey },
						select: { folderId: true },
					});
					if (!row) return null;
					const expected = manifest.files[index];
					if (!expected) throw new Error("Folder receipt manifest mismatch");
					let folderId = row.folderId;
					for (const name of expected.parentPath.split("/").reverse()) {
						if (!folderId || folderId === input.folderId)
							throw new Error("Folder receipt path mismatch");
						const folder = await tx.customerDocumentFolder.findFirst({
							where: { id: folderId, companyId: input.companyId },
							select: { name: true, parentId: true },
						});
						if (!folder || folder.name !== name)
							throw new Error("Folder receipt path mismatch");
						folderId = folder.parentId;
					}
					if (folderId !== input.folderId)
						throw new Error("Folder receipt base mismatch");
					const receipt = await findCommittedCustomerDocumentUpload(tx, {
						name: expected.name,
						companyId: input.companyId,
						folderId: row.folderId,
						uploadedById: userId,
						contentType: file.contentType,
						byteSize: file.byteSize,
						sha256: file.sha256,
						storageKey: file.storageKey,
					});
					if (!receipt) return null;
					documents.push({ ...receipt, relativePath: file.relativePath });
				}
				return documents;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}

	private async requireTarget(
		db: Db,
		userId: string,
		input: z.output<typeof customerDocumentUploadInput>,
		publicPool: boolean,
	) {
		if (!(await customerTaskIsActive(db, { companyId: input.companyId }, true)))
			throw new NotFoundException("客户不存在或已进入回收箱");
		await requireCustomerDocumentAccess(
			db,
			userId,
			input.companyId,
			"update",
			publicPool,
		);
		if (input.folderId !== null) {
			const folder = await db.customerDocumentFolder.findFirst({
				where: { id: input.folderId, companyId: input.companyId },
				select: { id: true },
			});
			if (!folder) throw new NotFoundException("客户文件夹不存在");
		}
	}
}
