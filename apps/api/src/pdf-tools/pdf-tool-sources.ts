import { createHash } from "node:crypto";
import { readableMailMessages } from "@crm/db/mail-access";
import type { Db, Prisma } from "@crm/db";
import type { PdfToolAttachmentKind } from "@crm/db/pdf-tools-contracts";
import { HttpException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireCustomerDocumentAccess } from "../companies/customer-document-access";
import { requireNumberedArchiveAccess } from "../companies/customer-document-order-archive";
import { persistUploadedCustomerDocument } from "../companies/customer-document-persistence";
import {
	addPaymentDocument,
	paymentRequestReadScope,
} from "../payment-requests/payment-requests.service";
import { requireSupplierDocumentAccess } from "../suppliers/suppliers.service";
import { PdfToolFailure, type StoredPdf } from "./pdf-tool-storage";

type Tx = Prisma.TransactionClient;
type Source = {
	sourceLabel: string;
	name: string;
	storageKey: string;
	byteSize: bigint;
	sha256: string;
} & (
	| {
			kind: "customerDocument";
			companyId: string;
			folderId: string | null;
			publicPool: boolean;
	  }
	| { kind: "supplierDocument"; supplierId: string; documentType: string }
	| { kind: "paymentRequestDocument"; paymentRequestId: string }
);
async function permitted<T>(operation: () => Promise<T>) {
	try {
		return await operation();
	} catch (error) {
		if (
			error instanceof HttpException &&
			[403, 404, 409].includes(error.getStatus())
		)
			throw new PdfToolFailure("SOURCE_FORBIDDEN");
		throw error;
	}
}
export async function pdfSource(
	tx: Tx,
	userId: string,
	kind: PdfToolAttachmentKind,
	id: string,
	action: "download" | "update" = "download",
): Promise<Source> {
	if (kind === "customerDocument") {
		const row = await tx.customerDocument.findFirst({
			where: { id, status: "READY", deletedAt: null },
			select: {
				company: { select: { id: true, name: true, poolState: true } },
				folderId: true,
				name: true,
				storageKey: true,
				byteSize: true,
				sha256: true,
			},
		});
		if (!row?.company) throw new PdfToolFailure("SOURCE_GONE");
		const companyId = row.company.id;
		const publicPool = row.company.poolState === "PUBLIC";
		await permitted(async () => {
			await requireCustomerDocumentAccess(
				tx as Db,
				userId,
				companyId,
				action,
				publicPool,
			);
			await requireNumberedArchiveAccess(tx, userId, id, companyId);
		});
		return {
			...row,
			kind,
			companyId,
			publicPool,
			sourceLabel: row.company.name,
		};
	}
	if (kind === "supplierDocument") {
		const row = await tx.supplierDocument.findUnique({
			where: { id },
			include: { supplier: { select: { name: true } } },
		});
		if (!row) throw new PdfToolFailure("SOURCE_GONE");
		await permitted(() =>
			requireSupplierDocumentAccess(tx, userId, row.supplierId, action),
		);
		return { ...row, kind, sourceLabel: row.supplier.name };
	}
	const row = await tx.paymentRequestDocument.findUnique({ where: { id } });
	if (!row) throw new PdfToolFailure("SOURCE_GONE");
	const scope = await permitted(async () =>
		paymentRequestReadScope(await AccessService.effective(tx, userId)),
	);
	const request = await tx.paymentRequest.findFirst({
		where: { AND: [{ id: row.paymentRequestId }, scope] },
		select: { requestNumber: true },
	});
	if (!request) throw new PdfToolFailure("SOURCE_FORBIDDEN");
	return { ...row, kind, sourceLabel: request.requestNumber };
}

export async function mailPdfSource(tx: Tx, userId: string, id: string) {
	const row = await tx.emailAttachment.findFirst({
		where: {
			id,
			message: { deletedAt: null, ...readableMailMessages(userId) },
		},
		select: {
			filename: true,
			size: true,
			content: true,
			message: { select: { subject: true } },
		},
	});
	if (!row) throw new PdfToolFailure("SOURCE_FORBIDDEN");
	if (!row.content || (row.size !== null && row.content.length !== row.size))
		throw new PdfToolFailure("SOURCE_GONE");
	return {
		kind: "emailAttachment" as const,
		name: row.filename,
		sourceLabel:
			(row.message.subject?.trim() || "无主题") + " · " + row.filename,
		bytes: row.content,
		sha256: createHash("sha256").update(row.content).digest("hex"),
	};
}

function editedName(original: string, siblings: { name: string }[]) {
	const existing = new Set(siblings.map((d) => d.name.toLowerCase()));
	const base = original.replace(/\.pdf$/i, "");
	for (let n = 1; ; n++) {
		const suffix = "（已编辑）" + (n === 1 ? "" : "（" + n + "）") + ".pdf";
		const name = base.slice(0, 255 - suffix.length) + suffix;
		if (!existing.has(name.toLowerCase())) return name;
	}
}
export async function savePdfAttachment(
	tx: Tx,
	userId: string,
	source: Source,
	file: StoredPdf,
) {
	const contentType = "application/pdf";
	const select = { name: true };
	if (source.kind === "customerDocument") {
		const { companyId, folderId, publicPool } = source;
		const name = editedName(
			source.name,
			await tx.customerDocument.findMany({
				where: { companyId, folderId, deletedAt: null, status: "READY" },
				select,
			}),
		);
		const document = await persistUploadedCustomerDocument(tx, {
			...file,
			name,
			contentType,
			companyId,
			folderId,
			uploadedById: userId,
		});
		await tx.accessAudit.create({
			data: {
				actorId: userId,
				action: "customer_document.upload",
				targetId: document.id,
				after: {
					companyId,
					folderId,
					publicPool,
					byteSize: file.byteSize,
					version: document.version,
				},
			},
		});
		return { id: document.id, name };
	}
	if (source.kind === "supplierDocument") {
		const { supplierId, documentType } = source;
		const name = editedName(
			source.name,
			await tx.supplierDocument.findMany({ where: { supplierId }, select }),
		);
		const document = await tx.supplierDocument.create({
			data: {
				...file,
				supplierId,
				name,
				title: name,
				documentType,
				mimeType: contentType,
			},
			select: { id: true, name: true },
		});
		await tx.accessAudit.create({
			data: {
				actorId: userId,
				targetId: supplierId,
				action: "supplier.document.add",
				after: { documentId: document.id, name },
			},
		});
		return document;
	}
	const { paymentRequestId } = source;
	const name = editedName(
		source.name,
		await tx.paymentRequestDocument.findMany({
			where: { paymentRequestId },
			select,
		}),
	);
	return permitted(() =>
		addPaymentDocument(tx, userId, paymentRequestId, {
			...file,
			name,
			contentType,
		}),
	);
}
