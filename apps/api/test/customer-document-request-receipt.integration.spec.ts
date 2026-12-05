import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { type Db, db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";

test("durable upload receipts bind actor and target and roll back duplicate request commits", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned disposable database required");
	const actor = `receipt-${randomUUID()}`;
	const other = `receipt-${randomUUID()}`;
	const grants = ["company", "customer_pool"].flatMap((resource) =>
		["read", "update"].map((action) => ({ resource, action, scope: "all" })),
	);
	await db.accessPolicy.create({
		data: { id: WORKSPACE_ID, enabled: true, version: 1 },
	});
	await db.accessRole.create({ data: { id: actor, name: actor, grants } });
	for (const userId of [actor, other]) {
		await db.user.create({
			data: {
				id: userId,
				name: "Owned receipt user",
				email: `${userId}@example.test`,
			},
		});
		await ensureWorkspaceMembership(userId);
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			data: { role: "member" },
		});
		await db.accessMember.create({ data: { userId, roleIds: [actor] } });
	}
	const company = await db.company.create({
		data: { name: "Owned upload receipt", ownerId: actor },
	});
	const second = await db.company.create({
		data: { name: "Owned other target", ownerId: actor },
	});
	const pool = await db.company.create({
		data: {
			name: "Owned pool target",
			poolState: "PUBLIC",
			poolEnteredAt: new Date(),
			poolEntryMethod: "MANUAL",
			poolPreviousOwnerId: actor,
		},
	});
	const uploads = new CustomerDocumentUploadService(db);
	const target = { companyId: company.id, folderId: null };
	const file = () => ({
		name: "owned.txt",
		contentType: "text/plain",
		byteSize: 1,
		sha256: "a".repeat(64),
		storageKey: randomUUID(),
	});
	const requestId = randomUUID();
	const original = await uploads.commit(
		actor,
		target,
		file(),
		false,
		requestId,
	);
	expect((await uploads.stopRequest(actor, target, requestId)).status).toBe(
		"COMMITTED",
	);
	const stoppedId = randomUUID();
	expect(await uploads.stopRequest(actor, target, stoppedId)).toEqual({
		status: "STOPPED",
		receipt: null,
	});
	expect((await uploads.requestStatus(actor, target, stoppedId)).status).toBe(
		"STOPPED",
	);
	await expect(
		uploads.commit(actor, target, file(), false, stoppedId),
	).rejects.toThrow();
	await expect(
		uploads.requestReceipt(actor, target, stoppedId),
	).rejects.toThrow("已停止");
	await db.accessAudit.deleteMany({
		where: { actorId: actor, action: "customer_document.upload_stopped" },
	});
	expect(await uploads.requestReceipt(actor, target, requestId)).toEqual({
		kind: "FILE",
		documents: [original],
	});
	await expect(
		uploads.commit(actor, target, file(), false, requestId),
	).rejects.toThrow();
	expect(await db.customerDocument.count()).toBe(1);
	expect(await db.accessAudit.count()).toBe(1);
	expect(
		(await uploads.requestReceipt(actor, target, requestId))?.documents[0]?.id,
	).toBe(original.id);
	await expect(
		uploads.requestReceipt(
			actor,
			{ companyId: second.id, folderId: null },
			requestId,
		),
	).rejects.toThrow("其他客户或目录");
	expect(await uploads.requestReceipt(other, target, requestId)).toBeNull();
	const otherDocument = await uploads.commit(
		other,
		target,
		file(),
		false,
		requestId,
	);
	expect(
		(await uploads.requestReceipt(other, target, requestId))?.documents[0]?.id,
	).toBe(otherDocument.id);
	expect(otherDocument.id).not.toBe(original.id);
	expect(await uploads.requestReceipt(actor, target, randomUUID())).toBeNull();
	await expect(
		uploads.requestReceipt(actor, target, "invalid"),
	).rejects.toThrow("标识无效");
	const folderRequest = randomUUID();
	const folderFiles = ["folder/a.txt", "folder/nested/b.txt"].map(
		(relativePath) => ({ ...file(), relativePath }),
	);
	const folderTarget = { companyId: pool.id, folderId: null };
	const documents = await uploads.commitFolder(
		actor,
		folderTarget,
		folderFiles,
		true,
		folderRequest,
	);
	expect(
		await uploads.requestReceipt(actor, folderTarget, folderRequest, true),
	).toEqual({ kind: "FOLDER", documents });
	const directoryCount = await db.customerDocumentFolder.count();
	await expect(
		uploads.commitFolder(
			actor,
			folderTarget,
			folderFiles.map((entry) => ({ ...entry, storageKey: randomUUID() })),
			true,
			folderRequest,
		),
	).rejects.toThrow();
	expect(await db.customerDocumentFolder.count()).toBe(directoryCount);
	expect(await db.customerDocument.count()).toBe(4);
	expect(await db.accessAudit.count()).toBe(3);
	await db.accessRole.update({
		where: { id: actor },
		data: { grants: grants.filter((grant) => grant.action !== "update") },
	});
	await expect(
		uploads.requestReceipt(actor, target, requestId),
	).rejects.toThrow();
	await expect(
		uploads.requestReceipt(actor, folderTarget, folderRequest, true),
	).rejects.toThrow();
	await db.accessRole.update({ where: { id: actor }, data: { grants } });
	await db.customerDocument.update({
		where: { id: original.id },
		data: { name: "changed.txt", version: { increment: 1 } },
	});
	await expect(
		uploads.requestReceipt(actor, target, requestId),
	).rejects.toThrow("已变更");
	expect(await db.customerDocument.count()).toBe(4);
	for (const winner of ["STOPPED", "COMMITTED"] as const) {
		const competingId = randomUUID();
		const signal = () => {
			let resolve!: () => void;
			const promise = new Promise<void>((done) => {
				resolve = done;
			});
			return { promise, resolve };
		};
		const uploadReady = signal();
		const stopReady = signal();
		const uploadRelease = signal();
		const stopRelease = signal();
		const competitor = (
			ready: ReturnType<typeof signal>,
			release: ReturnType<typeof signal>,
		) => {
			let entered = false;
			return new CustomerDocumentUploadService(
				db.$extends({
					query: {
						async $allOperations({ operation, args, query }) {
							if (operation === "$executeRaw" && !entered) {
								entered = true;
								ready.resolve();
								await release.promise;
							}
							return query(args);
						},
					},
				}) as unknown as Db,
			);
		};
		const uploading = competitor(uploadReady, uploadRelease);
		const stopping = competitor(stopReady, stopRelease);
		const beforeCount = await db.customerDocument.count();
		const uploadResult = uploading
			.commit(actor, target, file(), false, competingId)
			.then(
				(document) => ({ document, rejected: false }),
				() => ({ document: null, rejected: true }),
			);
		const stopResult = stopping.stopRequest(actor, target, competingId);
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			await Promise.race([
				Promise.all([uploadReady.promise, stopReady.promise]),
				new Promise<never>((_, reject) => {
					timer = setTimeout(
						() => reject(Error("Transaction barrier not reached")),
						2000,
					);
				}),
			]);
			if (timer) clearTimeout(timer);
			if (winner === "STOPPED") {
				stopRelease.resolve();
				expect((await stopResult).status).toBe("STOPPED");
				uploadRelease.resolve();
				expect((await uploadResult).rejected).toBe(true);
			} else {
				uploadRelease.resolve();
				const uploaded = await uploadResult;
				expect(uploaded.rejected).toBe(false);
				stopRelease.resolve();
				const stopped = await stopResult;
				expect(stopped.status).toBe("COMMITTED");
				expect(stopped.receipt?.documents[0]?.id).toBe(uploaded.document?.id);
			}
			expect(
				(await uploads.requestStatus(actor, target, competingId)).status,
			).toBe(winner);
			expect(await db.customerDocument.count()).toBe(
				beforeCount + (winner === "COMMITTED" ? 1 : 0),
			);
		} finally {
			if (timer) clearTimeout(timer);
			uploadRelease.resolve();
			stopRelease.resolve();
			await Promise.allSettled([uploadResult, stopResult]);
		}
	}
}, 120000);
