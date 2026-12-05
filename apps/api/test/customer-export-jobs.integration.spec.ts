import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { type Db, db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerExportJobsService } from "../src/companies/customer-export-jobs.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const database = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

test("queued exports retain order, retry once, isolate owners and permit cancellation after export revocation", async () => {
	const actor = `export-jobs-${randomUUID()}`;
	const other = `${actor}-other`;
	const rollback = new Error("rollback export jobs fixture");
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
				for (const id of [actor, other]) {
					await tx.user.create({
						data: { id, name: id, email: `${id}@example.invalid` },
					});
					await tx.member.create({
						data: {
							id,
							userId: id,
							organizationId: WORKSPACE_ID,
							role: "member",
							createdAt: new Date(),
						},
					});
					await tx.accessRole.create({
						data: {
							id,
							name: id,
							grants: [
								{ resource: "company", action: "read", scope: "all" },
								{ resource: "company", action: "export", scope: "own" },
							],
						},
					});
					await tx.accessMember.create({ data: { userId: id, roleIds: [id] } });
				}
				await tx.accessPolicy.upsert({
					where: { id: WORKSPACE_ID },
					create: { id: WORKSPACE_ID, enabled: true },
					update: { enabled: true },
				});
				await tx.company.createMany({
					data: [
						{ id: actor, name: "First", ownerId: actor },
						{ id: `${actor}-second`, name: "Second", ownerId: actor },
						{ id: other, name: "Other", ownerId: other },
					],
				});
				const scoped = {
					$transaction: async (
						callback: (value: typeof tx) => Promise<unknown>,
					) => callback(tx),
				} as unknown as Db;
				const service = new CustomerExportJobsService(scoped);
				const input = {
					requestId: "fixture",
					name: "Export fixture",
					ids: [`${actor}-second`, actor],
				};
				const job = await service.start(actor, input);
				expect(job.status).toBe("QUEUED");
				expect(job.total).toBe(2);
				expect(
					await tx.customerExportJobItem.findMany({
						where: { jobId: job.id },
						orderBy: { ordinal: "asc" },
						select: { companyId: true, ordinal: true },
					}),
				).toEqual([
					{ companyId: `${actor}-second`, ordinal: 0 },
					{ companyId: actor, ordinal: 1 },
				]);
				expect((await service.start(actor, input)).id).toBe(job.id);
				expect(
					await tx.accessAudit.count({
						where: { actorId: actor, action: "customer.export.queue" },
					}),
				).toBe(1);
				await expect(
					service.start(actor, { ...input, name: "Changed" }),
				).rejects.toThrow("请求编号已用于不同");
				await expect(
					service.start(actor, {
						...input,
						requestId: "forbidden",
						ids: [actor, other],
					}),
				).rejects.toThrow("无读取／导出权限");
				await expect(
					service.start(actor, {
						...input,
						requestId: "contact",
						columns: ["primaryContactEmail"],
					}),
				).rejects.toThrow();
				expect(
					await tx.customerExportJob.count({ where: { createdById: actor } }),
				).toBe(1);
				expect(await service.history(actor, { page: 1, limit: 25 })).toEqual({
					rows: [{ ...job, operator: actor }],
					total: 1,
				});
				expect(await service.history(other, { page: 1, limit: 25 })).toEqual({
					rows: [],
					total: 0,
				});
				await expect(service.job(other, { jobId: job.id })).rejects.toThrow(
					"不存在",
				);
				await expect(service.cancel(other, { jobId: job.id })).rejects.toThrow(
					"不存在",
				);
				await tx.customerExportJob.update({
					where: { id: job.id },
					data: {
						status: "RUNNING",
						leaseToken: "fixture-worker",
						leaseExpiresAt: new Date(Date.now() + 60000),
						attempts: 1,
					},
				});
				await tx.accessRole.update({
					where: { id: actor },
					data: {
						grants: [{ resource: "company", action: "read", scope: "all" }],
					},
				});
				await expect(service.job(actor, { jobId: job.id })).rejects.toThrow();
				const canceled = await service.cancel(actor, { jobId: job.id });
				expect(canceled.status).toBe("CANCELED");
				expect((await service.cancel(actor, { jobId: job.id })).id).toBe(
					job.id,
				);
				expect(
					await tx.accessAudit.count({
						where: { actorId: actor, action: "customer.export.cancel" },
					}),
				).toBe(1);
				expect(
					await tx.customerExportJob.findUnique({
						where: { id: job.id },
						select: { leaseToken: true, leaseExpiresAt: true },
					}),
				).toEqual({ leaseToken: null, leaseExpiresAt: null });
				expect(
					(
						await tx.customerExportJob.updateMany({
							where: {
								id: job.id,
								status: "RUNNING",
								leaseToken: "fixture-worker",
							},
							data: {
								status: "FAILED",
								leaseToken: null,
								leaseExpiresAt: null,
								failureCode: "STALE_WORKER",
							},
						})
					).count,
				).toBe(0);
				throw rollback;
			},
			{ timeout: 30000 },
		);
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(await db.user.count({ where: { id: { in: [actor, other] } } })).toBe(
		0,
	);
	expect(
		await db.customerExportJob.count({ where: { createdById: actor } }),
	).toBe(0);
	expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(0);
}, 35000);
