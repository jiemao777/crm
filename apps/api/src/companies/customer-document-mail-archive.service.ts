import { createHash } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { readableMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	ConflictException,
	HttpException,
	Injectable,
	NotFoundException,
	ServiceUnavailableException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { requireCustomerDocumentAccess } from "./customer-document-access";
import { persistUploadedCustomerDocument } from "./customer-document-persistence";
import {
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "./customer-document-storage";
import {
	CustomerDocumentUploadRejectedException,
	customerDocumentUploadTransaction,
} from "./customer-document-upload-transaction";
import {
	customerDocumentMailArchiveInput,
	customerDocumentName,
} from "./customer-documents.contracts";

type Input = z.output<typeof customerDocumentMailArchiveInput>;
const maximumBytes = 64 * 1024 * 1024;

export async function readArchivableMailAttachment(
	tx: Prisma.TransactionClient,
	userId: string,
	attachmentId: string,
	limit: number,
	messageId?: string,
	companyId?: string,
) {
	const access = new AccessService(tx as Db);
	await access.assert(userId, "mail", "read");
	await access.assert(userId, "mail", "download");
	const row = await tx.emailAttachment.findFirst({
		where: {
			id: attachmentId,
			...(messageId ? { messageId } : {}),
			message: {
				AND: [
					readableMailMessages(userId),
					{ deletedAt: null, ...(companyId ? { thread: { companyId } } : {}) },
				],
			},
		},
		select: {
			filename: true,
			mimeType: true,
			size: true,
			content: true,
			message: {
				select: {
					syncedByUserId: true,
					syncs: { select: { userId: true, mailboxAccountId: true } },
				},
			},
		},
	});
	if (!row) throw new NotFoundException("邮件附件不存在或没有访问权限");
	let permitted = false;
	if (row.message.syncedByUserId === userId) {
		await access.assertMailbox(userId, userId, "download");
		permitted = true;
	}
	for (const sync of row.message.syncs) {
		if (permitted) break;
		try {
			if (sync.mailboxAccountId)
				await assertMailboxAccount(
					tx,
					userId,
					sync.mailboxAccountId,
					"download",
				);
			else await access.assertMailbox(userId, sync.userId, "download");
			permitted = true;
		} catch (error) {
			if (
				!(error instanceof HttpException) ||
				![403, 404].includes(error.getStatus())
			)
				throw error;
		}
	}
	if (!permitted) throw new NotFoundException("没有邮件附件下载权限");
	if (
		row.content === null ||
		(messageId &&
			(!row.content.byteLength ||
				(row.size !== null && row.size !== row.content.byteLength)))
	)
		throw new ConflictException(
			messageId
				? "附件内容未保存，请重新同步或下载后上传"
				: "邮件附件内容尚未同步，请重新同步后归档",
		);
	if (row.content.byteLength > limit)
		throw new BadRequestException(
			"邮件附件超过" + limit / 1024 / 1024 + " MiB 限制",
		);
	const name = customerDocumentName.safeParse(row.filename);
	if (!name.success)
		throw new BadRequestException("邮件附件名称不能用于客户文档");
	const contentType =
		row.mimeType &&
		/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(row.mimeType) &&
		row.mimeType.length <= 255
			? row.mimeType
			: "application/octet-stream";
	return { name: name.data, contentType, bytes: row.content };
}

@Injectable()
export class CustomerDocumentMailArchiveService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async source(
		tx: Prisma.TransactionClient,
		userId: string,
		input: Input,
		publicPool: boolean,
	) {
		if (!(await customerTaskIsActive(tx, { companyId: input.companyId }, true)))
			throw new NotFoundException("客户不存在或已进入回收箱");
		await requireCustomerDocumentAccess(
			tx as Db,
			userId,
			input.companyId,
			"update",
			publicPool,
		);
		if (
			input.folderId &&
			!(await tx.customerDocumentFolder.findFirst({
				where: { id: input.folderId, companyId: input.companyId },
				select: { id: true },
			}))
		)
			throw new NotFoundException("文件夹不存在或没有访问权限");
		return readArchivableMailAttachment(
			tx,
			userId,
			input.attachmentId,
			maximumBytes,
			undefined,
			input.companyId,
		);
	}

	private async requestReceipt(
		tx: Prisma.TransactionClient,
		userId: string,
		input: Input,
		snapshot: { name: string; contentType: string; bytes: Uint8Array },
	) {
		const row = await tx.customerDocument.findUnique({
			where: { archiveRequestId: input.requestId },
		});
		if (!row) return null;
		if (
			row.companyId !== input.companyId ||
			row.folderId !== input.folderId ||
			row.uploadedById !== userId ||
			row.source !== "MAIL" ||
			row.sourceAttachmentId !== input.attachmentId ||
			row.status !== "READY" ||
			row.name !== snapshot.name ||
			row.contentType !== snapshot.contentType ||
			row.byteSize !== BigInt(snapshot.bytes.byteLength) ||
			row.sha256 !== createHash("sha256").update(snapshot.bytes).digest("hex")
		)
			throw new ConflictException("归档请求已用于其他内容，请重新确认");
		return row;
	}

	async archive(
		userId: string,
		raw: z.input<typeof customerDocumentMailArchiveInput>,
		publicPool = false,
	) {
		const input = customerDocumentMailArchiveInput.parse(raw);
		const root = customerDocumentStorageRoot();
		if (!root) throw new ServiceUnavailableException("客户文档存储尚未配置");
		const preparation = await this.db.$transaction(
			async (tx) => {
				const snapshot = await this.source(tx, userId, input, publicPool);
				return {
					snapshot,
					receipt: await this.requestReceipt(tx, userId, input, snapshot),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
		if (preparation.receipt)
			return {
				id: preparation.receipt.id,
				name: preparation.receipt.name,
				version: preparation.receipt.version,
			};
		const snapshot = preparation.snapshot;
		const stored = await writeCustomerDocument(
			root,
			snapshot.bytes,
			maximumBytes,
		);
		const metadata = {
			...stored,
			companyId: input.companyId,
			folderId: input.folderId,
			uploadedById: userId,
			name: snapshot.name,
			contentType: snapshot.contentType,
		};
		const provenance = {
			source: "MAIL",
			sourceAttachmentId: input.attachmentId,
			archiveRequestId: input.requestId,
		} as const;
		const revalidate = async (tx: Prisma.TransactionClient) => {
			const current = await this.source(tx, userId, input, publicPool);
			if (
				current.name !== snapshot.name ||
				current.contentType !== snapshot.contentType ||
				createHash("sha256").update(current.bytes).digest("hex") !==
					stored.sha256
			)
				throw new ConflictException("邮件附件已变更，请重新归档");
		};
		try {
			const result = await customerDocumentUploadTransaction(
				this.db,
				async (tx) => {
					await revalidate(tx);
					const existing = await this.requestReceipt(
						tx,
						userId,
						input,
						snapshot,
					);
					if (existing) return { document: existing, created: false };
					const document = await persistUploadedCustomerDocument(
						tx,
						metadata,
						provenance,
					);
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "customer_document.archive_mail",
							targetId: document.id,
							after: {
								companyId: input.companyId,
								folderId: input.folderId,
								publicPool,
								requestId: input.requestId,
								sourceAttachmentId: input.attachmentId,
								byteSize: stored.byteSize,
								version: document.version,
							},
						},
					});
					return { document, created: true };
				},
			);
			if (!result.created)
				await deleteCustomerDocumentStorage(root, stored.storageKey);
			return {
				id: result.document.id,
				name: result.document.name,
				version: result.document.version,
			};
		} catch (error) {
			let receipt: Awaited<
				ReturnType<CustomerDocumentMailArchiveService["requestReceipt"]>
			>;
			try {
				receipt = await this.db.$transaction(
					async (tx) => {
						await revalidate(tx);
						return this.requestReceipt(tx, userId, input, snapshot);
					},
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				);
			} catch (recoveryError) {
				if (error instanceof CustomerDocumentUploadRejectedException)
					await deleteCustomerDocumentStorage(root, stored.storageKey);
				throw recoveryError;
			}
			if (receipt) {
				if (receipt.storageKey !== stored.storageKey)
					await deleteCustomerDocumentStorage(root, stored.storageKey);
				return { id: receipt.id, name: receipt.name, version: receipt.version };
			}
			if (error instanceof CustomerDocumentUploadRejectedException)
				await deleteCustomerDocumentStorage(root, stored.storageKey);
			throw error;
		}
	}
}
