import { createHash } from "node:crypto";
import type { Prisma } from "@crm/db";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { z } from "zod";

const id = z.string().min(1).max(100);
const receipt = z.object({
	companyId: id,
	folderId: id.nullable(),
	publicPool: z.boolean(),
	kind: z.enum(["FILE", "FOLDER"]),
	documents: z
		.array(
			z.object({
				id,
				name: z.string().min(1).max(255),
				version: z.number().int().positive(),
				folderId: id.nullable(),
				relativePath: z.string().min(1).optional(),
			}),
		)
		.min(1)
		.max(200),
});

export async function customerDocumentRequestStopped(
	tx: Prisma.TransactionClient,
	userId: string,
	requestId: string,
	target: { companyId: string; folderId: string | null },
	publicPool: boolean,
) {
	const audit = await tx.accessAudit.findUnique({
		where: { id: customerDocumentRequestAuditId(userId, requestId) },
		select: { actorId: true, action: true, after: true },
	});
	if (audit?.action !== "customer_document.upload_stopped") return false;
	const binding = z
		.object({ companyId: id, folderId: id.nullable(), publicPool: z.boolean() })
		.safeParse(audit.after);
	if (
		!binding.success ||
		audit.actorId !== userId ||
		binding.data.companyId !== target.companyId ||
		binding.data.folderId !== target.folderId ||
		binding.data.publicPool !== publicPool
	)
		throw new ConflictException("上传请求不能用于其他客户或目录");
	return true;
}

export function customerDocumentRequestAuditId(
	userId: string,
	requestId: string,
) {
	const parsed = z.uuidv4().safeParse(requestId);
	if (!parsed.success) throw new BadRequestException("上传请求标识无效");
	return `document-upload-${createHash("sha256")
		.update(JSON.stringify([userId, parsed.data.toLowerCase()]))
		.digest("hex")}`;
}

export async function customerDocumentRequestSnapshot(
	tx: Prisma.TransactionClient,
	companyId: string,
	folderId: string | null,
	publicPool: boolean,
	kind: "FILE" | "FOLDER",
	documents: Array<{
		id: string;
		name: string;
		version: number;
		relativePath?: string;
	}>,
) {
	const stored = await tx.customerDocument.findMany({
		where: { id: { in: documents.map((document) => document.id) }, companyId },
		select: { id: true, folderId: true },
	});
	const folders = new Map(
		stored.map((document) => [document.id, document.folderId]),
	);
	if (stored.length !== documents.length)
		throw new ConflictException("上传回执记录不完整");
	return receipt.parse({
		companyId,
		folderId,
		publicPool,
		kind,
		documents: documents.map((document) => ({
			...document,
			folderId: folders.get(document.id),
		})),
	});
}

export async function findCustomerDocumentRequestReceipt(
	tx: Prisma.TransactionClient,
	userId: string,
	requestId: string,
	target: { companyId: string; folderId: string | null },
	publicPool: boolean,
) {
	const audit = await tx.accessAudit.findUnique({
		where: { id: customerDocumentRequestAuditId(userId, requestId) },
		select: { actorId: true, action: true, after: true },
	});
	if (!audit) return null;
	if (audit.action === "customer_document.upload_stopped") {
		await customerDocumentRequestStopped(
			tx,
			userId,
			requestId,
			target,
			publicPool,
		);
		throw new ConflictException("上传请求已停止，请重新选择文件");
	}
	const raw =
		audit.after &&
		typeof audit.after === "object" &&
		!Array.isArray(audit.after)
			? audit.after.uploadReceipt
			: null;
	const parsed = receipt.safeParse(raw);
	if (
		!parsed.success ||
		audit.actorId !== userId ||
		audit.action !==
			(parsed.data.kind === "FILE"
				? "customer_document.upload"
				: "customer_document.upload_folder")
	)
		throw new ConflictException("上传回执无效，请检查文档");
	const saved = parsed.data;
	if (
		saved.companyId !== target.companyId ||
		saved.folderId !== target.folderId ||
		saved.publicPool !== publicPool
	)
		throw new ConflictException("上传请求不能用于其他客户或目录");
	const existing = await tx.customerDocument.findMany({
		where: {
			companyId: target.companyId,
			uploadedById: userId,
			status: "READY",
			deletedAt: null,
			OR: saved.documents.map(({ id, version, folderId, name }) => ({
				id,
				version,
				folderId,
				name,
			})),
		},
		select: { id: true },
	});
	if (
		existing.length !== saved.documents.length ||
		new Set(saved.documents.map((document) => document.id)).size !==
			saved.documents.length
	)
		throw new ConflictException("原上传文档已变更，请刷新检查");
	return {
		kind: saved.kind,
		documents: saved.documents.map(({ id, name, version, relativePath }) => ({
			id,
			name,
			version,
			...(relativePath === undefined ? {} : { relativePath }),
		})),
	};
}
