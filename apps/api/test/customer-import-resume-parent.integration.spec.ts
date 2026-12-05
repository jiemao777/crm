import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned resume database required");

test("refreshed remaining contacts retain the imported parent and check current ownership", async () => {
	try {
		await useEmptyCustomerFieldCatalog(db);
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned resume",
				slug: "owned-resume",
				createdAt: new Date(),
			},
		});
		await db.user.create({
			data: { id: "owner", name: "Owner", email: "owner@owned.test" },
		});
		await db.member.create({
			data: {
				id: "owner",
				userId: "owner",
				role: "owner",
				organizationId: WORKSPACE_ID,
				createdAt: new Date(),
			},
		});
		for (const id of ["first", "second"])
			await db.customerPoolGroup.create({
				data: {
					id,
					name: id,
					createdById: "owner",
					members: { create: { userId: "owner", addedById: "owner" } },
				},
			});
		await db.customerPoolOrganizationSettings.create({
			data: {
				id: WORKSPACE_ID,
				enabled: true,
				defaultGroupId: "first",
				activeDuplicateScope: "POOL_GROUP",
				updatedById: "owner",
			},
		});
		const access = new AccessService(db);
		const service = new CustomerImportService(db, access);
		const writer = new CustomerImportWriterService(db, access);
		const input = {
			poolGroupId: "first",
			csv: "Name,Contact,Email\nOwned resumed company,First,first@owned-resume.test\nOwned resumed company,Second,second@owned-resume.test\nOwned resumed company,Third,third@owned-resume.test\nOwned resumed company,Fourth,fourth@owned-resume.test",
			mapping: [
				{ field: "name" as const, column: 0 },
				{ field: "contactFirstName" as const, column: 1 },
				{ field: "contactEmail" as const, column: 2 },
			],
		};
		const preview = await service.preview("owner", input);
		const job = await service.start("owner", {
			...input,
			requestId: crypto.randomUUID(),
			expectedOrganizationPoolSelection: preview.organizationPoolSelection,
			expectedValidRecordNumbers: [2, 3, 4, 5],
		});
		await db.customerImportJob.update({
			where: { id: job.id },
			data: {
				status: "RUNNING",
				leaseToken: "owned-lease",
				leaseExpiresAt: new Date(Date.now() + 60000),
			},
		});
		const [root, next, third, fourth] = job.rows;
		if (!root || !next || !third || !fourth)
			throw Error("Owned four rows required");
		const imported = await writer.write(
			"owner",
			job.id,
			root.id,
			"owned-lease",
		);
		if (!imported.companyId) throw Error("Imported parent required");
		const oldRoot = await db.customerImportRow.findUniqueOrThrow({
			where: { id: root.id },
		});
		await db.customerPoolGroup.update({
			where: { id: "first" },
			data: { version: { increment: 1 } },
		});
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { version: { increment: 1 } },
		});
		await expect(
			writer.write("owner", job.id, next.id, "owned-lease"),
		).rejects.toThrow("重新预览");
		expect(
			await db.contact.count({ where: { companyId: imported.companyId } }),
		).toBe(1);
		await expect(
			service.remainingPreview("owner", {
				jobId: job.id,
				poolGroupId: "first",
			}),
		).rejects.toThrow("正在运行");
		await db.customerImportJob.update({
			where: { id: job.id },
			data: { status: "READY", leaseToken: null, leaseExpiresAt: null },
		});
		const rowsBeforePreview = await db.customerImportRow.findMany({
			where: { jobId: job.id },
			orderBy: { recordNumber: "asc" },
		});
		const refreshed = await service.remainingPreview("owner", {
			jobId: job.id,
			poolGroupId: "first",
		});
		expect(refreshed.total).toBe(3);
		expect(refreshed.valid).toBe(3);
		expect(refreshed.rows.map((row) => row.recordNumber)).toEqual([3, 4, 5]);
		expect(
			refreshed.rows.every((row) => row.data?.groupRootRecordNumber === 2),
		).toBe(true);
		expect(refreshed.previewToken).toMatch(/^[a-f0-9]{64}$/);
		expect(
			(
				await service.remainingPreview("owner", {
					jobId: job.id,
					poolGroupId: "first",
				})
			).previewToken,
		).toBe(refreshed.previewToken);
		expect(
			await db.customerImportRow.findMany({
				where: { jobId: job.id },
				orderBy: { recordNumber: "asc" },
			}),
		).toEqual(rowsBeforePreview);
		const recoveryInput = {
			jobId: job.id,
			poolGroupId: "first",
			requestId: crypto.randomUUID(),
			previewToken: refreshed.previewToken,
			expectedValidRowIds: refreshed.rows
				.filter((row) => row.data)
				.map((row) => row.rowId),
		};
		const recovered = await service.remainingApply("owner", recoveryInput);
		expect(recovered.jobId).toBe(job.id);
		expect((await service.job("owner", job.id)).status).toBe("READY");
		await db.user.update({
			where: { id: "owner" },
			data: { disabledAt: new Date() },
		});
		await expect(
			service.remainingApply("owner", recoveryInput),
		).rejects.toThrow("停用");
		await db.user.update({
			where: { id: "owner" },
			data: { disabledAt: null },
		});
		expect((await service.remainingApply("owner", recoveryInput)).jobId).toBe(
			job.id,
		);
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer.import.remaining_rebuild",
					targetId: job.id,
				},
			}),
		).toBe(1);
		await expect(
			service.remainingApply("owner", {
				...recoveryInput,
				requestId: crypto.randomUUID(),
			}),
		).rejects.toThrow("重新预览");
		await expect(
			service.remainingApply("owner", {
				...recoveryInput,
				previewToken: "0".repeat(64),
			}),
		).rejects.toThrow();
		expect(
			(await db.customerImportRow.findUniqueOrThrow({ where: { id: root.id } }))
				.data,
		).toEqual(oldRoot.data);
		await db.customerImportJob.update({
			where: { id: job.id },
			data: {
				status: "RUNNING",
				leaseToken: "owned-lease",
				leaseExpiresAt: new Date(Date.now() + 60000),
			},
		});
		const freshNext = refreshed.rows.find(
			(row) => row.recordNumber === next.recordNumber,
		)?.data;
		if (!freshNext) throw Error("Fresh second row required");
		await db.customerImportRow.update({
			where: { id: next.id },
			data: { data: { ...freshNext, industry: "Changed company content" } },
		});
		await expect(
			writer.write("owner", job.id, next.id, "owned-lease"),
		).rejects.toThrow("分组快照不一致");
		await db.customerImportRow.update({
			where: { id: next.id },
			data: { data: freshNext },
		});
		expect(
			(await writer.write("owner", job.id, next.id, "owned-lease")).companyId,
		).toBe(imported.companyId);
		expect(
			await db.company.count({ where: { name: "Owned resumed company" } }),
		).toBe(1);
		expect(
			await db.contact.count({ where: { companyId: imported.companyId } }),
		).toBe(2);
		expect(
			(await db.customerImportRow.findUniqueOrThrow({ where: { id: root.id } }))
				.data,
		).toEqual(oldRoot.data);
		await db.company.update({
			where: { id: imported.companyId },
			data: { poolGroupId: "second" },
		});
		await db.customerImportJob.update({
			where: { id: job.id },
			data: { status: "READY", leaseToken: null, leaseExpiresAt: null },
		});
		const movedPreview = await service.remainingPreview("owner", {
			jobId: job.id,
			poolGroupId: "first",
		});
		expect(movedPreview.total).toBe(2);
		expect(movedPreview.valid).toBe(0);
		expect(
			movedPreview.rows.every((row) =>
				row.errors.some((error) => error.includes("归属")),
			),
		).toBe(true);
		await db.customerImportJob.update({
			where: { id: job.id },
			data: {
				status: "RUNNING",
				leaseToken: "owned-lease",
				leaseExpiresAt: new Date(Date.now() + 60000),
			},
		});
		await expect(
			writer.write("owner", job.id, third.id, "owned-lease"),
		).rejects.toThrow("不在可操作范围");
		expect(
			(
				await db.customerImportRow.findUniqueOrThrow({
					where: { id: third.id },
				})
			).status,
		).toBe("PENDING");
		expect(
			await db.contact.count({ where: { companyId: imported.companyId } }),
		).toBe(2);
		await db.company.update({
			where: { id: imported.companyId },
			data: { poolGroupId: "first" },
		});
		await db.user.create({
			data: {
				id: "outsider",
				name: "Owned outsider",
				email: "outsider@owned.test",
			},
		});
		await db.member.create({
			data: {
				id: "outsider",
				userId: "outsider",
				role: "member",
				organizationId: WORKSPACE_ID,
				createdAt: new Date(),
			},
		});
		await db.customerFollower.create({
			data: {
				companyId: imported.companyId,
				userId: "outsider",
				grantedById: "owner",
			},
		});
		await expect(
			writer.write("owner", job.id, third.id, "owned-lease"),
		).rejects.toThrow();
		expect(
			await db.contact.count({ where: { companyId: imported.companyId } }),
		).toBe(2);
		await db.customerFollower.delete({
			where: {
				companyId_userId: { companyId: imported.companyId, userId: "outsider" },
			},
		});
		await db.customerPoolGroupMember.delete({
			where: { groupId_userId: { groupId: "first", userId: "owner" } },
		});
		await expect(
			writer.write("owner", job.id, third.id, "owned-lease"),
		).rejects.toThrow();
		expect(
			await db.contact.count({ where: { companyId: imported.companyId } }),
		).toBe(2);
		await db.customerPoolGroupMember.create({
			data: { groupId: "first", userId: "owner", addedById: "owner" },
		});
		await db.user.update({
			where: { id: "owner" },
			data: { disabledAt: new Date() },
		});
		await expect(
			writer.write("owner", job.id, third.id, "owned-lease"),
		).rejects.toThrow("停用");
		await db.user.update({
			where: { id: "owner" },
			data: { disabledAt: null },
		});
		expect(
			(await writer.write("owner", job.id, third.id, "owned-lease")).companyId,
		).toBe(imported.companyId);
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: {
				enabled: false,
				activeDuplicateScope: "COMPANY",
				version: { increment: 1 },
			},
		});
		const disabledPreview = await service.preview("owner", {
			...input,
			poolGroupId: null,
		});
		const lastData = disabledPreview.rows.find(
			(row) => row.recordNumber === fourth.recordNumber,
		)?.data;
		if (!lastData) throw Error("Current disabled selection required");
		await db.customerImportRow.update({
			where: { id: fourth.id },
			data: { data: lastData },
		});
		expect(
			(await writer.write("owner", job.id, fourth.id, "owned-lease")).companyId,
		).toBe(imported.companyId);
		expect(
			await db.company.count({ where: { name: "Owned resumed company" } }),
		).toBe(1);
		expect(
			await db.contact.count({ where: { companyId: imported.companyId } }),
		).toBe(4);
		expect(
			(
				await db.company.findUniqueOrThrow({
					where: { id: imported.companyId },
				})
			).poolGroupId,
		).toBe("first");
		expect(
			(await db.customerImportRow.findUniqueOrThrow({ where: { id: root.id } }))
				.data,
		).toEqual(oldRoot.data);
		const mixedInput = {
			csv: "Name,Contact,Email\nOwned mixed first,First,first@owned-mixed.test\nOwned mixed second,Second,second@owned-mixed.test\nOwned mixed third,Third,third@owned-mixed.test",
			mapping: input.mapping,
		};
		const mixedPreview = await service.preview("owner", mixedInput);
		const mixedJob = await service.start("owner", {
			...mixedInput,
			requestId: crypto.randomUUID(),
			expectedOrganizationPoolSelection: mixedPreview.organizationPoolSelection,
			expectedValidRecordNumbers: [2, 3, 4],
		});
		const badRow = mixedJob.rows[1];
		if (
			!badRow?.data ||
			typeof badRow.data !== "object" ||
			Array.isArray(badRow.data)
		)
			throw Error("Owned mixed data required");
		const corruptData = {
			...badRow.data,
			contact: { firstName: "Second", email: "invalid-email" },
		};
		await db.customerImportRow.update({
			where: { id: badRow.id },
			data: { data: corruptData },
		});
		const remainingMixed = await service.remainingPreview("owner", {
			jobId: mixedJob.id,
		});
		expect(remainingMixed.valid).toBe(2);
		expect(remainingMixed.total).toBe(3);
		const mixedApply = {
			jobId: mixedJob.id,
			requestId: crypto.randomUUID(),
			previewToken: remainingMixed.previewToken,
			expectedValidRowIds: remainingMixed.rows
				.filter((row) => row.valid)
				.map((row) => row.rowId),
		};
		await expect(
			service.remainingApply("owner", {
				...mixedApply,
				expectedValidRowIds: [badRow.id],
			}),
		).rejects.toThrow("可恢复记录已变化");
		expect(
			(
				await db.customerImportRow.findUniqueOrThrow({
					where: { id: badRow.id },
				})
			).status,
		).toBe("PENDING");
		expect(
			await db.accessAudit.count({
				where: {
					targetId: mixedJob.id,
					action: "customer.import.remaining_rebuild",
				},
			}),
		).toBe(0);
		await service.remainingApply("owner", mixedApply);
		const mixedResult = await service.job("owner", mixedJob.id);
		expect(
			mixedResult.rows.filter((row) => row.status === "PENDING"),
		).toHaveLength(2);
		expect(
			mixedResult.rows.filter((row) => row.status === "FAILED"),
		).toHaveLength(1);
		const failedRow = mixedResult.rows.find((row) => row.id === badRow.id);
		expect(failedRow?.data).toEqual(corruptData);
		expect(failedRow?.errors.length).toBeGreaterThan(0);
	} finally {
		await db.$disconnect();
	}
});
