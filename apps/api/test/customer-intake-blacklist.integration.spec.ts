import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { type Db, db, type Prisma, RecordSource } from "@crm/db";
import {
	assertCustomerContactIntakeAllowed,
	CustomerContactIntakeBlockedError,
	parseCustomerIntakeBlacklistPattern,
} from "@crm/db/customer-intake-blacklist";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import type { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { CompanyDirectoryService } from "../src/companies/company-directory.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { CustomerIntakeBlacklistService } from "../src/companies/customer-intake-blacklist.service";
import { GoogleMatchService } from "../src/google/google-match.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const database = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

test("inferred companies share the contact transaction and queue no work before commit", async () => {
	const domain = `${randomUUID()}.example.test`;
	const rollback = new Error("simulate contact history failure");
	let tasks = 0;
	const directory = new CompanyDirectoryService(db, {
		companyCreated: async () => {
			tasks++;
		},
	} as never);
	try {
		await db.$transaction(async (tx) => {
			const first = await directory.companyForEmailInTransaction(
				tx,
				`buyer@${domain}`,
			);
			expect(first.createdDomain).toBe(domain);
			const second = await directory.companyForEmailInTransaction(
				tx,
				`other@${domain}`,
			);
			expect(second.companyId).toBe(first.companyId);
			expect(second.createdDomain).toBeNull();
			await tx.contact.create({
				data: {
					firstName: "Isolated",
					email: `buyer@${domain}`,
					companyId: first.companyId,
				},
			});
			expect(tasks).toBe(0);
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(await db.company.count({ where: { domain } })).toBe(0);
	expect(await db.contact.count({ where: { email: `buyer@${domain}` } })).toBe(
		0,
	);
	expect(tasks).toBe(0);
});

test("blacklist management checks fresh settings grants and audits versioned changes in SQL", async () => {
	const namespace = randomUUID();
	const actor = `intake-${namespace}`;
	const rollback = new Error("rollback isolated blacklist management");
	try {
		await db.$transaction(
			async (tx) => {
				await useEmptyCustomerFieldCatalog(tx);
				await tx.organization.upsert({
					where: { id: WORKSPACE_ID },
					create: {
						id: WORKSPACE_ID,
						name: namespace,
						slug: namespace,
						createdAt: new Date(),
					},
					update: {},
				});
				await tx.user.create({
					data: { id: actor, name: actor, email: `${actor}@example.test` },
				});
				await tx.member.create({
					data: {
						id: actor,
						organizationId: WORKSPACE_ID,
						userId: actor,
						role: "member",
						createdAt: new Date(),
					},
				});
				await tx.accessPolicy.upsert({
					where: { id: WORKSPACE_ID },
					create: { id: WORKSPACE_ID, enabled: true },
					update: { enabled: true },
				});
				const grants = [
					{ resource: "settings", action: "read", scope: "all" },
					{ resource: "settings", action: "manage", scope: "all" },
				];
				await tx.accessRole.create({
					data: { id: actor, name: actor, grants },
				});
				await tx.accessMember.create({
					data: { userId: actor, roleIds: [actor] },
				});
				const transactional = {
					$transaction: (
						operation: (value: Prisma.TransactionClient) => Promise<unknown>,
					) => operation(tx),
				} as unknown as Db;
				const service = new CustomerIntakeBlacklistService(transactional);
				const rule = await service.create(actor, {
					pattern: `@${namespace}.example.test`,
				});
				await tx.accessRole.update({
					where: { id: actor },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "create", scope: "all" },
							{ resource: "company", action: "read", scope: "all" },
							{ resource: "contact", action: "create", scope: "all" },
						],
					},
				});
				const leaseToken = randomUUID();
				const job = await tx.customerImportJob.create({
					data: {
						createdById: actor,
						requestId: randomUUID(),
						inputHash: namespace,
						headers: ["name"],
						status: "RUNNING",
						leaseToken,
						leaseExpiresAt: new Date(Date.now() + 60000),
					},
				});
				const row = await tx.customerImportRow.create({
					data: {
						jobId: job.id,
						recordNumber: 1,
						rawValues: [],
						errors: [],
						data: {
							name: `blocked-import-${namespace}`,
							contact: {
								firstName: "Buyer",
								email: `buyer@${namespace}.example.test`,
							},
						},
					},
				});
				const importDatabase = {
					...tx,
					$transaction: (
						operation: (value: Prisma.TransactionClient) => Promise<unknown>,
					) => operation(tx),
				} as unknown as Db;
				const imports = new CustomerImportService(
					importDatabase,
					new AccessService(importDatabase),
				);
				const previewInput = {
					csv: `Company,First name,Email\nBlocked,Buyer,buyer@${namespace}.example.test\nAllowed,Buyer,buyer@allowed-${namespace}.example.test\n`,
					mapping: [
						{ column: 0, field: "name" as const },
						{ column: 1, field: "contactFirstName" as const },
						{ column: 2, field: "contactEmail" as const },
					],
				};
				const preview = await imports.preview(actor, previewInput);
				expect(preview.total).toBe(2);
				expect(preview.valid).toBe(1);
				await expect(
					imports.start(actor, {
						...previewInput,
						requestId: randomUUID(),
						expectedValidRecordNumbers: [2, 3],
					}),
				).rejects.toThrow("重新预览");
				expect(preview.rows[0]).toMatchObject({
					recordNumber: 2,
					valid: false,
					data: null,
					errors: ["此邮箱已被设置为建档黑名单，不能创建联系人"],
				});
				const google = new GoogleMatchService(
					importDatabase,
					null as never,
					null as never,
					null as never,
				);
				const request = {
					participants: [
						{ email: `buyer@${namespace}.example.test`, name: "Buyer" },
					],
					allowCreate: true,
					source: RecordSource.CALENDAR,
					ownerId: actor,
				};
				const matchContext = {
					ourAddresses: new Set<string>(),
					ourDomains: new Set<string>(),
					suppressedDomains: new Set<string>(),
					suppressedEmails: new Set<string>(),
				};
				const unmatched = await google.resolve(request, matchContext);
				expect(unmatched.companyId).toBeNull();
				expect(unmatched.contactId).toBeNull();
				const known = await tx.company.create({
					data: {
						name: namespace,
						domain: `${namespace}.example.test`,
						ownerId: actor,
					},
				});
				const matched = await google.resolve(request, matchContext);
				expect(matched.companyId).toBe(known.id);
				expect(matched.contactId).toBeNull();
				expect(
					await tx.contact.count({
						where: { email: request.participants[0]!.email },
					}),
				).toBe(0);
				await expect(
					new CustomerImportWriterService(
						importDatabase,
						new AccessService(importDatabase),
					).write(actor, job.id, row.id, leaseToken),
				).rejects.toThrow("建档黑名单");
				expect(await tx.company.count({ where: { importRowId: row.id } })).toBe(
					0,
				);
				expect(
					(
						await tx.customerImportRow.findUniqueOrThrow({
							where: { id: row.id },
						})
					).status,
				).toBe("PENDING");
				await tx.customerImportJob.update({
					where: { id: job.id },
					data: { leaseToken: null, leaseExpiresAt: null },
				});
				let triggered = 0;
				const runnerAccess = new AccessService(importDatabase);
				const runner = new CustomerImportRunnerService(
					importDatabase,
					runnerAccess,
					new CustomerImportWriterService(importDatabase, runnerAccess),
					{
						companyCreated: async () => {
							triggered++;
						},
						contactCreated: async () => {
							triggered++;
						},
					} as unknown as AgentTriggerService,
				);
				expect(await runner.run(actor, job.id)).toMatchObject({
					status: "FAILED",
					imported: 0,
					failed: 1,
					pending: 0,
					eventsPending: 0,
				});
				expect(
					await tx.customerImportRow.findUniqueOrThrow({
						where: { id: row.id },
					}),
				).toMatchObject({
					status: "FAILED",
					errors: ["此邮箱已被设置为建档黑名单，不能创建联系人"],
					companyId: null,
					contactId: null,
				});
				expect(
					await tx.customerImportJob.findUniqueOrThrow({
						where: { id: job.id },
					}),
				).toMatchObject({
					status: "FAILED",
					leaseToken: null,
					leaseExpiresAt: null,
				});
				expect(triggered).toBe(0);
				expect((await imports.errors(actor, job.id)).csv).toContain(
					"建档黑名单",
				);
				expect(await tx.company.count({ where: { importRowId: row.id } })).toBe(
					0,
				);
				await tx.accessRole.update({ where: { id: actor }, data: { grants } });
				expect(
					(await service.list(actor, { q: namespace })).rows.map(
						(row) => row.id,
					),
				).toEqual([rule.id]);
				await expect(
					service.delete(actor, { id: rule.id, version: 2 }),
				).rejects.toThrow("已变更");
				await tx.accessRole.update({
					where: { id: actor },
					data: { grants: grants.filter((grant) => grant.action !== "manage") },
				});
				await expect(
					service.delete(actor, { id: rule.id, version: rule.version }),
				).rejects.toThrow("权限");
				expect((await service.list(actor, { q: namespace })).total).toBe(1);
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					1,
				);
				await tx.accessRole.update({ where: { id: actor }, data: { grants } });
				expect(
					await service.delete(actor, { id: rule.id, version: rule.version }),
				).toEqual({ deleted: true });
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					2,
				);
				expect((await service.list(actor, { q: namespace })).total).toBe(0);
				await tx.accessRole.update({
					where: { id: actor },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "create", scope: "all" },
							{ resource: "contact", action: "create", scope: "all" },
						],
					},
				});
				expect((await imports.preview(actor, previewInput)).valid).toBe(2);
				await tx.accessRole.update({
					where: { id: actor },
					data: { grants: [] },
				});
				await expect(service.list(actor, {})).rejects.toThrow("权限");
				throw rollback;
			},
			{ timeout: 10000 },
		);
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(await db.user.count({ where: { id: actor } })).toBe(0);
});

test("intake rules use unique canonical values and block matching emails within a real transaction", async () => {
	const suffix = randomUUID();
	const domain = `${suffix}.example.test`;
	const rollback = new Error("rollback isolated intake blacklist fixtures");
	try {
		await db.$transaction(async (tx) => {
			const rule = parseCustomerIntakeBlacklistPattern(`@${domain}`);
			await tx.customerIntakeBlacklist.create({
				data: { ...rule, createdById: "isolated-fixture" },
			});
			await expect(
				assertCustomerContactIntakeAllowed(tx, `Buyer@${domain.toUpperCase()}`),
			).rejects.toBeInstanceOf(CustomerContactIntakeBlockedError);
			await assertCustomerContactIntakeAllowed(tx, `buyer@not${domain}`);
			await assertCustomerContactIntakeAllowed(tx, `buyer@sub.${domain}`);
			await assertCustomerContactIntakeAllowed(tx, null);
			await tx.customerIntakeBlacklist.deleteMany({
				where: { kind: rule.kind, value: rule.value },
			});
			const exact = parseCustomerIntakeBlacklistPattern(`Buyer@${domain}`);
			await tx.customerIntakeBlacklist.create({
				data: { ...exact, createdById: "isolated-fixture" },
			});
			await expect(
				assertCustomerContactIntakeAllowed(tx, `buyer@${domain}`),
			).rejects.toBeInstanceOf(CustomerContactIntakeBlockedError);
			await assertCustomerContactIntakeAllowed(tx, `other@${domain}`);
			await assertCustomerContactIntakeAllowed(tx, `buyer+tag@${domain}`);
			expect(
				await tx.customerIntakeBlacklist.count({
					where: { value: exact.value },
				}),
			).toBe(1);
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(
		await db.customerIntakeBlacklist.count({
			where: { value: { contains: suffix } },
		}),
	).toBe(0);
});

test("canonical duplicates cannot create a second blacklist rule", async () => {
	const value = `@${randomUUID()}.example.test`;
	await expect(
		db.$transaction(async (tx) => {
			const data = {
				kind: "EMAIL_SUFFIX" as const,
				value,
				createdById: "isolated-fixture",
			};
			await tx.customerIntakeBlacklist.create({ data });
			await tx.customerIntakeBlacklist.create({ data });
		}),
	).rejects.toThrow();
	expect(await db.customerIntakeBlacklist.count({ where: { value } })).toBe(0);
});
