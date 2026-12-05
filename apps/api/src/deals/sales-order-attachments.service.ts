import { isWorkspaceAdmin } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import {
	findCommittedCustomerDocumentUpload,
	persistUploadedCustomerDocument,
} from "../companies/customer-document-persistence";
import type { receiveCustomerDocumentUpload } from "../companies/customer-document-upload";
import { customerDocumentUploadTransaction } from "../companies/customer-document-upload-transaction";
import { InjectDatabase } from "../database/database.constants";
import {
	approvedSalesOrderWhere,
	rejectHistoricalSalesOrderWrite,
} from "./sales-order-scope";

type UploadedFile = Awaited<ReturnType<typeof receiveCustomerDocumentUpload>>;
type AttachmentAction = "read" | "upload_attachment" | "delete_attachment";

function attachmentWhere(orderId: string, companyId: string) {
	return {
		companyId,
		source: "SALES_ORDER",
		sourceOrderId: orderId,
		orderGeneration: { is: null },
		status: "READY",
	} satisfies Prisma.CustomerDocumentWhereInput;
}

async function orderAttachmentTarget(
	db: Prisma.TransactionClient,
	userId: string,
	orderId: string,
	action: AttachmentAction,
) {
	const access = await AccessService.effective(db, userId);
	const can = (value: AttachmentAction) =>
		isWorkspaceAdmin(access.systemRole) ||
		(access.enabled &&
			grantScopes(access.grants, "sales_order", value).includes("all"));
	if (!can("read") || !can(action))
		throw new ForbiddenException("没有操作订单附件的权限");
	const order = await db.salesOrder.findFirst({
		where: {
			id: orderId,
			legacySource: null,
			company: { poolState: "PRIVATE" },
			...(action === "read" ? {} : approvedSalesOrderWhere()),
		},
		select: { companyId: true },
	});
	if (!order && action !== "read")
		await rejectHistoricalSalesOrderWrite(db as Db, userId, orderId);
	if (!order || !(await customerTaskIsActive(db, order, action !== "read")))
		throw new NotFoundException("销售订单不存在");
	return {
		companyId: order.companyId,
		canUpload: can("upload_attachment"),
		canDelete: can("delete_attachment"),
	};
}

@Injectable()
export class SalesOrderAttachmentsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, orderId: string) {
		const { companyId, canUpload, canDelete } = await orderAttachmentTarget(
			this.db,
			userId,
			orderId,
			"read",
		);
		const rows = await this.db.customerDocument.findMany({
			where: attachmentWhere(orderId, companyId),
			select: { id: true, name: true, version: true, createdAt: true },
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
		});
		return { rows, canUpload, canDelete };
	}

	async uploadTarget(userId: string, orderId: string) {
		return this.db.$transaction(
			async (tx) =>
				(await orderAttachmentTarget(tx, userId, orderId, "upload_attachment"))
					.companyId,
		);
	}

	commit(
		userId: string,
		orderId: string,
		companyId: string,
		file: UploadedFile,
	) {
		return customerDocumentUploadTransaction(this.db, async (tx) => {
			const current = await orderAttachmentTarget(
				tx,
				userId,
				orderId,
				"upload_attachment",
			);
			if (current.companyId !== companyId)
				throw new ConflictException("订单客户已变更，请刷新后重试");
			const document = await persistUploadedCustomerDocument(
				tx,
				{ ...file, companyId, folderId: null, uploadedById: userId },
				{ source: "SALES_ORDER", sourceOrderId: orderId },
			);
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "salesOrderAttachment.upload",
					targetId: document.id,
					after: { orderId, companyId, ...document },
				},
			});
			return document;
		});
	}

	receipt(
		userId: string,
		orderId: string,
		companyId: string,
		file: UploadedFile,
	) {
		return findCommittedCustomerDocumentUpload(
			this.db,
			{ ...file, companyId, folderId: null, uploadedById: userId },
			{ source: "SALES_ORDER", sourceOrderId: orderId },
		);
	}

	async remove(userId: string, orderId: string, id: string, version: number) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					const { companyId } = await orderAttachmentTarget(
						tx,
						userId,
						orderId,
						"delete_attachment",
					);
					const where = { ...attachmentWhere(orderId, companyId), id };
					const before = await tx.customerDocument.findFirst({
						where,
						select: { name: true, version: true },
					});
					if (!before) throw new NotFoundException("订单附件不存在");
					const after = await tx.customerDocument.updateMany({
						where: { ...where, version },
						data: {
							status: "DELETED",
							deletedAt: new Date(),
							version: { increment: 1 },
						},
					});
					if (!after.count)
						throw new ConflictException("附件已更新，请刷新后重试");
					await tx.accessAudit.create({
						data: {
							actorId: userId,
							action: "salesOrderAttachment.delete",
							targetId: id,
							before: { orderId, companyId, ...before },
							after: { orderId, status: "DELETED", version: version + 1 },
						},
					});
					return { id };
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (isTransactionWriteConflict(error))
				throw new ConflictException("附件或订单已更新，请刷新后重试");
			throw error;
		}
	}
}
