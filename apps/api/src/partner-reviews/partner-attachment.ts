import type { Prisma } from "@crm/db";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { unlink } from "node:fs/promises";
import {
	customerDocumentStoragePath,
	customerDocumentStorageRoot,
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
} from "../companies/customer-document-storage";
import type { PartnerKind } from "./partner-review";

export const partnerFileLimit = 20 * 1024 * 1024;
type Tx = Prisma.TransactionClient;
function draft(actor: string, kind: PartnerKind, id: string) {
	return {
		id,
		ownerId: actor,
		kind,
		reviewId: null,
		logisticsCompanyId: null,
		expiresAt: { gt: new Date() },
		byteSize: { gt: 0 },
	};
}
export async function bindReviewAttachment(
	tx: Tx,
	actor: string,
	kind: PartnerKind,
	id: string,
	reviewId: string,
) {
	if (!customerDocumentStorageRoot())
		throw new NotFoundException("附件上传不可用");
	const bound = await tx.partnerAttachment.updateMany({
		where: draft(actor, kind, id),
		data: { reviewId, expiresAt: null },
	});
	if (bound.count !== 1)
		throw new ConflictException("附件已过期或不属于此申请");
}
export async function archivePartnerAttachment(
	tx: Tx,
	actor: string,
	kind: PartnerKind,
	parentId: string,
	id: string,
	reviewed: boolean,
) {
	const root = customerDocumentStorageRoot();
	if (!root) throw new NotFoundException("附件上传不可用");
	const where = reviewed
		? {
				id,
				ownerId: actor,
				kind,
				review: {
					is: { status: "approved", applicantId: actor, resultId: null },
				},
			}
		: draft(actor, kind, id);
	const claimed = await tx.partnerAttachment.updateMany({
		where,
		data: { expiresAt: null },
	});
	if (claimed.count !== 1)
		throw new ConflictException("附件已过期或不属于此申请");
	const file = await tx.partnerAttachment.findUniqueOrThrow({ where: { id } });
	await readVerifiedCustomerDocument(
		root,
		file.storageKey,
		file,
		partnerFileLimit,
	);
	if (kind === "logistics") {
		await tx.partnerAttachment.update({
			where: { id },
			data: { logisticsCompanyId: parentId, reviewId: null, expiresAt: null },
		});
	} else {
		const { name, documentType, mimeType, storageKey, byteSize, sha256 } = file;
		await tx.supplierDocument.create({
			data: {
				supplierId: parentId,
				title: name,
				name,
				documentType,
				mimeType,
				storageKey,
				byteSize,
				sha256,
			},
		});
		await tx.partnerAttachment.delete({ where: { id } });
	}
}

export async function cleanupExpiredPartnerAttachments(tx: Tx) {
	const root = customerDocumentStorageRoot();
	if (!root) return 0;
	const expired = await tx.partnerAttachment.findMany({
		where: {
			expiresAt: { lte: new Date() },
			reviewId: null,
			logisticsCompanyId: null,
		},
		select: { id: true, storageKey: true },
		orderBy: { expiresAt: "asc" },
		take: 100,
	});
	for (const file of expired) {
		const claimed = await tx.partnerAttachment.updateMany({
			where: {
				id: file.id,
				expiresAt: { lte: new Date() },
				reviewId: null,
				logisticsCompanyId: null,
			},
			data: { expiresAt: new Date(0) },
		});
		if (!claimed.count) continue;
		try {
			await deleteCustomerDocumentStorage(root, file.storageKey);
			await unlink(
				customerDocumentStoragePath(root, file.storageKey) + ".partial",
			).catch((e: NodeJS.ErrnoException) => {
				if (e.code !== "ENOENT") throw e;
			});
			await tx.partnerAttachment.deleteMany({ where: { id: file.id } });
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			await tx.partnerAttachment.deleteMany({ where: { id: file.id } });
		}
	}
	return expired.length;
}
