import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Db, db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { customerDocumentStoragePath } from "../src/companies/customer-document-storage";
import { CustomerExportService } from "../src/companies/customer-export.service";
import { CustomerExportArtifactService } from "../src/companies/customer-export-artifact.service";
import { CustomerExportJobsService } from "../src/companies/customer-export-jobs.service";
import { CustomerExportLeaseService } from "../src/companies/customer-export-lease.service";
import { writeCustomerExport } from "../src/companies/customer-export-storage";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const database = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

test("verified export completion and download authorize actual historical contacts rather than current replacements", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-export-artifact-"));
	const actor = `export-artifact-${randomUUID()}`;
	const rollback = new Error("rollback artifact fixture");
	try {
		try {
			await db.$transaction(
				async (tx) => {
					await tx.organization.upsert({
						where: { id: WORKSPACE_ID },
						create: {
							id: WORKSPACE_ID,
							name: actor,
							slug: actor,
							createdAt: new Date(),
						},
						update: {},
					});
					await tx.user.create({
						data: { id: actor, name: actor, email: `${actor}@example.invalid` },
					});
					await tx.member.create({
						data: {
							id: actor,
							userId: actor,
							organizationId: WORKSPACE_ID,
							role: "member",
							createdAt: new Date(),
						},
					});
					await tx.accessPolicy.upsert({
						where: { id: WORKSPACE_ID },
						create: { id: WORKSPACE_ID, enabled: true },
						update: { enabled: true },
					});
					await tx.accessRole.create({
						data: {
							id: actor,
							name: actor,
							grants: ["company", "contact"].flatMap((resource) =>
								["read", "export"].map((action) => ({
									resource,
									action,
									scope: "own",
								})),
							),
						},
					});
					await tx.accessMember.create({
						data: { userId: actor, roleIds: [actor] },
					});
					await tx.company.create({
						data: { id: actor, name: "Customer", ownerId: actor },
					});
					for (const suffix of ["old", "new"])
						await tx.contact.create({
							data: {
								id: `${actor}-${suffix}`,
								firstName: suffix,
								email: `${suffix}@example.invalid`,
								ownerId: actor,
								companyId: actor,
							},
						});
					await tx.company.update({
						where: { id: actor },
						data: { primaryContactId: `${actor}-old` },
					});
					const scoped = {
						$transaction: async (
							callback: (value: typeof tx) => Promise<unknown>,
						) => callback(tx),
						customerExportJob: tx.customerExportJob,
					} as unknown as Db;
					const jobs = new CustomerExportJobsService(scoped);
					const leases = new CustomerExportLeaseService(scoped);
					const artifacts = new CustomerExportArtifactService(scoped);
					const job = await jobs.start(actor, {
						requestId: "artifact",
						name: "Artifact",
						ids: [actor],
						columns: ["name", "primaryContactEmail"],
					});
					const lease = await leases.claim(job.id);
					if (!lease) throw new Error("Export lease missing");
					const rendered = await new CustomerExportService(scoped).render(
						actor,
						{ ids: [actor], columns: ["name", "primaryContactEmail"] },
					);
					async function* batches() {
						yield rendered;
					}
					const stored = await writeCustomerExport(root, batches(), 1);
					expect(
						await artifacts.complete(root, job.id, "wrong-token", stored),
					).toBe(false);
					await expect(
						artifacts.complete(root, job.id, lease.leaseToken, stored),
					).rejects.toThrow("尚未完整生成");
					expect(
						await leases.recordBatch(
							job.id,
							lease.leaseToken,
							rendered.sources.map((source, ordinal) => ({
								...source,
								ordinal,
							})),
						),
					).toBe(true);
					await tx.company.update({
						where: { id: actor },
						data: { primaryContactId: `${actor}-new` },
					});
					await tx.contact.update({
						where: { id: `${actor}-old` },
						data: { ownerId: null },
					});
					await expect(
						artifacts.complete(root, job.id, lease.leaseToken, stored),
					).rejects.toThrow("导出联系人");
					expect(
						(await tx.customerExportJob.findUnique({ where: { id: job.id } }))
							?.status,
					).toBe("RUNNING");
					await tx.contact.update({
						where: { id: `${actor}-old` },
						data: { ownerId: actor },
					});
					expect(
						await artifacts.complete(root, job.id, lease.leaseToken, stored),
					).toBe(true);
					expect(
						await artifacts.complete(root, job.id, lease.leaseToken, stored),
					).toBe(false);
					expect(
						await tx.accessAudit.count({
							where: { actorId: actor, action: "customer.export.completed" },
						}),
					).toBe(1);
					let downloads = 0;
					const consume = async (
						stream: AsyncIterable<Uint8Array>,
						size: number,
					) => {
						downloads++;
						const chunks: Uint8Array[] = [];
						for await (const chunk of stream) chunks.push(chunk);
						const bytes = Buffer.concat(chunks);
						expect(bytes.length).toBe(size);
						return bytes.toString("utf8");
					};
					expect(await artifacts.download(root, actor, job.id, consume)).toBe(
						rendered.csv,
					);
					expect(downloads).toBe(1);
					await tx.contact.update({
						where: { id: `${actor}-old` },
						data: { ownerId: null },
					});
					await expect(
						artifacts.download(root, actor, job.id, consume),
					).rejects.toThrow("导出联系人");
					expect(downloads).toBe(1);
					await tx.contact.update({
						where: { id: `${actor}-old` },
						data: { ownerId: actor },
					});
					await tx.user.update({
						where: { id: actor },
						data: { disabledAt: new Date() },
					});
					await expect(
						artifacts.download(root, actor, job.id, consume),
					).rejects.toThrow();
					await tx.user.update({
						where: { id: actor },
						data: { disabledAt: null },
					});
					await tx.company.update({
						where: { id: actor },
						data: { ownerId: null },
					});
					await expect(
						artifacts.download(root, actor, job.id, consume),
					).rejects.toThrow("导出客户");
					await tx.company.update({
						where: { id: actor },
						data: { ownerId: actor },
					});
					await writeFile(
						customerDocumentStoragePath(root, stored.storageKey),
						Buffer.alloc(stored.byteSize, 32),
					);
					await expect(
						artifacts.download(root, actor, job.id, consume),
					).rejects.toThrow("integrity");
					expect(downloads).toBe(1);
					throw rollback;
				},
				{ timeout: 30000 },
			);
		} catch (error) {
			if (error !== rollback) throw error;
		}
		expect(await db.user.count({ where: { id: actor } })).toBe(0);
		expect(
			await db.customerExportJob.count({ where: { createdById: actor } }),
		).toBe(0);
		expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(0);
	} finally {
		for (const file of await readdir(root)) await unlink(join(root, file));
		await rmdir(root);
	}
}, 35000);
