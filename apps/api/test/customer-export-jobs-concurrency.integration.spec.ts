import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Db, db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { customerExportCsv } from "../src/companies/customer-export.contracts";
import { CustomerExportService } from "../src/companies/customer-export.service";
import { CustomerExportArtifactService } from "../src/companies/customer-export-artifact.service";
import { customerExportFilters } from "../src/companies/customer-export-jobs.contracts";
import { CustomerExportJobsService } from "../src/companies/customer-export-jobs.service";
import { CustomerExportLeaseService } from "../src/companies/customer-export-lease.service";
import { CustomerExportQueueService } from "../src/companies/customer-export-queue.service";
import { CustomerExportRunnerService } from "../src/companies/customer-export-runner.service";
import { verifyCustomerBusinessTypePersistence } from "./support/customer-business-type-persistence";
import { verifyAuthenticatedCustomerExportDownload } from "./support/customer-export-auth-download";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const database = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("independent concurrent export transactions deduplicate and audit failure rolls back persisted work", async () => {
	const actor = `export-concurrent-${randomUUID()}`;
	expect(await db.organization.count({ where: { id: WORKSPACE_ID } })).toBe(1);
	const initialPolicy = await db.accessPolicy.findUniqueOrThrow({
		where: { id: WORKSPACE_ID },
		select: { enabled: true },
	});
	const root = await mkdtemp(join(tmpdir(), "crm-export-runner-"));
	try {
		await db.$transaction(async (tx) => {
			await tx.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: true },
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
			await tx.accessRole.create({
				data: {
					id: actor,
					name: actor,
					grants: [
						{ resource: "company", action: "read", scope: "own" },
						{ resource: "company", action: "export", scope: "own" },
					],
				},
			});
			await tx.accessMember.create({
				data: { userId: actor, roleIds: [actor] },
			});
			await tx.company.create({
				data: { id: actor, name: "Concurrent export", ownerId: actor },
			});
		});
		await verifyCustomerBusinessTypePersistence(actor);
		let arrivals = 0;
		let release: () => void = () => {};
		const barrier = new Promise<void>((resolve) => {
			release = resolve;
		});
		const guarded = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (
					callback: (tx: unknown) => Promise<unknown>,
					options: Parameters<Db["$transaction"]>[1],
				) =>
					target.$transaction(async (tx) => {
						const proxied = new Proxy(tx, {
							get(transaction, property) {
								if (property !== "company")
									return Reflect.get(transaction, property);
								return new Proxy(transaction.company, {
									get(company, operation) {
										if (operation !== "count")
											return Reflect.get(company, operation);
										return async (
											input: Parameters<typeof company.count>[0],
										) => {
											const count = await company.count(input);
											if (arrivals < 2) {
												arrivals++;
												if (arrivals === 2) release();
												await barrier;
											}
											return count;
										};
									},
								});
							},
						});
						return callback(proxied);
					}, options);
			},
		});
		const input = { requestId: "concurrent", name: "Export", ids: [actor] };
		const results = await Promise.all([
			new CustomerExportJobsService(guarded).start(actor, input),
			new CustomerExportJobsService(guarded).start(actor, input),
		]);
		expect(arrivals).toBe(2);
		expect(results[0]?.id).toBe(results[1]?.id);
		expect(
			await db.customerExportJob.count({ where: { createdById: actor } }),
		).toBe(1);
		expect(
			await db.customerExportJobItem.count({
				where: { job: { createdById: actor } },
			}),
		).toBe(1);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "customer.export.queue" },
			}),
		).toBe(1);
		const brokenAudit = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (
					callback: (tx: unknown) => Promise<unknown>,
					options: Parameters<Db["$transaction"]>[1],
				) =>
					target.$transaction(
						(tx) =>
							callback(
								new Proxy(tx, {
									get(transaction, property) {
										if (property !== "accessAudit")
											return Reflect.get(transaction, property);
										return new Proxy(transaction.accessAudit, {
											get(audit, operation) {
												if (operation !== "create")
													return Reflect.get(audit, operation);
												return () => {
													throw new Error("Injected audit persistence failure");
												};
											},
										});
									},
								}),
							),
						options,
					);
			},
		});
		await expect(
			new CustomerExportJobsService(brokenAudit).start(actor, {
				...input,
				requestId: "audit-failure",
			}),
		).rejects.toThrow("Injected audit persistence failure");
		expect(
			await db.customerExportJob.count({ where: { createdById: actor } }),
		).toBe(1);
		expect(
			await db.customerExportJobItem.count({
				where: { job: { createdById: actor } },
			}),
		).toBe(1);
		const jobId = results[0]?.id;
		if (!jobId) throw new Error("Committed export job missing");
		await expect(
			new CustomerExportJobsService(brokenAudit).cancel(actor, { jobId }),
		).rejects.toThrow("Injected audit persistence failure");
		expect(
			(await db.customerExportJob.findUnique({ where: { id: jobId } }))?.status,
		).toBe("QUEUED");
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "customer.export.cancel" },
			}),
		).toBe(0);
		await new CustomerExportJobsService(db).cancel(actor, { jobId });
		expect(
			(await db.customerExportJob.findUnique({ where: { id: jobId } }))?.status,
		).toBe("CANCELED");
		const recoveryJob = await new CustomerExportJobsService(db).start(actor, {
			...input,
			requestId: "lease-recovery",
		});
		const leases = new CustomerExportLeaseService(db);
		const now = new Date();
		const claims = await Promise.all([
			leases.claim(recoveryJob.id, now),
			leases.claim(recoveryJob.id, now),
		]);
		expect(claims.filter(Boolean)).toHaveLength(1);
		const first = claims.find((claim) => claim !== null);
		if (!first) throw new Error("Export lease missing");
		expect(first.attempts).toBe(1);
		expect(await leases.renew(recoveryJob.id, "wrong-token", now)).toBe(false);
		expect(
			await leases.renew(
				recoveryJob.id,
				first.leaseToken,
				new Date(now.getTime() + 60000),
			),
		).toBe(false);
		const second = await leases.claim(
			recoveryJob.id,
			new Date(now.getTime() + 60000),
		);
		if (!second) throw new Error("Expired export lease not reclaimed");
		expect(second.attempts).toBe(2);
		expect(second.leaseToken).not.toBe(first.leaseToken);
		expect(
			await leases.fail(
				recoveryJob.id,
				first.leaseToken,
				"EXECUTION_FAILED",
				new Date(now.getTime() + 60001),
			),
		).toBe(false);
		const third = await leases.claim(
			recoveryJob.id,
			new Date(now.getTime() + 120000),
		);
		expect(third?.attempts).toBe(3);
		expect(
			await leases.claim(recoveryJob.id, new Date(now.getTime() + 180000)),
		).toBeNull();
		expect(
			await db.customerExportJob.findUnique({
				where: { id: recoveryJob.id },
				select: {
					status: true,
					failureCode: true,
					attempts: true,
					leaseToken: true,
					leaseExpiresAt: true,
				},
			}),
		).toEqual({
			status: "FAILED",
			failureCode: "RETRY_LIMIT",
			attempts: 3,
			leaseToken: null,
			leaseExpiresAt: null,
		});
		expect(
			await db.accessAudit.count({
				where: { targetId: recoveryJob.id, action: "customer.export.claim" },
			}),
		).toBe(3);
		expect(
			await db.accessAudit.count({
				where: { targetId: recoveryJob.id, action: "customer.export.failed" },
			}),
		).toBe(1);
		const canceledJob = await new CustomerExportJobsService(db).start(actor, {
			...input,
			requestId: "lease-cancel",
		});
		await expect(
			new CustomerExportLeaseService(brokenAudit).claim(canceledJob.id, now),
		).rejects.toThrow("Injected audit persistence failure");
		expect(
			await db.customerExportJob.findUnique({
				where: { id: canceledJob.id },
				select: { status: true, attempts: true, leaseToken: true },
			}),
		).toEqual({ status: "QUEUED", attempts: 0, leaseToken: null });
		const cancelLease = await leases.claim(canceledJob.id, now);
		if (!cancelLease) throw new Error("Cancelable export lease missing");
		expect(
			await leases.recordBatch(canceledJob.id, "wrong-token", [
				{ ordinal: 0, companyId: actor, primaryContactId: null },
			]),
		).toBe(false);
		await expect(
			leases.recordBatch(canceledJob.id, cancelLease.leaseToken, [
				{ ordinal: 0, companyId: `${actor}-wrong`, primaryContactId: null },
			]),
		).rejects.toThrow("快照已变化");
		expect(
			await leases.recordBatch(canceledJob.id, cancelLease.leaseToken, [
				{
					ordinal: 0,
					companyId: actor,
					primaryContactId: `${actor}-historical-contact`,
				},
			]),
		).toBe(true);
		expect(
			await db.customerExportJobItem.findFirst({
				where: { jobId: canceledJob.id },
				select: { renderedAttempt: true, primaryContactId: true },
			}),
		).toEqual({
			renderedAttempt: 1,
			primaryContactId: `${actor}-historical-contact`,
		});
		await expect(
			new CustomerExportLeaseService(brokenAudit).fail(
				canceledJob.id,
				cancelLease.leaseToken,
				"EXECUTION_FAILED",
				now,
			),
		).rejects.toThrow("Injected audit persistence failure");
		expect(
			(await db.customerExportJob.findUnique({ where: { id: canceledJob.id } }))
				?.status,
		).toBe("RUNNING");
		expect(
			await leases.renew(
				canceledJob.id,
				cancelLease.leaseToken,
				new Date(now.getTime() + 1000),
			),
		).toBe(true);
		await new CustomerExportJobsService(db).cancel(actor, {
			jobId: canceledJob.id,
		});
		expect(
			await leases.recordBatch(canceledJob.id, cancelLease.leaseToken, [
				{ ordinal: 0, companyId: actor, primaryContactId: null },
			]),
		).toBe(false);
		expect(
			await leases.renew(
				canceledJob.id,
				cancelLease.leaseToken,
				new Date(now.getTime() + 2000),
			),
		).toBe(false);
		expect(
			await leases.fail(
				canceledJob.id,
				cancelLease.leaseToken,
				"EXECUTION_FAILED",
				new Date(now.getTime() + 2000),
			),
		).toBe(false);
		expect(
			await leases.claim(canceledJob.id, new Date(now.getTime() + 180000)),
		).toBeNull();
		const exporter = new CustomerExportService(db);
		const artifacts = new CustomerExportArtifactService(db);
		const runner = new CustomerExportRunnerService(
			db,
			leases,
			exporter,
			artifacts,
		);
		const rows = Array.from({ length: 1001 }, (_, index) => ({
			id: `${actor}-batch-${index}`,
			name: `客户 ${index}`,
			ownerId: actor,
		}));
		await db.company.createMany({ data: rows });
		const ordered = [...rows].reverse();
		const batchJob = await new CustomerExportJobsService(db).start(actor, {
			...input,
			requestId: "runner",
			ids: ordered.map((row) => row.id),
			columns: ["name"],
		});
		expect(await runner.run(batchJob.id, null)).toBe("SKIPPED");
		expect(await runner.run(batchJob.id, root)).toBe("COMPLETED");
		expect(
			await db.customerExportJobItem.count({
				where: { jobId: batchJob.id, renderedAttempt: 1 },
			}),
		).toBe(1001);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, action: "customer.export.batch" },
			}),
		).toBe(2);
		const downloaded = await artifacts.download(
			root,
			actor,
			batchJob.id,
			async (stream) => {
				const chunks: Uint8Array[] = [];
				for await (const chunk of stream) chunks.push(chunk);
				return Buffer.concat(chunks).toString("utf8");
			},
		);
		expect(downloaded).toBe(
			customerExportCsv(
				ordered.map((row) => ({
					name: row.name,
					country: null,
					industry: null,
					website: null,
					phone: null,
				})),
				["name"],
			),
		);
		await verifyAuthenticatedCustomerExportDownload(
			actor,
			root,
			batchJob.id,
			downloaded,
		);
		expect(await runner.run(batchJob.id, root)).toBe("SKIPPED");
		expect(await readdir(root)).toHaveLength(1);
		const unconfirmedJob = await new CustomerExportJobsService(db).start(
			actor,
			{ ...input, requestId: "unconfirmed" },
		);
		const lostAcknowledgement = new Proxy(artifacts, {
			get(target, key) {
				if (key !== "complete") return Reflect.get(target, key);
				return async (...args: Parameters<typeof target.complete>) => {
					await target.complete(...args);
					throw new Error("Injected completion acknowledgement loss");
				};
			},
		});
		expect(
			await new CustomerExportRunnerService(
				db,
				leases,
				exporter,
				lostAcknowledgement,
			).run(unconfirmedJob.id, root),
		).toBe("UNCONFIRMED");
		expect(
			(
				await db.customerExportJob.findUnique({
					where: { id: unconfirmedJob.id },
				})
			)?.status,
		).toBe("COMPLETED");
		expect(await readdir(root)).toHaveLength(2);
		const interruptedJob = await new CustomerExportJobsService(db).start(
			actor,
			{ ...input, requestId: "runner-cancel" },
		);
		const cancelDuringRender = new Proxy(exporter, {
			get(target, key) {
				if (key !== "render") return Reflect.get(target, key);
				return async (...args: Parameters<typeof target.render>) => {
					const result = await target.render(...args);
					await new CustomerExportJobsService(db).cancel(actor, {
						jobId: interruptedJob.id,
					});
					return result;
				};
			},
		});
		expect(
			await new CustomerExportRunnerService(
				db,
				leases,
				cancelDuringRender,
				artifacts,
			).run(interruptedJob.id, root),
		).toBe("SKIPPED");
		expect(
			(
				await db.customerExportJob.findUnique({
					where: { id: interruptedJob.id },
				})
			)?.status,
		).toBe("CANCELED");
		expect(await readdir(root)).toHaveLength(2);
		const queuedJob = await new CustomerExportJobsService(db).start(actor, {
			...input,
			requestId: "queue-ready",
		});
		const expiredJob = await new CustomerExportJobsService(db).start(actor, {
			...input,
			requestId: "queue-expired",
		});
		expect(
			await leases.claim(expiredJob.id, new Date(Date.now() - 120000)),
		).not.toBeNull();
		const isolatedQueueDb = new Proxy(db, {
			get(target, key) {
				if (key !== "customerExportJob") return Reflect.get(target, key);
				return new Proxy(target.customerExportJob, {
					get(delegate, operation) {
						if (operation !== "findMany")
							return Reflect.get(delegate, operation);
						return (input: Prisma.CustomerExportJobFindManyArgs) =>
							delegate.findMany({
								...input,
								where: { AND: [input.where ?? {}, { createdById: actor }] },
							});
					},
				});
			},
		});
		const queue = new CustomerExportQueueService(isolatedQueueDb, runner);
		await queue.tick(root);
		await queue.onApplicationShutdown();
		expect(
			(await db.customerExportJob.findUnique({ where: { id: queuedJob.id } }))
				?.status,
		).toBe("COMPLETED");
		expect(
			await db.customerExportJob.findUnique({
				where: { id: expiredJob.id },
				select: { status: true, attempts: true },
			}),
		).toEqual({ status: "COMPLETED", attempts: 2 });
		expect(await readdir(root)).toHaveLength(4);
		const filteredService = new CustomerExportJobsService(db);
		await db.company.create({
			data: { id: `${actor}-outside`, name: "客户 outside", ownerId: null },
		});
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "export", scope: "own" },
				],
			},
		});
		const filters = customerExportFilters.parse({ q: "客户" });
		expect(await filteredService.previewFiltered(actor, { filters })).toEqual({
			count: 1001,
			maximum: 100000,
		});
		const filteredInput = {
			requestId: "filtered-freeze",
			name: "Filtered export",
			columns: ["name"] as const,
			filters,
			expectedCount: 1001,
		};
		await expect(
			filteredService.startFiltered(actor, {
				...filteredInput,
				columns: ["name"],
				expectedCount: 1000,
			}),
		).rejects.toThrow("数量已变化");
		const filteredJob = await filteredService.startFiltered(actor, {
			...filteredInput,
			columns: ["name"],
		});
		const frozenItems = await db.customerExportJobItem.findMany({
			where: { jobId: filteredJob.id },
			orderBy: { ordinal: "asc" },
		});
		expect(frozenItems).toHaveLength(1001);
		expect(frozenItems.at(-1)?.ordinal).toBe(1000);
		expect(
			frozenItems.some((item) => item.companyId === `${actor}-outside`),
		).toBe(false);
		await db.company.create({
			data: { id: `${actor}-added`, name: "客户 added", ownerId: actor },
		});
		expect(
			(await filteredService.previewFiltered(actor, { filters })).count,
		).toBe(1002);
		expect(
			(
				await filteredService.startFiltered(actor, {
					...filteredInput,
					columns: ["name"],
				})
			).id,
		).toBe(filteredJob.id);
		await expect(
			filteredService.startFiltered(actor, {
				...filteredInput,
				columns: ["name"],
				expectedCount: 1002,
			}),
		).rejects.toThrow("不同的导出内容");
		expect(
			await db.customerExportJobItem.count({
				where: { jobId: filteredJob.id },
			}),
		).toBe(1001);
		const emptyFilters = customerExportFilters.parse({
			q: `${actor}-missing-name`,
		});
		expect(
			(await filteredService.previewFiltered(actor, { filters: emptyFilters }))
				.count,
		).toBe(0);
		await expect(
			filteredService.startFiltered(actor, {
				...filteredInput,
				requestId: "empty-filter",
				columns: ["name"],
				filters: emptyFilters,
				expectedCount: 1,
			}),
		).rejects.toThrow("没有可导出的客户");
		await expect(
			filteredService.previewFiltered(actor, {
				filters: customerExportFilters.parse({
					segment: `${actor}-missing-segment`,
				}),
			}),
		).rejects.toThrow();
		expect(await runner.run(filteredJob.id, root)).toBe("COMPLETED");
		const filteredCsv = await artifacts.download(
			root,
			actor,
			filteredJob.id,
			async (stream) => {
				const chunks: Uint8Array[] = [];
				for await (const chunk of stream) chunks.push(chunk);
				return Buffer.concat(chunks).toString("utf8");
			},
		);
		expect(filteredCsv).toBe(
			customerExportCsv(
				[...rows]
					.sort((left, right) =>
						left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
					)
					.map((row) => ({
						name: row.name,
						country: null,
						industry: null,
						website: null,
						phone: null,
					})),
				["name"],
			),
		);
		expect(filteredCsv).not.toContain("客户 added");
		expect(filteredCsv).not.toContain("客户 outside");
		await db.company.updateMany({
			where: { id: { in: rows.slice(0, 2).map((row) => row.id) } },
			data: { country: "CN" },
		});
		const segment = await db.customerSegment.create({
			data: {
				userId: actor,
				name: "Export fixture",
				normalizedName: "export fixture",
				filters: { country: "CN" },
			},
		});
		const segmentFilters = customerExportFilters.parse({
			q: "客户",
			segment: segment.id,
		});
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: segmentFilters,
				})
			).count,
		).toBe(2);
		const segmentJob = await filteredService.startFiltered(actor, {
			...filteredInput,
			columns: ["name"],
			requestId: "saved-segment",
			filters: segmentFilters,
			expectedCount: 2,
		});
		expect(
			(
				await db.customerExportJobItem.findMany({
					where: { jobId: segmentJob.id },
					orderBy: { companyId: "asc" },
				})
			).map((item) => item.companyId),
		).toEqual(
			rows
				.slice(0, 2)
				.map((row) => row.id)
				.sort(),
		);
		await db.customerSegment.update({
			where: { id: segment.id },
			data: { filters: { country: "US" } },
		});
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: segmentFilters,
				})
			).count,
		).toBe(0);
		expect(
			(
				await filteredService.startFiltered(actor, {
					...filteredInput,
					columns: ["name"],
					requestId: "saved-segment",
					filters: segmentFilters,
					expectedCount: 2,
				})
			).id,
		).toBe(segmentJob.id);
		expect(await runner.run(segmentJob.id, root)).toBe("COMPLETED");
		const firstDated = rows.at(0);
		const secondDated = rows.at(1);
		if (!firstDated || !secondDated) throw new Error("Date fixtures missing");
		await db.company.update({
			where: { id: firstDated.id },
			data: { createdAt: new Date("2026-01-01T00:00:00.000Z") },
		});
		await db.company.update({
			where: { id: secondDated.id },
			data: { createdAt: new Date("2026-01-02T00:00:00.000Z") },
		});
		const datedFilters = customerExportFilters.parse({
			q: "客户",
			createdAt: {
				from: "2026-01-01T00:00:00Z",
				before: "2026-01-02T00:00:00Z",
			},
		});
		expect(
			(await filteredService.previewFiltered(actor, { filters: datedFilters }))
				.count,
		).toBe(1);
		const datedJob = await filteredService.startFiltered(actor, {
			...filteredInput,
			columns: ["name"],
			requestId: "created-date",
			filters: datedFilters,
			expectedCount: 1,
		});
		expect(
			(
				await db.customerExportJobItem.findMany({
					where: { jobId: datedJob.id },
				})
			).map((item) => item.companyId),
		).toEqual([firstDated.id]);
		expect(
			customerExportFilters.safeParse({
				createdAt: {
					from: "2026-01-02T00:00:00Z",
					before: "2026-01-01T00:00:00Z",
				},
			}).success,
		).toBe(false);
		expect(
			customerExportFilters.safeParse({
				createdAt: {
					from: "2026-01-01T00:00:00Z",
					before: "2026-01-01T00:00:00.100Z",
				},
			}).success,
		).toBe(true);
		await db.company.update({
			where: { id: firstDated.id },
			data: { customerStarRating: 1 },
		});
		await db.company.update({
			where: { id: secondDated.id },
			data: { customerStarRating: 5 },
		});
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						starRatings: [1, 5],
					}),
				})
			).count,
		).toBe(2);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						includeUnrated: true,
					}),
				})
			).count,
		).toBe(1000);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						starRatings: [1],
						includeUnrated: true,
					}),
				})
			).count,
		).toBe(1001);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						...datedFilters,
						starRatings: [5],
					}),
				})
			).count,
		).toBe(0);
		const starsJob = await filteredService.startFiltered(actor, {
			...filteredInput,
			columns: ["name"],
			requestId: "stars",
			expectedCount: 2,
			filters: customerExportFilters.parse({ q: "客户", starRatings: [1, 5] }),
		});
		expect(
			(
				await db.customerExportJobItem.findMany({
					where: { jobId: starsJob.id },
					orderBy: { companyId: "asc" },
				})
			).map((item) => item.companyId),
		).toEqual([firstDated.id, secondDated.id].sort());
		expect(
			customerExportFilters.safeParse({ starRatings: [1, 1] }).success,
		).toBe(false);
		expect(customerExportFilters.safeParse({ starRatings: [0] }).success).toBe(
			false,
		);
		const tagIds = [`${actor}-tag-a`, `${actor}-tag-b`];
		await db.customerTag.createMany({
			data: tagIds.map((id) => ({
				id,
				name: id,
				color: "blue",
				scope: "COMPANY",
				ownerId: null,
				createdById: actor,
			})),
		});
		await db.customerTag.create({
			data: {
				id: `${actor}-hidden-tag`,
				name: "Private",
				color: "blue",
				scope: "PRIVATE",
				ownerId: `${actor}-other`,
				createdById: actor,
			},
		});
		await db.customerTagAssignment.createMany({
			data: [
				{
					companyId: firstDated.id,
					tagId: tagIds[0] ?? "",
					createdById: actor,
				},
				{
					companyId: firstDated.id,
					tagId: tagIds[1] ?? "",
					createdById: actor,
				},
				{
					companyId: secondDated.id,
					tagId: tagIds[0] ?? "",
					createdById: actor,
				},
			],
		});
		for (const [mode, count] of [
			["any", 2],
			["all", 1],
			["not_all", 1001],
		] as const)
			expect(
				(
					await filteredService.previewFiltered(actor, {
						filters: customerExportFilters.parse({
							q: "客户",
							tagMatch: { mode, ids: tagIds },
						}),
					})
				).count,
			).toBe(count);
		await expect(
			filteredService.previewFiltered(actor, {
				filters: customerExportFilters.parse({
					tagMatch: { mode: "any", ids: [`${actor}-hidden-tag`] },
				}),
			}),
		).rejects.toThrow("不可读取");
		const tagJob = await filteredService.startFiltered(actor, {
			...filteredInput,
			columns: ["name"],
			requestId: "tags",
			expectedCount: 1,
			filters: customerExportFilters.parse({
				q: "客户",
				tagMatch: { mode: "all", ids: tagIds },
			}),
		});
		expect(
			(
				await db.customerExportJobItem.findMany({ where: { jobId: tagJob.id } })
			).map((item) => item.companyId),
		).toEqual([firstDated.id]);
		expect(
			customerExportFilters.safeParse({ tagMatch: { mode: "all", ids: [] } })
				.success,
		).toBe(false);
		expect(
			customerExportFilters.safeParse({
				tagMatch: { mode: "all", ids: ["duplicate", "duplicate"] },
			}).success,
		).toBe(false);
		await db.customerStage.create({
			data: { id: actor, name: "Export fixture stage", color: "#123456" },
		});
		await db.customerGroup.create({
			data: { id: actor, name: "Export fixture group", createdById: actor },
		});
		await db.customerGroupMembership.create({
			data: { companyId: firstDated.id, groupId: actor, createdById: actor },
		});
		await db.company.update({
			where: { id: firstDated.id },
			data: { customerStageId: actor, leadSource: `${actor}-source` },
		});
		const configuredFilters = customerExportFilters.parse({
			q: "客户",
			owner: actor,
			group: actor,
			customerStage: actor,
			leadSource: `${actor}-source`,
		});
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: configuredFilters,
				})
			).count,
		).toBe(1);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						group: "unassigned",
					}),
				})
			).count,
		).toBe(1001);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						customerStage: "unassigned",
					}),
				})
			).count,
		).toBe(1001);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						owner: "unassigned",
					}),
				})
			).count,
		).toBe(0);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						leadSource: `${actor}-missing-source`,
					}),
				})
			).count,
		).toBe(0);
		const configuredJob = await filteredService.startFiltered(actor, {
			...filteredInput,
			columns: ["name"],
			requestId: "configured-filters",
			filters: configuredFilters,
			expectedCount: 1,
		});
		expect(
			(
				await db.customerExportJobItem.findMany({
					where: { jobId: configuredJob.id },
				})
			).map((item) => item.companyId),
		).toEqual([firstDated.id]);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						ownerIds: [actor, `${actor}-other-owner`],
					}),
				})
			).count,
		).toBe(1002);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						ownerIds: [`${actor}-other-owner`],
						includeUnassignedOwner: true,
					}),
				})
			).count,
		).toBe(0);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						ownerIds: [actor],
						includeUnassignedOwner: true,
						customerStage: actor,
					}),
				})
			).count,
		).toBe(1);
		expect(
			customerExportFilters.safeParse({ ownerIds: [actor, actor] }).success,
		).toBe(false);
		await db.company.update({
			where: { id: firstDated.id },
			data: { purchaseIntent: "HIGH", annualPurchaseBand: "NONE" },
		});
		await db.company.update({
			where: { id: secondDated.id },
			data: { purchaseIntent: "LOW", annualPurchaseBand: "USD_OVER_5M" },
		});
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						purchaseIntents: ["HIGH", "LOW"],
					}),
				})
			).count,
		).toBe(2);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						annualPurchaseBands: ["NONE"],
					}),
				})
			).count,
		).toBe(1);
		expect(
			(
				await filteredService.previewFiltered(actor, {
					filters: customerExportFilters.parse({
						q: "客户",
						purchaseIntents: ["HIGH"],
						annualPurchaseBands: ["USD_OVER_5M"],
					}),
				})
			).count,
		).toBe(0);
		const purchaseJob = await filteredService.startFiltered(actor, {
			...filteredInput,
			columns: ["name"],
			requestId: "purchase-filters",
			expectedCount: 1,
			filters: customerExportFilters.parse({
				q: "客户",
				purchaseIntents: ["LOW"],
				annualPurchaseBands: ["USD_OVER_5M"],
			}),
		});
		expect(
			(
				await db.customerExportJobItem.findMany({
					where: { jobId: purchaseJob.id },
				})
			).map((item) => item.companyId),
		).toEqual([secondDated.id]);
		expect(
			customerExportFilters.safeParse({ purchaseIntents: ["HIGH", "HIGH"] })
				.success,
		).toBe(false);
		expect(
			customerExportFilters.safeParse({ annualPurchaseBands: ["invalid"] })
				.success,
		).toBe(false);
		const deniedJob = await new CustomerExportJobsService(db).start(actor, {
			...input,
			requestId: "runner-denied",
		});
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		expect(await runner.run(deniedJob.id, root)).toBe("FAILED");
		expect(
			(await db.customerExportJob.findUnique({ where: { id: deniedJob.id } }))
				?.failureCode,
		).toBe("ACCESS_DENIED");
		expect(await readdir(root)).toHaveLength(6);
	} finally {
		await db.$transaction(async (tx) => {
			await tx.customerExportJob.deleteMany({ where: { createdById: actor } });
			await tx.customerSegment.deleteMany({ where: { userId: actor } });
			await tx.accessAudit.deleteMany({ where: { actorId: actor } });
			await tx.company.deleteMany({ where: { id: { startsWith: actor } } });
			await tx.customerGroup.deleteMany({ where: { id: actor } });
			await tx.customerStage.deleteMany({ where: { id: actor } });
			await tx.customerTag.deleteMany({ where: { id: { startsWith: actor } } });
			await tx.accessMember.deleteMany({ where: { userId: actor } });
			await tx.accessRole.deleteMany({ where: { id: actor } });
			await tx.user.deleteMany({ where: { id: actor } });
			await tx.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: initialPolicy.enabled },
			});
		});
		for (const file of await readdir(root)) await unlink(join(root, file));
		await rmdir(root);
	}
	expect(await db.user.count({ where: { id: actor } })).toBe(0);
	expect(await db.company.count({ where: { id: { startsWith: actor } } })).toBe(
		0,
	);
	expect(
		await db.customerExportJob.count({ where: { createdById: actor } }),
	).toBe(0);
	expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(0);
	expect(
		(await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }))
			?.enabled,
	).toBe(initialPolicy.enabled);
}, 40000);
