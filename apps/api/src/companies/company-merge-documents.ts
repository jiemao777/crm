import { randomUUID } from "node:crypto";
import type { Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";

export async function migrateCompanyDocuments(
	tx: Prisma.TransactionClient,
	keepId: string,
	mergeId: string,
) {
	const archive = await tx.salesOrderDocumentGeneration.findFirst({
		where: { companyId: mergeId, number: { not: null } },
		select: { id: true },
	});
	if (archive)
		throw new ConflictException(
			"该客户有已归档的出运或销售单证，请选其作为保留客户",
		);
	const folders = await tx.customerDocumentFolder.findMany({
		where: { companyId: mergeId },
	});
	const targetRoots = await tx.customerDocumentFolder.findMany({
		where: { companyId: keepId, parentId: null },
		select: { name: true },
	});
	if (
		folders.some(
			(folder) =>
				folder.parentId === null &&
				targetRoots.some((target) => target.name === folder.name),
		)
	)
		throw new ConflictException(
			"两个客户存在同名文档根目录，请调整目录名称后重新合并",
		);
	const documents = await tx.customerDocument.findMany({
		where: { companyId: mergeId },
		select: { id: true, folderId: true },
	});
	const attachments = await tx.customerScheduleAttachment.findMany({
		where: { companyId: mergeId },
	});
	const edits = await tx.customerScheduleOccurrenceEdit.findMany({
		where: { companyId: mergeId },
	});
	await tx.customerScheduleAttachment.deleteMany({
		where: { companyId: mergeId },
	});
	await tx.customerScheduleOccurrenceEdit.deleteMany({
		where: { companyId: mergeId },
	});
	await tx.customerDocument.updateMany({
		where: { companyId: mergeId },
		data: { folderId: null },
	});
	const token = randomUUID();
	for (const [index, folder] of folders.entries())
		await tx.customerDocumentFolder.update({
			where: { id: folder.id },
			data: { name: `merge-${token}-${index}` },
		});
	await tx.customerDocumentFolder.updateMany({
		where: { companyId: mergeId },
		data: { parentId: null },
	});
	await tx.customerDocumentFolder.updateMany({
		where: { companyId: mergeId },
		data: { companyId: keepId, version: { increment: 1 } },
	});
	for (const folder of folders)
		await tx.customerDocumentFolder.update({
			where: { id: folder.id },
			data: { parentId: folder.parentId, name: folder.name },
		});
	await tx.customerDocument.updateMany({
		where: { companyId: mergeId },
		data: { companyId: keepId, version: { increment: 1 } },
	});
	for (const document of documents.filter((entry) => entry.folderId !== null))
		await tx.customerDocument.update({
			where: { id: document.id },
			data: { folderId: document.folderId },
		});
	await tx.customerSchedule.updateMany({
		where: { companyId: mergeId },
		data: { companyId: keepId, version: { increment: 1 } },
	});
	if (edits.length)
		await tx.customerScheduleOccurrenceEdit.createMany({
			data: edits.map((edit) => ({ ...edit, companyId: keepId })),
		});
	if (attachments.length)
		await tx.customerScheduleAttachment.createMany({
			data: attachments.map((attachment) => ({
				...attachment,
				companyId: keepId,
			})),
		});
}
