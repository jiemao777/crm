import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { customerDocumentStoragePath } from "../src/companies/customer-document-storage";
import { CustomerExportService } from "../src/companies/customer-export.service";
import { CustomerExportArtifactService } from "../src/companies/customer-export-artifact.service";
import { CustomerExportJobsService } from "../src/companies/customer-export-jobs.service";
import { CustomerExportLeaseService } from "../src/companies/customer-export-lease.service";
import { CustomerExportRunnerService } from "../src/companies/customer-export-runner.service";
import { parseCustomerCsv } from "../src/companies/customer-import-csv";

test("classification exports publish two real batches, validate file integrity, and reject historical downloads and pending jobs after revocation", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned database required");
	const root = await mkdtemp(join(tmpdir(), "crm-product-export-"));
	if (dirname(resolve(root)) !== resolve(tmpdir()))
		throw Error("Owned temporary directory required");
	try {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Fixture",
				slug: "fixture",
				createdAt: new Date(),
			},
		});
		await db.user.createMany({
			data: ["actor", "other"].map((id) => ({
				id,
				name: id,
				email: `${id}@example.invalid`,
			})),
		});
		await db.member.createMany({
			data: ["actor", "other"].map((id) => ({
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			})),
		});
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		await db.accessRole.create({
			data: {
				id: "role",
				name: "Fixture role",
				grants: ["read", "export"].map((action) => ({
					resource: "company",
					action,
					scope: "all",
				})),
			},
		});
		await db.accessMember.createMany({
			data: ["actor", "other"].map((userId) => ({ userId, roleIds: ["role"] })),
		});
		const ids = Array.from({ length: 1001 }, (_, index) => `fixture-${index}`);
		await db.company.createMany({
			data: ids.map((id, index) => ({
				id,
				name: `Company ${index}`,
				ownerId: "actor",
				mainProductCategoryIds: ["32", "2/190001525", "2/190001524", "1"],
				productInterest: "independent free text",
			})),
		});
		const jobs = new CustomerExportJobsService(db);
		const artifacts = new CustomerExportArtifactService(db);
		const runner = new CustomerExportRunnerService(
			db,
			new CustomerExportLeaseService(db),
			new CustomerExportService(db),
			artifacts,
		);
		const request = {
			requestId: crypto.randomUUID(),
			name: "Fixture products",
			ids: [...ids].reverse(),
			columns: ["name", "mainProducts", "productInterest"] as const,
		};
		const job = await jobs.start("actor", {
			...request,
			columns: [...request.columns],
		});
		expect(
			(await jobs.start("actor", { ...request, columns: [...request.columns] }))
				.id,
		).toBe(job.id);
		expect(await runner.run(job.id, root)).toBe("COMPLETED");
		const stored = await db.customerExportJob.findUniqueOrThrow({
			where: { id: job.id },
		});
		expect(stored.status).toBe("COMPLETED");
		expect(
			await db.accessAudit.count({
				where: { action: "customer.export.batch", actorId: "actor" },
			}),
		).toBe(2);
		expect(
			await db.accessAudit.count({
				where: { action: "customer.export.completed", actorId: "actor" },
			}),
		).toBe(1);
		let consumed = 0;
		const download = () =>
			artifacts.download(root, "actor", job.id, async (stream, size) => {
				consumed++;
				const chunks: Buffer[] = [];
				for await (const chunk of stream) chunks.push(Buffer.from(chunk));
				const bytes = Buffer.concat(chunks);
				expect(bytes.length).toBe(size);
				return bytes;
			});
		const bytes = await download();
		const csv = bytes.toString("utf8");
		expect(csv.split('"客户名称","主营产品","产品兴趣"')).toHaveLength(2);
		const parsed = parseCustomerCsv(csv);
		expect(parsed.rows).toHaveLength(1001);
		expect(parsed.rows[0]?.values).toEqual([
			"Company 1000",
			"过剩库存\n食品及饮料 / 豆制品\n食品及饮料 / 豆制品\n农业",
			"independent free text",
		]);
		expect(parsed.rows[1000]?.values[0]).toBe("Company 0");
		expect(csv).not.toContain("190001524");
		await expect(
			artifacts.download(root, "other", job.id, async () => {
				throw Error("Must not consume");
			}),
		).rejects.toThrow("不存在");
		if (!stored.resultStorageKey) throw Error("Published storage key required");
		const file = customerDocumentStoragePath(root, stored.resultStorageKey);
		await writeFile(file, Buffer.concat([bytes, Buffer.from("tampered")]));
		await expect(download()).rejects.toThrow();
		expect(consumed).toBe(1);
		await writeFile(file, bytes);
		const pending = await jobs.start("actor", {
			requestId: crypto.randomUUID(),
			name: "Revoked fixture",
			ids: [ids[0]!],
			columns: ["mainProducts"],
		});
		await db.accessRole.update({
			where: { id: "role" },
			data: { grants: [{ resource: "company", action: "read", scope: "all" }] },
		});
		await expect(download()).rejects.toThrow("权限");
		expect(consumed).toBe(1);
		expect(await runner.run(pending.id, root)).toBe("FAILED");
		const denied = await db.customerExportJob.findUniqueOrThrow({
			where: { id: pending.id },
		});
		expect(denied.failureCode).toBe("ACCESS_DENIED");
		expect(denied.resultStorageKey).toBeNull();
		expect(await readdir(root)).toHaveLength(1);
	} finally {
		await db.$disconnect();
		for (const name of await readdir(root))
			await unlink(customerDocumentStoragePath(root, name));
		await rmdir(root);
		await expect(readdir(root)).rejects.toThrow();
	}
}, 60000);
