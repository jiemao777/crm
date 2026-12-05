import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, Prisma } from "@crm/db";
import { AccessService } from "../../src/access/access.service";
import {
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
	writeCustomerDocument,
} from "../../src/companies/customer-document-storage";
import { CustomerDocumentUploadService } from "../../src/companies/customer-document-upload.service";
import { CustomerDocumentsService } from "../../src/companies/customer-documents.service";
import { CustomerSchedulesService } from "../../src/companies/customer-schedules.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./owned-mail-database";

export async function verifyCustomerScheduleAttachmentStorage(actor: string) {
	const database = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	await verifyAttachmentParentDeletion(actor, "PENDING");
	await verifyAttachmentParentDeletion(actor, "READY");
	await verifyAttachmentParentDeletion(actor, "READY", true);
	const role = await db.accessRole.findUniqueOrThrow({
		where: { id: actor },
		select: { grants: true },
	});
	const root = await mkdtemp(join(tmpdir(), "crm-schedule-storage-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	const upload = new CustomerDocumentUploadService(db);
	const documents = new CustomerDocumentsService(db);
	const schedules = new CustomerSchedulesService(db);
	let documentId: string | undefined;
	let scheduleId: string | undefined;
	let storageKey: string | undefined;
	const grants = [
		{ resource: "company", action: "read", scope: "own" },
		{ resource: "company", action: "update", scope: "own" },
		{ resource: "company", action: "download", scope: "own" },
		{ resource: "followup", action: "create", scope: "own" },
	];
	try {
		await db.accessRole.update({ where: { id: actor }, data: { grants } });
		await expect(
			new AccessService(db).requestContext(actor, "companies.delete", true),
		).rejects.toThrow();
		expect(await db.company.count({ where: { id: actor } })).toBe(1);
		await upload.authorize(actor, { companyId: actor });
		const bytes = Buffer.from([0, 1, 2, 255, 13, 10]);
		const stored = await writeCustomerDocument(root, bytes, 1024);
		storageKey = stored.storageKey;
		const document = await upload.commit(
			actor,
			{ companyId: actor },
			{
				...stored,
				name: "isolated-schedule.bin",
				contentType: "application/octet-stream",
			},
		);
		documentId = document.id;
		const schedule = await schedules.create(actor, {
			companyId: actor,
			requestId: randomUUID(),
			title: "Isolated attachment storage",
			description: null,
			startsAt: "2030-01-01T10:00:00Z",
			endsAt: "2030-01-01T11:00:00Z",
			isAllDay: false,
			timezone: "UTC",
			participantIds: [actor],
			documentIds: [document.id],
		});
		scheduleId = schedule.id;
		expect(
			(
				await schedules.detail(actor, { companyId: actor, scheduleId })
			).attachments.map((row) => row.id),
		).toEqual([document.id]);
		const readable = await documents.documentForOperation(
			actor,
			{ companyId: actor, documentId },
			"download",
		);
		expect(
			await readVerifiedCustomerDocument(
				root,
				readable.storageKey,
				readable,
				1024,
			),
		).toEqual(bytes);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: grants.filter(
					(grant) => grant.action !== "download" && grant.action !== "update",
				),
			},
		});
		await expect(
			documents.documentForOperation(
				actor,
				{ companyId: actor, documentId },
				"download",
			),
		).rejects.toThrow("没有客户读取或文档操作权限");
		await expect(upload.authorize(actor, { companyId: actor })).rejects.toThrow(
			"没有客户读取或文档操作权限",
		);
		await expect(
			upload.commit(
				actor,
				{ companyId: actor },
				{
					...stored,
					name: "revoked.bin",
					contentType: "application/octet-stream",
				},
			),
		).rejects.toThrow("没有客户读取或文档操作权限");
		expect(
			await db.customerDocument.count({
				where: { companyId: actor, storageKey },
			}),
		).toBe(1);
		expect(
			(await schedules.detail(actor, { companyId: actor, scheduleId }))
				.attachments,
		).toHaveLength(1);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		await expect(
			schedules.detail(actor, { companyId: actor, scheduleId }),
		).rejects.toThrow();
	} finally {
		if (scheduleId)
			await db.customerSchedule.deleteMany({ where: { id: scheduleId } });
		if (documentId)
			await db.customerDocument.deleteMany({ where: { id: documentId } });
		await db.accessAudit.deleteMany({
			where: {
				targetId: {
					in: [scheduleId, documentId].filter((id): id is string => !!id),
				},
			},
		});
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants ?? Prisma.JsonNull },
		});
		if (storageKey) await deleteCustomerDocumentStorage(root, storageKey);
		expect(await readdir(root)).toEqual([]);
		await rmdir(root);
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
	}
}

async function verifyAttachmentParentDeletion(
	actor: string,
	status: "PENDING" | "READY",
	foldered = false,
) {
	const companyId = randomUUID();
	const documentId = randomUUID();
	const scheduleId = randomUUID();
	const folderId = randomUUID();
	const parentFolderId = randomUUID();
	try {
		await db.$transaction(async (tx) => {
			await tx.company.create({
				data: { id: companyId, name: "Isolated attachment cascade" },
			});
			if (foldered) {
				await tx.customerDocumentFolder.create({
					data: { id: parentFolderId, companyId, name: "Fixture root" },
				});
				await tx.customerDocumentFolder.create({
					data: {
						id: folderId,
						companyId,
						parentId: parentFolderId,
						name: "Fixture child",
					},
				});
			}
			await tx.customerDocument.create({
				data: {
					id: documentId,
					companyId,
					status,
					folderId: foldered ? folderId : null,
					name: "cascade-fixture.bin",
					contentType: "application/octet-stream",
					byteSize: 0n,
					sha256: "0".repeat(64),
					storageKey: `cascade-fixture-${documentId}`,
					uploadedById: actor,
				},
			});
			await tx.customerSchedule.create({
				data: {
					id: scheduleId,
					companyId,
					createdById: actor,
					requestId: randomUUID(),
					inputHash: "cascade-fixture",
					title: "Isolated attachment cascade",
					startsAt: new Date("2030-01-01T10:00:00Z"),
					endsAt: new Date("2030-01-01T11:00:00Z"),
					isAllDay: false,
					timezone: "UTC",
				},
			});
			await tx.customerScheduleAttachment.create({
				data: { companyId, scheduleId, documentId },
			});
		});
		await db.company.delete({ where: { id: companyId } });
		if (foldered)
			expect(
				await db.customerDocumentFolder.count({ where: { companyId } }),
			).toBe(0);
		expect(await db.customerSchedule.count({ where: { id: scheduleId } })).toBe(
			0,
		);
		expect(
			await db.customerScheduleAttachment.count({ where: { scheduleId } }),
		).toBe(0);
		expect(
			(
				await db.customerDocument.findUniqueOrThrow({
					where: { id: documentId },
				})
			).companyId,
		).toBeNull();
	} finally {
		await db.customerSchedule.deleteMany({ where: { id: scheduleId } });
		await db.customerDocument.deleteMany({ where: { id: documentId } });
		await db.company.deleteMany({ where: { id: companyId } });
	}
}
