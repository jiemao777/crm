import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { Prisma, PrismaClient } from "@crm/db";
import {
	assertCustomerDuplicateAllowed,
	CustomerDuplicateRejectedError,
	checkCustomerDuplicates,
	readCustomerDuplicatePolicy,
} from "@crm/db/customer-duplicate-check";
import {
	customerDuplicateConfirmation,
	customerDuplicatePolicy,
	defaultCustomerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import { assertAgentWrite } from "../../agent/agent/lib/access";
import { recordFact } from "../../agent/agent/lib/facts";
import { fileMailThread } from "../../agent/agent/lib/mail-intake";
import createCompanyTool from "../../agent/agent/tools/create_company";
import { recordJobChange } from "../../agent/agent/tools/record_job_change";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CompaniesService } from "../src/companies/companies.service";
import { CompanyDirectoryService } from "../src/companies/company-directory.service";
import { CustomerDuplicateSettingsService } from "../src/companies/customer-duplicate-settings.service";
import { CustomerHistoryService } from "../src/companies/customer-history.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { contactCreateInput } from "../src/contacts/contacts.contracts";
import { ContactsService } from "../src/contacts/contacts.service";
import { GoogleMatchService } from "../src/google/google-match.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";
import { SearchService } from "../src/search/search.service";
import { assertSingleToolResult } from "./support/assert-single-tool-result";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

test("duplicate checks use fresh scenario rules without exposing hidden records", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned duplicate test database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const log: Prisma.LogDefinition[] = [];
	const raw = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log,
	});
	const db = accessDatabase(raw);
	try {
		await useEmptyCustomerFieldCatalog(raw);
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Fixture",
				slug: "fixture",
				createdAt: new Date(),
			},
		});
		await raw.user.createMany({
			data: ["writer", "hidden"].map((id) => ({
				id,
				name: id,
				email: `${id}@example.invalid`,
			})),
		});
		await raw.member.createMany({
			data: ["writer", "hidden"].map((id) => ({
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			})),
		});
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await raw.accessRole.create({
			data: {
				id: "writer-role",
				name: "Writer",
				grants: ["read", "create", "update"].map((action) => ({
					resource: "company",
					action,
					scope: "own",
				})),
			},
		});
		await raw.accessMember.create({
			data: { userId: "writer", roleIds: ["writer-role"] },
		});
		const protectedCompany = await raw.company.create({
			data: {
				name: "Protected fixture",
				ownerId: "hidden",
				customerType: "CUSTOMER",
				customerNumber: "0007",
				shortName: "Private short",
				website: "https://protected.example.test",
				phone: "001234",
				fax: "000fax",
				email: "sales@protected.example.test",
				address: "Private address",
				linkedinUrl: "https://linkedin.com/company/private-fixture",
			},
		});
		await raw.contact.create({
			data: {
				firstName: "Private contact",
				companyId: protectedCompany.id,
				ownerId: "hidden",
				email: "buyer@protected.example.test",
				phone: "009876",
				facebookUrl: "https://facebook.com/private-fixture",
			},
		});
		await raw.company.createMany({
			data: [
				{
					id: "lead-only",
					name: "Lead only",
					ownerId: "hidden",
					customerType: "LEAD",
				},
				{
					id: "recycled-only",
					name: "Recycled only",
					ownerId: "hidden",
					customerType: "CUSTOMER",
				},
				{
					id: "public-only",
					name: "Public only",
					ownerId: null,
					customerType: "CUSTOMER",
					poolState: "PUBLIC",
					poolEnteredAt: new Date(),
					poolEntryMethod: "MANUAL",
				},
			],
		});
		await raw.customerRecycleEntry.create({
			data: { companyId: "recycled-only", deletedById: "hidden" },
		});
		const scope = await new AccessService(db).requestContext(
			"writer",
			"companies.create",
			true,
		);
		if (!scope) throw Error("Access context required");
		await withAccess(scope, async () => {
			expect(await db.company.findMany()).toHaveLength(0);
			const values = {
				name: ["  PROTECTED FIXTURE  "],
				customerNumber: ["0007"],
				shortName: ["Private short"],
				website: ["https://protected.example.test"],
				phone: ["001234"],
				fax: ["000fax"],
				email: ["BUYER@protected.example.test"],
				address: ["Private address"],
				contactPhone: ["009876"],
				socialPlatform: ["https://facebook.com/private-fixture"],
			};
			const check = (
				scenario: "CUSTOMER" | "LEAD",
				inputValues = values,
				excludeCompanyId?: string,
			) =>
				db.$transaction(
					(tx) =>
						checkCustomerDuplicates(tx, {
							scenario,
							values: inputValues,
							excludeCompanyId,
						}),
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				);
			const customer = await check("CUSTOMER");
			expect(customer.status).toBe("BLOCKED");
			expect(customer.blocked).toEqual([
				"contactPhone",
				"customerNumber",
				"email",
				"name",
				"phone",
				"website",
			]);
			expect(customer.confirmation).toBeNull();
			expect(JSON.stringify(customer)).not.toContain(protectedCompany.id);
			expect(JSON.stringify(customer)).not.toContain("hidden");
			expect(JSON.stringify(customer)).not.toContain("Private contact");
			const lead = await check("LEAD");
			expect(lead.blocked).toEqual([
				"contactPhone",
				"email",
				"name",
				"phone",
				"socialPlatform",
				"website",
			]);
			expect(
				(await check("CUSTOMER", values, protectedCompany.id)).status,
			).toBe("CLEAR");
			for (const name of ["Lead only", "Recycled only", ""]) {
				expect(
					(
						await check("LEAD", {
							...values,
							name: [name],
							customerNumber: [],
							website: [],
							phone: [],
							email: [],
							contactPhone: [],
							socialPlatform: [],
						})
					).status,
				).toBe("CLEAR");
			}
			expect(
				(
					await check("LEAD", {
						...values,
						name: ["Public only"],
						website: [],
						phone: [],
						email: [],
						contactPhone: [],
						socialPlatform: [],
					})
				).status,
			).toBe("BLOCKED");
			const base = defaultCustomerDuplicatePolicy("CUSTOMER");
			const warningPolicy = customerDuplicatePolicy.parse({
				...base,
				version: 1,
				rules: Object.fromEntries(
					Object.keys(base.rules).map((field) => [
						field,
						field === "name" ? "WARN" : "IGNORE",
					]),
				),
			});
			await raw.customerDuplicateSettings.create({
				data: { ...warningPolicy, updatedById: "writer" },
			});
			const warning = await check("CUSTOMER");
			expect(warning.status).toBe("CONFIRMATION_REQUIRED");
			expect(warning.warnings).toEqual(["name"]);
			if (!warning.confirmation) throw Error("Warning confirmation required");
			await expect(
				db.$transaction(async (tx) => {
					await assertCustomerDuplicateAllowed(tx, {
						scenario: "CUSTOMER",
						values,
					});
					await tx.company.create({
						data: {
							name: "Protected fixture",
							ownerId: "writer",
							customerType: "CUSTOMER",
						},
					});
				}),
			).rejects.toBeInstanceOf(CustomerDuplicateRejectedError);
			expect(await raw.company.count({ where: { ownerId: "writer" } })).toBe(0);
			await db.$transaction(async (tx) => {
				expect(
					(
						await assertCustomerDuplicateAllowed(tx, {
							scenario: "CUSTOMER",
							values,
							confirmation: warning.confirmation ?? undefined,
						})
					).status,
				).toBe("CONFIRMED");
				await tx.company.create({
					data: {
						name: "Protected fixture",
						ownerId: "writer",
						customerType: "CUSTOMER",
					},
				});
			});
			expect(await raw.company.count({ where: { ownerId: "writer" } })).toBe(1);
			await raw.customerDuplicateSettings.update({
				where: { scenario: "CUSTOMER" },
				data: { version: 2 },
			});
			expect(
				(
					await db.$transaction((tx) =>
						checkCustomerDuplicates(tx, {
							scenario: "CUSTOMER",
							values,
							confirmation: warning.confirmation ?? undefined,
						}),
					)
				).status,
			).toBe("CONFIRMATION_REQUIRED");
			await raw.customerDuplicateSettings.update({
				where: { scenario: "CUSTOMER" },
				data: { version: 3, rules: { ...warningPolicy.rules, name: "BLOCK" } },
			});
			expect(
				(
					await db.$transaction((tx) =>
						checkCustomerDuplicates(tx, {
							scenario: "CUSTOMER",
							values,
							confirmation: warning.confirmation ?? undefined,
						}),
					)
				).status,
			).toBe("BLOCKED");
			await raw.customerDuplicateSettings.update({
				where: { scenario: "CUSTOMER" },
				data: {
					version: 4,
					rules: { ...warningPolicy.rules, name: "IGNORE", email: "BLOCK" },
					emailMode: "SUFFIX",
				},
			});
			expect(
				(
					await check("CUSTOMER", {
						...values,
						email: ["new-person@protected.example.test"],
					})
				).blocked,
			).toEqual(["email"]);
			expect(
				(
					await check("CUSTOMER", {
						...values,
						email: ["new-person@sub.protected.example.test"],
					})
				).status,
			).toBe("CLEAR");
			await raw.customerDuplicateSettings.update({
				where: { scenario: "CUSTOMER" },
				data: { emailMode: "FULL" },
			});
			expect(
				(
					await check("CUSTOMER", {
						...values,
						email: ["new-person@protected.example.test"],
					})
				).status,
			).toBe("CLEAR");
			await raw.customerDuplicateSettings.update({
				where: { scenario: "CUSTOMER" },
				data: { rules: {} },
			});
			await expect(check("CUSTOMER")).rejects.toThrow();
		});
		await raw.customerDuplicateSettings.deleteMany();
		const concurrent = await Promise.allSettled(
			["first", "second"].map(() =>
				raw.$transaction(
					async (tx) => {
						await assertCustomerDuplicateAllowed(tx, {
							scenario: "CUSTOMER",
							values: { name: ["Concurrent duplicate fixture"] },
						});
						return tx.company.create({
							data: {
								name: "Concurrent duplicate fixture",
								ownerId: "writer",
								customerType: "CUSTOMER",
							},
						});
					},
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				),
			),
		);
		expect(
			concurrent.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			concurrent.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect(
			await raw.company.count({
				where: { name: "Concurrent duplicate fixture" },
			}),
		).toBe(1);
		const rejected = concurrent.find((result) => result.status === "rejected");
		if (rejected?.status !== "rejected")
			throw Error("Concurrent rejection required");
		if (rejected.reason instanceof CustomerDuplicateRejectedError)
			expect(rejected.reason.decision.status).toBe("BLOCKED");
		else {
			expect(rejected.reason).toBeInstanceOf(
				Prisma.PrismaClientKnownRequestError,
			);
			if (rejected.reason.code === "P2010")
				expect(rejected.reason.meta?.driverAdapterError?.cause?.kind).toBe(
					"TransactionWriteConflict",
				);
			else expect(rejected.reason.code).toBe("P2034");
		}
		await expect(
			raw.$transaction((tx) =>
				assertCustomerDuplicateAllowed(tx, {
					scenario: "CUSTOMER",
					values: { name: ["Concurrent duplicate fixture"] },
				}),
			),
		).rejects.toBeInstanceOf(CustomerDuplicateRejectedError);
		await raw.$transaction(async (tx) => {
			expect((await readCustomerDuplicatePolicy(tx, "LEAD")).version).toBe(0);
			await raw.$transaction(async (other) => {
				const [lock] = await other.$queryRaw<
					Array<{ locked: boolean }>
				>`SELECT pg_try_advisory_xact_lock(hashtext('customer-duplicate-policy:LEAD')) AS locked`;
				expect(lock?.locked).toBe(false);
			});
		});
		const settings = new CustomerDuplicateSettingsService(db);
		const original = defaultCustomerDuplicatePolicy("CUSTOMER");
		const leadPolicy = defaultCustomerDuplicatePolicy("LEAD");
		expect(
			customerDuplicatePolicy.safeParse({
				...leadPolicy,
				rules: { ...leadPolicy.rules, fax: "BLOCK" },
			}).success,
		).toBe(false);
		await expect(settings.read("writer")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(settings.save("writer", original)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await raw.customerDuplicateSettings.count()).toBe(0);
		const companyGrants = ["read", "create", "update"].map((action) => ({
			resource: "company",
			action,
			scope: "own",
		}));
		const settingsRead = { resource: "settings", action: "read", scope: "all" };
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: [...companyGrants, settingsRead] },
		});
		expect(
			(await settings.read("writer")).map((policy) => policy.scenario),
		).toEqual(["CUSTOMER", "LEAD"]);
		await expect(settings.save("writer", original)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					...companyGrants,
					settingsRead,
					{ resource: "settings", action: "manage", scope: "all" },
				],
			},
		});
		const saved = await settings.save("writer", original);
		expect(saved.version).toBe(1);
		expect((await settings.save("writer", saved)).version).toBe(1);
		expect(
			await raw.accessAudit.count({
				where: { action: "customer_duplicate.save" },
			}),
		).toBe(1);
		await expect(settings.save("writer", original)).rejects.toBeInstanceOf(
			ConflictException,
		);
		const next = customerDuplicatePolicy.parse({
			...saved,
			rules: { ...saved.rules, name: "WARN" },
		});
		expect((await settings.save("writer", next)).version).toBe(2);
		const audit = await raw.accessAudit.findFirstOrThrow({
			where: { action: "customer_duplicate.save" },
			orderBy: { createdAt: "desc" },
		});
		expect(audit.actorId).toBe("writer");
		expect(audit.before).toMatchObject({
			version: 1,
			rules: { name: "BLOCK" },
		});
		expect(audit.after).toMatchObject({ version: 2, rules: { name: "WARN" } });
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: companyGrants },
		});
		await expect(
			settings.save("writer", { ...next, version: 2 }),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			(
				await raw.customerDuplicateSettings.findUniqueOrThrow({
					where: { scenario: "CUSTOMER" },
				})
			).version,
		).toBe(2);
		expect(
			await raw.accessAudit.count({
				where: { action: "customer_duplicate.save" },
			}),
		).toBe(2);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					...companyGrants,
					settingsRead,
					{ resource: "settings", action: "manage", scope: "all" },
				],
			},
		});
		await raw.$executeRawUnsafe(
			'ALTER TABLE "accessAudit" ADD CONSTRAINT duplicate_audit_failure_fixture CHECK (false) NOT VALID',
		);
		await expect(
			settings.save("writer", { ...next, version: 2, emailMode: "SUFFIX" }),
		).rejects.toThrow();
		expect(
			(
				await raw.customerDuplicateSettings.findUniqueOrThrow({
					where: { scenario: "CUSTOMER" },
				})
			).emailMode,
		).toBe("FULL");
		expect(
			(
				await raw.customerDuplicateSettings.findUniqueOrThrow({
					where: { scenario: "CUSTOMER" },
				})
			).version,
		).toBe(2);
		await raw.$executeRawUnsafe(
			'ALTER TABLE "accessAudit" DROP CONSTRAINT duplicate_audit_failure_fixture',
		);
		const competing = await Promise.allSettled([
			settings.save("writer", { ...next, version: 2, emailMode: "SUFFIX" }),
			settings.save(
				"writer",
				customerDuplicatePolicy.parse({
					...next,
					version: 2,
					rules: { ...next.rules, phone: "IGNORE" },
				}),
			),
		]);
		expect(
			competing.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		const stale = competing.find((result) => result.status === "rejected");
		if (stale?.status !== "rejected")
			throw Error("Concurrent settings rejection required");
		expect(stale.reason).toBeInstanceOf(ConflictException);
		expect(
			(
				await raw.customerDuplicateSettings.findUniqueOrThrow({
					where: { scenario: "CUSTOMER" },
				})
			).version,
		).toBe(3);
		expect(
			await raw.accessAudit.count({
				where: { action: "customer_duplicate.save" },
			}),
		).toBe(3);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: companyGrants },
		});
		await raw.member.update({
			where: {
				organizationId_userId: {
					organizationId: WORKSPACE_ID,
					userId: "writer",
				},
			},
			data: { role: "owner" },
		});
		expect((await settings.read("writer"))[0]?.version).toBe(3);
		await raw.user.update({
			where: { id: "writer" },
			data: { disabledAt: new Date() },
		});
		await expect(settings.read("writer")).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		await expect(
			settings.save("writer", { ...next, version: 3 }),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			await raw.accessAudit.count({
				where: { action: "customer_duplicate.save" },
			}),
		).toBe(3);
		await raw.user.update({
			where: { id: "writer" },
			data: { disabledAt: null },
		});
		await raw.member.update({
			where: {
				organizationId_userId: {
					organizationId: WORKSPACE_ID,
					userId: "writer",
				},
			},
			data: { role: "member" },
		});
		const writeGrants = [
			...companyGrants,
			...["read", "create", "update"].map((action) => ({
				resource: "contact",
				action,
				scope: "own",
			})),
			settingsRead,
			{ resource: "settings", action: "manage", scope: "all" },
		];
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: writeGrants },
		});
		await settings.save("writer", { ...original, version: 3 });
		let notifications = 0;
		const companies = new CompaniesService(
			db,
			{
				companyCreated: async () => {
					notifications++;
				},
				contactCreated: async () => {
					notifications++;
				},
			} as never,
			{} as never,
			{ backfill: async () => {} } as never,
			{} as never,
			{} as never,
		);
		const createScope = await new AccessService(db).requestContext(
			"writer",
			"companies.create",
			true,
		);
		const updateScope = await new AccessService(db).requestContext(
			"writer",
			"companies.update",
			true,
		);
		if (!createScope || !updateScope) throw Error("Write contexts required");
		const counts = async () => ({
			companies: await raw.company.count(),
			contacts: await raw.contact.count(),
			history: await raw.customerHistoryEvent.count(),
			sequence:
				(
					await raw.customerNumberSequence.findUnique({
						where: { id: WORKSPACE_ID },
					})
				)?.value.toString() ?? null,
		});
		const initialCounts = await counts();
		await expect(
			withAccess(createScope, () =>
				companies.create(
					{
						name: "Protected fixture",
						customerType: "CUSTOMER",
						mainProductCategoryIds: ["32"],
					},
					"writer",
				),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await counts()).toEqual(initialCounts);
		await expect(
			withAccess(createScope, () =>
				companies.create(
					{
						name: "Unique contact rollback",
						customerType: "CUSTOMER",
						contact: { firstName: "Rejected contact", phone: "009876" },
					},
					"writer",
				),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await counts()).toEqual(initialCounts);
		expect(notifications).toBe(0);
		const editable = await withAccess(createScope, () =>
			companies.create(
				{ name: "Editable own", customerType: "CUSTOMER" },
				"writer",
			),
		);
		const beforeUpdate = await counts();
		await expect(
			withAccess(updateScope, () =>
				companies.update(
					editable.id,
					{ name: "Protected fixture", customerNumber: "900" },
					"writer",
				),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await counts()).toEqual(beforeUpdate);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: editable.id } }))
				.name,
		).toBe("Editable own");
		await expect(
			withAccess(updateScope, () =>
				companies.update(
					protectedCompany.id,
					{ name: "Unauthorized change" },
					"writer",
				),
			),
		).rejects.toThrow();
		expect(
			(
				await raw.company.findUniqueOrThrow({
					where: { id: protectedCompany.id },
				})
			).name,
		).toBe("Protected fixture");
		const warn = customerDuplicatePolicy.parse({
			...original,
			version: 4,
			rules: { ...original.rules, name: "WARN" },
		});
		await settings.save("writer", warn);
		let challenge: z.infer<typeof customerDuplicateConfirmation> | undefined;
		try {
			await withAccess(createScope, () =>
				companies.create(
					{
						name: "Protected fixture",
						customerType: "CUSTOMER",
						customerNumber: "C-WARN",
					},
					"writer",
				),
			);
			throw Error("Warning must require confirmation");
		} catch (error) {
			expect(error).toBeInstanceOf(ConflictException);
			if (!(error instanceof ConflictException)) throw error;
			const response = z
				.object({
					duplicate: z.object({
						status: z.literal("CONFIRMATION_REQUIRED"),
						confirmation: customerDuplicateConfirmation,
					}),
				})
				.parse(error.getResponse());
			challenge = response.duplicate.confirmation;
		}
		expect(await counts()).toEqual(beforeUpdate);
		const confirmed = await withAccess(createScope, () =>
			companies.create(
				{
					name: "Protected fixture",
					customerType: "CUSTOMER",
					customerNumber: "C-WARN",
					duplicateConfirmation: challenge,
				},
				"writer",
			),
		);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: confirmed.id } }))
				.customerNumber,
		).toBe("C-WARN");
		expect(notifications).toBe(2);
		const contactAgent = {
			contactCreated: async () => {
				notifications++;
			},
		};
		const contacts = new ContactsService(
			db,
			new CompanyDirectoryService(db, {} as never),
			contactAgent as never,
			{ isQueued: async () => false } as never,
			{} as never,
		);
		const contactCreateScope = await new AccessService(db).requestContext(
			"writer",
			"contacts.create",
			true,
		);
		const contactUpdateScope = await new AccessService(db).requestContext(
			"writer",
			"contacts.update",
			true,
		);
		if (!contactCreateScope || !contactUpdateScope)
			throw Error("Contact contexts required");
		const beforeContacts = await counts();
		await expect(
			withAccess(contactCreateScope, () =>
				contacts.create(
					{
						firstName: "Blocked phone",
						phone: "009876",
						companyId: editable.id,
					},
					"writer",
				),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await counts()).toEqual(beforeContacts);
		expect(notifications).toBe(2);
		const editableContact = await withAccess(contactCreateScope, () =>
			contacts.create(
				{
					firstName: "Editable contact",
					nickname: "Contact alias",
					phone: "fresh-phone",
					companyId: editable.id,
				},
				"writer",
			),
		);
		expect(editableContact.nickname).toBe("Contact alias");
		const quickContact = async (query: string) => {
			const result = await withAccess(contactUpdateScope, () =>
				new SearchService(db).quick(query),
			);
			return result.hits.find(
				(hit) => hit.kind === "contact" && hit.id === editableContact.id,
			);
		};
		expect((await quickContact("Contact alias"))?.label).toBe("Contact alias");
		const companion = await raw.contact.create({
			data: {
				firstName: "Companion legacy name",
				nickname: "Companion alias",
				companyId: editable.id,
				ownerId: "writer",
			},
		});
		try {
			const detail = await withAccess(contactUpdateScope, () =>
				contacts.byId(editableContact.id, "writer"),
			);
			expect(
				detail.relationship.colleagues.find((row) => row.id === companion.id)
					?.name,
			).toBe("Companion alias");
			await raw.contact.update({
				where: { id: companion.id },
				data: { nickname: "" },
			});
			const cleared = await withAccess(contactUpdateScope, () =>
				contacts.byId(editableContact.id, "writer"),
			);
			expect(
				cleared.relationship.colleagues.find((row) => row.id === companion.id)
					?.name,
			).toBe("");
		} finally {
			await raw.contact.delete({ where: { id: companion.id } });
		}
		await withAccess(contactUpdateScope, () =>
			contacts.update(editableContact.id, { nickname: "" }, "writer"),
		);
		await withAccess(contactUpdateScope, () =>
			contacts.update(editableContact.id, { nickname: "" }, "writer"),
		);
		expect(
			await raw.customerHistoryEvent.count({
				where: { contactId: editableContact.id, kind: "CONTACT_EDIT" },
			}),
		).toBe(1);
		expect(
			await raw.contact.findUniqueOrThrow({
				where: { id: editableContact.id },
				select: { firstName: true, lastName: true, nickname: true },
			}),
		).toEqual({ firstName: "Editable contact", lastName: null, nickname: "" });
		expect(await quickContact("Contact alias")).toBeUndefined();
		expect((await quickContact("Editable contact"))?.label).toBe("Unnamed");
		await withAccess(contactUpdateScope, () =>
			contacts.update(editableContact.id, { nickname: null }, "writer"),
		);
		expect((await quickContact("Editable contact"))?.label).toBe(
			"Editable contact",
		);
		expect(
			await raw.customerHistoryEvent.count({
				where: { contactId: editableContact.id, kind: "CONTACT_EDIT" },
			}),
		).toBe(2);
		const historyService = new CustomerHistoryService(db);
		const nicknameTimeline = async () => {
			const context = await new AccessService(db).requestContext(
				"writer",
				"companies.operationHistory",
				true,
			);
			if (!context) throw Error("History context required");
			return withAccess(context, () =>
				historyService.timeline("writer", {
					companyId: editable.id,
					pageSize: 20,
				}),
			);
		};
		expect(
			(await nicknameTimeline()).rows.filter(
				(row) => row.source === "CUSTOMER" && row.kind === "CONTACT_EDIT",
			),
		).toHaveLength(2);
		try {
			await raw.accessRole.update({
				where: { id: "writer-role" },
				data: {
					grants: writeGrants.filter(
						(grant) =>
							!(grant.resource === "contact" && grant.action === "read"),
					),
				},
			});
			expect(
				(await nicknameTimeline()).rows.filter(
					(row) =>
						row.source === "CUSTOMER" &&
						(row.kind === "CONTACT_EDIT" || row.kind === "CONTACT_CREATE"),
				),
			).toHaveLength(0);
		} finally {
			await raw.accessRole.update({
				where: { id: "writer-role" },
				data: { grants: writeGrants },
			});
		}
		await expect(
			withAccess(contactUpdateScope, () =>
				contacts.update(editableContact.id, { phone: "009876" }, "writer"),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: editableContact.id },
				})
			).phone,
		).toBe("fresh-phone");
		const currentPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "CUSTOMER",
			),
		);
		const contactWarnPolicy = customerDuplicatePolicy.parse({
			...currentPolicy,
			rules: { ...currentPolicy.rules, contactPhone: "WARN" },
		});
		await settings.save("writer", contactWarnPolicy);
		let contactChallenge:
			| z.infer<typeof customerDuplicateConfirmation>
			| undefined;
		const warnCounts = await counts();
		try {
			await withAccess(contactCreateScope, () =>
				contacts.create(
					{
						firstName: "Confirmed phone",
						phone: "009876",
						companyId: editable.id,
					},
					"writer",
				),
			);
			throw Error("Contact warning must reject");
		} catch (error) {
			if (!(error instanceof ConflictException)) throw error;
			contactChallenge = z
				.object({
					duplicate: z.object({ confirmation: customerDuplicateConfirmation }),
				})
				.parse(error.getResponse()).duplicate.confirmation;
		}
		expect(await counts()).toEqual(warnCounts);
		const confirmedContact = await withAccess(contactCreateScope, () =>
			contacts.create(
				{
					firstName: "Confirmed phone",
					phone: "009876",
					companyId: editable.id,
					duplicateConfirmation: contactChallenge,
				},
				"writer",
			),
		);
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: confirmedContact.id },
				})
			).phone,
		).toBe("009876");
		expect(notifications).toBe(4);
		const mailThread = await raw.emailThread.create({
			data: {
				rootMessageId: "duplicate-intake@fixture.invalid",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messages: {
					create: {
						rfcMessageId: "duplicate-intake-message@fixture.invalid",
						syncedByUserId: "writer",
						direction: "INBOUND",
						fromEmail: "mail@duplicate-intake.fixture.invalid",
						recipients: [],
						sentAt: new Date(),
					},
				},
			},
		});
		const intake = new MailLeadIntakeService(
			db,
			{} as never,
			{
				contactCreated: async () => {},
				companyCreated: async () => {},
			} as never,
			{ touch: async () => {} } as never,
		);
		const mailInput = {
			threadId: mailThread.id,
			companyName: "Protected fixture",
			email: "mail@duplicate-intake.fixture.invalid",
			firstName: "Mail",
			leadSource: null,
		};
		const mailCounts = await counts();
		await expect(
			intake.createCustomerFromThreadManual(mailThread.id, mailInput, "writer"),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await counts()).toEqual(mailCounts);
		expect(
			(
				await raw.emailThread.findUniqueOrThrow({
					where: { id: mailThread.id },
				})
			).companyId,
		).toBeNull();
		expect(
			await raw.activity.count({ where: { emailThreadId: mailThread.id } }),
		).toBe(0);
		const leadBefore = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "LEAD",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...leadBefore,
				rules: { ...leadBefore.rules, name: "WARN" },
			}),
		);
		await raw.customerSource.upsert({
			where: { normalizedName: "email" },
			create: {
				name: "Email",
				normalizedName: "email",
				targets: ["LEAD"],
				createdById: "writer",
			},
			update: { enabled: true, targets: ["LEAD"] },
		});
		const automaticIntake = new MailLeadIntakeService(
			db,
			{
				extract: async () => ({
					name: mailInput.companyName,
					domain: "duplicate-intake.fixture.invalid",
					email: mailInput.email,
					personName: "Mail",
					phone: null,
					leadSource: "Email",
					productInterest: null,
				}),
			} as never,
			{} as never,
			{} as never,
		);
		expect(
			await automaticIntake.createCustomerFromThread(mailThread.id, "writer"),
		).toEqual({ status: "needs-review" });
		expect(await counts()).toEqual(mailCounts);
		expect(
			(
				await raw.emailThread.findUniqueOrThrow({
					where: { id: mailThread.id },
				})
			).companyId,
		).toBeNull();
		let mailChallenge:
			| z.infer<typeof customerDuplicateConfirmation>
			| undefined;
		try {
			await intake.createCustomerFromThreadManual(
				mailThread.id,
				mailInput,
				"writer",
			);
			throw Error("Mail warning must require confirmation");
		} catch (error) {
			if (!(error instanceof ConflictException)) throw error;
			mailChallenge = z
				.object({
					duplicate: z.object({ confirmation: customerDuplicateConfirmation }),
				})
				.parse(error.getResponse()).duplicate.confirmation;
		}
		expect(await counts()).toEqual(mailCounts);
		const confirmedMail = await intake.createCustomerFromThreadManual(
			mailThread.id,
			{ ...mailInput, duplicateConfirmation: mailChallenge },
			"writer",
		);
		expect(confirmedMail.status).toBe("created");
		if (confirmedMail.status !== "created")
			throw Error("Confirmed mail required");
		expect(
			(
				await raw.emailThread.findUniqueOrThrow({
					where: { id: mailThread.id },
				})
			).companyId,
		).toBe(confirmedMail.companyId);
		expect(
			await raw.activity.count({ where: { emailThreadId: mailThread.id } }),
		).toBe(1);
		await raw.company.update({
			where: { id: editable.id },
			data: { domain: "existing-mail.fixture.invalid" },
		});
		const existingMailThread = await raw.emailThread.create({
			data: {
				rootMessageId: "existing-duplicate-intake@fixture.invalid",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messages: {
					create: {
						rfcMessageId: "existing-duplicate-intake-message@fixture.invalid",
						syncedByUserId: "writer",
						direction: "INBOUND",
						fromEmail: "mail@existing-mail.fixture.invalid",
						recipients: [],
						sentAt: new Date(),
					},
				},
			},
		});
		const existingMailInput = {
			threadId: existingMailThread.id,
			companyName: "Unused name",
			domain: "existing-mail.fixture.invalid",
			email: "mail@existing-mail.fixture.invalid",
			firstName: "Existing customer contact",
			phone: "009876",
			leadSource: null,
		};
		const beforeExistingMail = await counts();
		let existingMailChallenge:
			| z.infer<typeof customerDuplicateConfirmation>
			| undefined;
		try {
			await intake.createCustomerFromThreadManual(
				existingMailThread.id,
				existingMailInput,
				"writer",
			);
			throw Error(
				"Existing customer contact warning must require confirmation",
			);
		} catch (error) {
			if (!(error instanceof ConflictException)) throw error;
			existingMailChallenge = z
				.object({
					duplicate: z.object({
						warnings: z.array(z.string()),
						confirmation: customerDuplicateConfirmation,
					}),
				})
				.parse(error.getResponse()).duplicate.confirmation;
		}
		expect(await counts()).toEqual(beforeExistingMail);
		expect(
			(
				await raw.emailThread.findUniqueOrThrow({
					where: { id: existingMailThread.id },
				})
			).companyId,
		).toBeNull();
		const existingMailSaved = await intake.createCustomerFromThreadManual(
			existingMailThread.id,
			{ ...existingMailInput, duplicateConfirmation: existingMailChallenge },
			"writer",
		);
		expect(existingMailSaved.status).toBe("matched");
		expect(
			"companyId" in existingMailSaved ? existingMailSaved.companyId : null,
		).toBe(editable.id);
		expect(await raw.company.count()).toBe(beforeExistingMail.companies);
		await raw.company.create({
			data: {
				name: "duplicate-google.example.test",
				customerType: "CUSTOMER",
				ownerId: "hidden",
			},
		});
		let googleNotifications = 0;
		const googleAgent = {
			companyCreated: async () => {
				googleNotifications++;
			},
			contactCreated: async () => {
				googleNotifications++;
			},
		};
		let googleInferredCreates = 0;
		const googleDirectory = new CompanyDirectoryService(
			db,
			googleAgent as never,
		);
		const inferGoogleCompany =
			googleDirectory.companyForEmailInTransaction.bind(googleDirectory);
		googleDirectory.companyForEmailInTransaction = async (...args) => {
			const inferred = await inferGoogleCompany(...args);
			if (inferred.createdDomain) googleInferredCreates++;
			return inferred;
		};
		const google = new GoogleMatchService(
			db,
			googleDirectory,
			googleAgent as never,
			{
				record: async () => {
					googleNotifications++;
				},
			} as never,
		);
		const beforeGoogle = await counts();
		const googleResult = await google.resolve(
			{
				participants: [
					{
						email: "new@duplicate-google.example.test",
						name: "Google fixture",
					},
				],
				allowCreate: true,
				source: "EMAIL",
				ownerId: "writer",
			},
			{
				ourAddresses: new Set(),
				ourDomains: new Set(),
				suppressedDomains: new Set(),
				suppressedEmails: new Set(),
			},
		);
		expect(googleResult.companyId).toBeNull();
		expect(googleInferredCreates).toBe(1);
		expect(googleResult.contactId).toBeNull();
		expect(await counts()).toEqual(beforeGoogle);
		expect(googleNotifications).toBe(0);
		await raw.company.update({
			where: { id: editable.id },
			data: { domain: "google-existing.example.test" },
		});
		await raw.company.create({
			data: {
				name: "Google suffix fixture",
				customerType: "CUSTOMER",
				ownerId: "hidden",
				email: "hidden@google-existing.example.test",
			},
		});
		const beforeSuffixPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "CUSTOMER",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...beforeSuffixPolicy,
				emailMode: "SUFFIX",
				rules: { ...beforeSuffixPolicy.rules, email: "WARN" },
			}),
		);
		const beforeGoogleContact = await counts();
		const googleContactResult = await google.resolve(
			{
				participants: [
					{
						email: "sync-only@google-existing.example.test",
						name: "New sync contact",
					},
				],
				allowCreate: true,
				source: "CALENDAR",
				ownerId: "writer",
			},
			{
				ourAddresses: new Set(),
				ourDomains: new Set(),
				suppressedDomains: new Set(),
				suppressedEmails: new Set(),
			},
		);
		expect(googleContactResult.companyId).toBe(editable.id);
		expect(googleContactResult.contactId).toBeNull();
		expect(await counts()).toEqual(beforeGoogleContact);
		expect(googleNotifications).toBe(0);
		const agentMailThread = await raw.emailThread.create({
			data: {
				rootMessageId: "agent-duplicate@fixture.invalid",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messages: {
					create: {
						rfcMessageId: "agent-duplicate-message@fixture.invalid",
						syncedByUserId: "writer",
						direction: "INBOUND",
						fromEmail: "buyer@agent-duplicate.example.test",
						recipients: [],
						sentAt: new Date(),
					},
				},
			},
		});
		const beforeAgentMail = await counts();
		const agentMailResult = await fileMailThread(
			{
				threadId: agentMailThread.id,
				category: "INQUIRY",
				evidence: "Owned duplicate fixture",
				newCustomer: {
					name: "Protected fixture",
					email: "buyer@agent-duplicate.example.test",
					personName: "Agent fixture",
				},
			},
			"writer",
			true,
			raw,
			false,
		);
		expect(agentMailResult.filed).toBe(false);
		if (agentMailResult.filed) throw Error("Duplicate Agent filing must stop");
		expect(agentMailResult.reason).toContain("重复客户信息");
		expect(await counts()).toEqual(beforeAgentMail);
		expect(
			(
				await raw.emailThread.findUniqueOrThrow({
					where: { id: agentMailThread.id },
				})
			).companyId,
		).toBeNull();
		expect(
			await raw.activity.count({
				where: { emailThreadId: agentMailThread.id },
			}),
		).toBe(0);
		if (!createCompanyTool.execute) throw Error("Agent create tool required");
		const beforeAgentTool = await counts();
		const agentToolResult = await createCompanyTool.execute(
			{ name: "Protected fixture", customerType: "CUSTOMER" },
			{
				session: {
					auth: { current: { principalType: "user", principalId: "writer" } },
				},
			} as never,
		);
		expect(agentToolResult).toMatchObject({ created: false });
		expect("reason" in agentToolResult ? agentToolResult.reason : null).toBe(
			"存在重复客户信息，请确认后保存",
		);
		expect(await counts()).toEqual(beforeAgentTool);
		const importAccess = new AccessService(db);
		const factLead = await raw.company.create({
			data: {
				name: "Agent fact target",
				customerType: "LEAD",
				ownerId: "writer",
			},
		});
		const factContact = await raw.contact.create({
			data: {
				firstName: "Fact target",
				companyId: factLead.id,
				ownerId: "writer",
				twitterUrl: "https://x.com/original_fact_fixture",
			},
		});
		const originalFact = await raw.contactFact.create({
			data: {
				contactId: factContact.id,
				field: "twitterUrl",
				value: "https://x.com/original_fact_fixture",
				score: 0.95,
				band: "VERIFIED",
				evidence: [],
				method: "fixture",
				status: "APPLIED",
			},
		});
		const hiddenFactLead = await raw.company.create({
			data: {
				name: "Hidden fact source",
				customerType: "CUSTOMER",
				ownerId: "hidden",
			},
		});
		await raw.contact.create({
			data: {
				firstName: "Hidden fact identity",
				companyId: hiddenFactLead.id,
				ownerId: "hidden",
				twitterUrl: "https://x.com/duplicate_fact_fixture",
			},
		});
		const factPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "LEAD",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...factPolicy,
				rules: { ...factPolicy.rules, socialPlatform: "WARN" },
			}),
		);
		const beforeFactCount = await raw.contactFact.count();
		const factResult = await recordFact(
			{
				contactId: factContact.id,
				field: "twitterUrl",
				value: "https://x.com/duplicate_fact_fixture",
				evidence: [
					{ kind: "profile.email-match", detail: "Owned fixture evidence" },
				],
				method: "fixture",
			},
			(tx) =>
				assertAgentWrite(
					{
						auth: { current: { principalType: "user", principalId: "writer" } },
					} as never,
					{ contactId: factContact.id },
					tx,
				),
		);
		expect(factResult).toMatchObject({
			stored: false,
			applied: false,
			reason: "存在重复客户信息，请确认后保存",
		});
		expect(await raw.contactFact.count()).toBe(beforeFactCount);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: factContact.id } }))
				.twitterUrl,
		).toBe("https://x.com/original_fact_fixture");
		expect(JSON.stringify(factResult)).not.toContain("Hidden fact identity");
		expect(
			(
				await raw.contactFact.findUniqueOrThrow({
					where: { id: originalFact.id },
				})
			).status,
		).toBe("APPLIED");
		expect(
			(
				await raw.contactFact.findUniqueOrThrow({
					where: { id: originalFact.id },
				})
			).supersededAt,
		).toBeNull();
		const uniqueFact = await recordFact(
			{
				contactId: factContact.id,
				field: "twitterUrl",
				value: "https://x.com/unique_agent_fact_fixture",
				evidence: [
					{ kind: "profile.email-match", detail: "Owned unique fixture" },
				],
				method: "fixture",
			},
			(tx) =>
				assertAgentWrite(
					{
						auth: { current: { principalType: "user", principalId: "writer" } },
					} as never,
					{ contactId: factContact.id },
					tx,
				),
		);
		expect(uniqueFact).toMatchObject({ stored: true, applied: true });
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: factContact.id } }))
				.twitterUrl,
		).toBe("https://x.com/unique_agent_fact_fixture");
		expect(
			(
				await raw.contactFact.findUniqueOrThrow({
					where: { id: originalFact.id },
				})
			).status,
		).toBe("SUPERSEDED");
		const importer = new CustomerImportService(db, importAccess);
		const moveTarget = await raw.company.create({
			data: {
				name: "Agent move target",
				customerType: "LEAD",
				ownerId: "writer",
			},
		});
		await raw.contact.update({
			where: { id: factContact.id },
			data: { phone: "009876" },
		});
		await raw.contactFact.createMany({
			data: [
				{
					contactId: factContact.id,
					field: "employer",
					value: "Old fixture employer",
					score: 0.95,
					band: "VERIFIED",
					evidence: [],
					method: "fixture",
					status: "SUPERSEDED",
					supersededAt: new Date(),
				},
				{
					contactId: factContact.id,
					field: "employer",
					value: "New fixture employer",
					score: 0.95,
					band: "VERIFIED",
					evidence: [],
					method: "fixture",
					status: "APPLIED",
				},
			],
		});
		const movePolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "LEAD",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...movePolicy,
				rules: { ...movePolicy.rules, contactPhone: "BLOCK" },
			}),
		);
		const beforeMoveActivity = await raw.activity.count();
		const refusedMove = await recordJobChange(
			{ contactId: factContact.id, moveToCompanyId: moveTarget.id },
			{
				auth: { current: { principalType: "user", principalId: "writer" } },
			} as never,
		);
		expect(refusedMove).toMatchObject({
			raised: false,
			reason: "存在重复客户信息，当前判重设置不允许保存",
		});
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: factContact.id } }))
				.companyId,
		).toBe(factLead.id);
		expect(await raw.activity.count()).toBe(beforeMoveActivity);
		await raw.contact.update({
			where: { id: factContact.id },
			data: { phone: "unique-agent-move-phone" },
		});
		const acceptedMove = await recordJobChange(
			{ contactId: factContact.id, moveToCompanyId: moveTarget.id },
			{
				auth: { current: { principalType: "user", principalId: "writer" } },
			} as never,
		);
		expect(acceptedMove).toMatchObject({ raised: true, moved: true });
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: factContact.id } }))
				.companyId,
		).toBe(moveTarget.id);
		expect(await raw.activity.count()).toBe(beforeMoveActivity + 1);
		const importWriter = new CustomerImportWriterService(db, importAccess);
		const importRunner = new CustomerImportRunnerService(
			db,
			importAccess,
			importWriter,
			{
				companyCreated: async () => {},
				contactCreated: async () => {},
			} as never,
		);
		const importInput = {
			csv: "Name\nProtected fixture",
			mapping: [{ field: "name" as const, column: 0 }],
		};
		const importPreview = await importer.preview("writer", importInput);
		expect(importPreview.valid).toBe(1);
		const importJob = await importer.start("writer", {
			...importInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: importPreview.rows
				.filter((row) => row.valid)
				.map((row) => row.recordNumber),
		});
		const beforeImportPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "LEAD",
			),
		);
		const warningImportJob = await importer.start("writer", {
			...importInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...beforeImportPolicy,
				rules: { ...beforeImportPolicy.rules, name: "WARN" },
			}),
		);
		const beforeWarningImport = await counts();
		let importConfirmation:
			| z.infer<typeof customerDuplicateConfirmation>
			| undefined;
		try {
			await importRunner.run("writer", warningImportJob.id);
			throw new Error("Expected import duplicate warning");
		} catch (error) {
			expect(error).toBeInstanceOf(ConflictException);
			if (!(error instanceof ConflictException)) throw error;
			const rejection = z
				.object({
					duplicate: z.object({ confirmation: customerDuplicateConfirmation }),
				})
				.parse(error.getResponse());
			importConfirmation = rejection.duplicate.confirmation;
		}
		expect(await counts()).toEqual(beforeWarningImport);
		const warningRow = await raw.customerImportRow.findFirstOrThrow({
			where: { jobId: warningImportJob.id },
		});
		expect(warningRow.status).toBe("PENDING");
		await expect(
			importRunner.run("writer", warningImportJob.id, {
				rowId: "unrelated-import-row",
				confirmation: importConfirmation,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await counts()).toEqual(beforeWarningImport);
		const pendingImportPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "LEAD",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...pendingImportPolicy,
				rules: {
					...pendingImportPolicy.rules,
					website:
						pendingImportPolicy.rules.website === "IGNORE" ? "WARN" : "IGNORE",
				},
			}),
		);
		try {
			await importRunner.run("writer", warningImportJob.id, {
				rowId: warningRow.id,
				confirmation: importConfirmation,
			});
			throw new Error("Expected stale import confirmation rejection");
		} catch (error) {
			expect(error).toBeInstanceOf(ConflictException);
			if (!(error instanceof ConflictException)) throw error;
			const renewed = z
				.object({
					duplicate: z.object({ confirmation: customerDuplicateConfirmation }),
				})
				.parse(error.getResponse()).duplicate.confirmation;
			expect(renewed.version).toBeGreaterThan(importConfirmation.version);
			importConfirmation = renewed;
		}
		expect(await counts()).toEqual(beforeWarningImport);
		await importRunner.run("writer", warningImportJob.id, {
			rowId: warningRow.id,
			confirmation: importConfirmation,
		});
		expect(
			(
				await raw.customerImportRow.findUniqueOrThrow({
					where: { id: warningRow.id },
				})
			).status,
		).toBe("IMPORTED");
		const latestImportPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "LEAD",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...latestImportPolicy,
				rules: { ...latestImportPolicy.rules, name: "BLOCK" },
			}),
		);
		const beforeDuplicateImport = await counts();
		await importRunner.run("writer", importJob.id);
		expect(await counts()).toEqual(beforeDuplicateImport);
		const failedImportRow = await raw.customerImportRow.findFirstOrThrow({
			where: { jobId: importJob.id },
		});
		expect(failedImportRow.status).toBe("FAILED");
		expect(failedImportRow.companyId).toBeNull();
		expect(JSON.stringify(failedImportRow.errors)).toContain("重复客户信息");
		const identityPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "CUSTOMER",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...identityPolicy,
				rules: {
					...identityPolicy.rules,
					name: "IGNORE",
					website: "WARN",
					email: "WARN",
				},
			}),
		);
		const identityInput = {
			name: "Manual repeated identity fixture",
			customerType: "CUSTOMER" as const,
			domain: "protected.example.test",
			contact: {
				firstName: "New repeated identity",
				email: "buyer@protected.example.test",
			},
		};
		const beforeIdentityCreate = await counts();
		let identityConfirmation:
			| z.infer<typeof customerDuplicateConfirmation>
			| undefined;
		try {
			await withAccess(createScope, () =>
				companies.create(identityInput, "writer"),
			);
			throw Error("Expected identity warning");
		} catch (error) {
			expect(error).toBeInstanceOf(ConflictException);
			if (!(error instanceof ConflictException)) throw error;
			identityConfirmation = z
				.object({
					duplicate: z.object({ confirmation: customerDuplicateConfirmation }),
				})
				.parse(error.getResponse()).duplicate.confirmation;
		}
		expect(await counts()).toEqual(beforeIdentityCreate);
		const repeatedCompany = await withAccess(createScope, () =>
			companies.create(
				{ ...identityInput, duplicateConfirmation: identityConfirmation },
				"writer",
			),
		);
		expect(repeatedCompany.id).not.toBe(protectedCompany.id);
		const repeatedContact = await raw.contact.findFirstOrThrow({
			where: { companyId: repeatedCompany.id },
		});
		expect(repeatedContact.firstName).toBe("New repeated identity");
		expect(
			await raw.contact.count({
				where: {
					companyId: protectedCompany.id,
					email: "buyer@protected.example.test",
				},
			}),
		).toBe(1);
		const currentIdentityPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "CUSTOMER",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...currentIdentityPolicy,
				rules: {
					...currentIdentityPolicy.rules,
					website: "IGNORE",
					email: "IGNORE",
				},
			}),
		);
		const ignoredCompany = await withAccess(createScope, () =>
			companies.create(
				{ ...identityInput, name: "Ignored repeated identity fixture" },
				"writer",
			),
		);
		expect(ignoredCompany.id).not.toBe(repeatedCompany.id);
		const ignoredContact = await withAccess(contactCreateScope, () =>
			contacts.create(
				{
					firstName: "Explicit duplicate email fixture",
					companyId: editable.id,
					email: "buyer@protected.example.test",
				},
				"writer",
			),
		);
		expect(ignoredContact.id).not.toBe(repeatedContact.id);
		const agentIdentityInput = {
			...identityInput,
			name: "Agent ignored repeated identity",
		};
		const agentIgnoredIdentity = await createCompanyTool.execute(
			agentIdentityInput,
			{
				session: {
					auth: { current: { principalType: "user", principalId: "writer" } },
				},
			} as never,
		);
		assertSingleToolResult(agentIgnoredIdentity);
		expect(agentIgnoredIdentity.created).toBe(true);
		if (!agentIgnoredIdentity.created)
			throw Error("Ignored Agent identity should create");
		expect(agentIgnoredIdentity.companyId).not.toBe(protectedCompany.id);
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: agentIgnoredIdentity.contactId! },
				})
			).companyId,
		).toBe(agentIgnoredIdentity.companyId);
		expect(
			await raw.contact.count({
				where: {
					companyId: protectedCompany.id,
					email: "buyer@protected.example.test",
				},
			}),
		).toBe(1);
		const contactEmailPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "CUSTOMER",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...contactEmailPolicy,
				rules: { ...contactEmailPolicy.rules, email: "WARN" },
			}),
		);
		const beforeAgentIdentityWarning = await counts();
		const agentWarnedIdentity = await createCompanyTool.execute(
			{ ...agentIdentityInput, name: "Agent warned repeated identity" },
			{
				session: {
					auth: { current: { principalType: "user", principalId: "writer" } },
				},
			} as never,
		);
		expect(agentWarnedIdentity).toEqual({
			created: false,
			reason: "存在重复客户信息，请确认后保存",
		});
		expect(await counts()).toEqual(beforeAgentIdentityWarning);
		const warnedContactInput = {
			firstName: "Confirmed contact email fixture",
			companyId: editable.id,
			email: "buyer@protected.example.test",
		};
		const beforeWarnedContact = await counts();
		let warnedContactConfirmation:
			| z.infer<typeof customerDuplicateConfirmation>
			| undefined;
		try {
			await withAccess(contactCreateScope, () =>
				contacts.create(warnedContactInput, "writer"),
			);
			throw Error("Expected contact email warning");
		} catch (error) {
			expect(error).toBeInstanceOf(ConflictException);
			if (!(error instanceof ConflictException)) throw error;
			warnedContactConfirmation = z
				.object({
					duplicate: z.object({ confirmation: customerDuplicateConfirmation }),
				})
				.parse(error.getResponse()).duplicate.confirmation;
		}
		expect(await counts()).toEqual(beforeWarnedContact);
		const warnedContact = await withAccess(contactCreateScope, () =>
			contacts.create(
				{
					...warnedContactInput,
					duplicateConfirmation: warnedContactConfirmation,
				},
				"writer",
			),
		);
		expect(warnedContact.id).not.toBe(ignoredContact.id);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: warnedContact.id } }))
				.companyId,
		).toBe(editable.id);
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: repeatedContact.id },
				})
			).companyId,
		).toBe(repeatedCompany.id);
		const importedIdentityPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "CUSTOMER",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...importedIdentityPolicy,
				rules: {
					...importedIdentityPolicy.rules,
					website: "IGNORE",
					email: "IGNORE",
				},
			}),
		);
		const importedIdentityInput = {
			csv: "Name,Domain,Contact,Email,Type\nImport Alpha,import-duplicate.example.test,Alpha,same@import-duplicate.example.test,CUSTOMER\nImport Beta,import-duplicate.example.test,Beta,same@import-duplicate.example.test,CUSTOMER",
			mapping: [
				{ field: "name" as const, column: 0 },
				{ field: "domain" as const, column: 1 },
				{ field: "contactFirstName" as const, column: 2 },
				{ field: "contactEmail" as const, column: 3 },
				{ field: "customerType" as const, column: 4 },
			],
		};
		const importedIdentityPreview = await importer.preview(
			"writer",
			importedIdentityInput,
		);
		expect(importedIdentityPreview.valid).toBe(2);
		const importedIdentityJob = await importer.start("writer", {
			...importedIdentityInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2, 3],
		});
		expect(
			(await importRunner.run("writer", importedIdentityJob.id)).imported,
		).toBe(2);
		expect(
			await raw.company.count({
				where: { domain: "import-duplicate.example.test" },
			}),
		).toBe(2);
		expect(
			await raw.contact.count({
				where: { email: "same@import-duplicate.example.test" },
			}),
		).toBe(2);
		const blockingImportPolicy = customerDuplicatePolicy.parse(
			(await settings.read("writer")).find(
				(policy) => policy.scenario === "CUSTOMER",
			),
		);
		await settings.save(
			"writer",
			customerDuplicatePolicy.parse({
				...blockingImportPolicy,
				rules: {
					...blockingImportPolicy.rules,
					website: "BLOCK",
					email: "BLOCK",
				},
			}),
		);
		const blockedIdentityJob = await importer.start("writer", {
			...importedIdentityInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2, 3],
		});
		const beforeBlockedIdentities = await counts();
		expect(
			(await importRunner.run("writer", blockedIdentityJob.id)).failed,
		).toBe(2);
		expect(await counts()).toEqual(beforeBlockedIdentities);
		const mergeKeep = await raw.company.create({
			data: {
				name: "Merge keep fixture",
				ownerId: "writer",
				industry: "keep-industry",
			},
		});
		const mergeBusinessType = await raw.customerBusinessType.create({
			data: { name: "Owned merge business" },
		});
		const mergeStage = await raw.customerStage.create({
			data: { name: "Owned merge stage", color: "#0A6AFF" },
		});
		const mergeSource = await raw.company.create({
			data: {
				name: "Merge source fixture",
				ownerId: "writer",
				phone: "source-merge-phone",
				mainProductCategoryIds: ["32"],
				businessTypeId: mergeBusinessType.id,
				customerStageId: mergeStage.id,
				createdAt: new Date("2019-01-01T00:00:00Z"),
				industry: "source-industry",
				description: "source-description",
			},
		});
		const mergeContact = await raw.contact.create({
			data: {
				firstName: "Merge fixture contact",
				ownerId: "writer",
				companyId: mergeSource.id,
			},
		});
		await expect(
			new AccessService(db).requestContext("writer", "companies.merge", true),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			companies.merge(mergeKeep.id, mergeSource.id, "writer"),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			companies.mergePreview(mergeKeep.id, mergeSource.id, "writer"),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			await raw.company.count({
				where: { id: { in: [mergeKeep.id, mergeSource.id] } },
			}),
		).toBe(2);
		const mergeGrants = [
			...writeGrants.filter(
				(grant) =>
					!(
						grant.resource === "company" &&
						["update", "delete"].includes(grant.action)
					),
			),
			{ resource: "company", action: "merge", scope: "own" },
		];
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: mergeGrants },
		});
		const staleMergeContext = await new AccessService(db).requestContext(
			"writer",
			"companies.merge",
			true,
		);
		if (!staleMergeContext) throw Error("Merge write context required");
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: mergeGrants.filter(
					(grant) =>
						!(grant.resource === "company" && grant.action === "merge"),
				),
			},
		});
		const beforeRevokedMerge = await counts();
		await expect(
			withAccess(staleMergeContext, () =>
				companies.merge(mergeKeep.id, mergeSource.id, "writer"),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await counts()).toEqual(beforeRevokedMerge);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: mergeContact.id } }))
				.companyId,
		).toBe(mergeSource.id);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: mergeKeep.id } }))
				.phone,
		).toBeNull();
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: mergeGrants },
		});
		await expect(
			withAccess(staleMergeContext, () =>
				companies.merge(mergeKeep.id, mergeSource.id, "writer", {
					expected: {
						keepUpdatedAt: new Date(0),
						mergeUpdatedAt: mergeSource.updatedAt,
					},
				}),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await raw.company.count({
				where: { id: { in: [mergeKeep.id, mergeSource.id] } },
			}),
		).toBe(2);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: mergeContact.id } }))
				.companyId,
		).toBe(mergeSource.id);
		const mergeTaskRule = await raw.customerFollowTaskRule.create({
			data: {
				name: "Owned merge follow rule",
				description: "Owned merge acceptance",
				roleIds: ["writer-role"],
				enabled: false,
				target: {},
				days: 1,
				reminderDays: 0,
				createdById: "writer",
				configuredById: "writer",
			},
		});
		const mergeTask = await raw.customerFollowTask.create({
			data: {
				ruleId: mergeTaskRule.id,
				companyId: mergeSource.id,
				executorId: "writer",
				ruleVersion: 1,
				basisAt: new Date(),
				dueAt: new Date(),
				reminderAt: new Date(),
			},
		});
		const mergeFolder = await raw.customerDocumentFolder.create({
			data: { companyId: mergeSource.id, name: "Owned merge root" },
		});
		const mergeChildFolder = await raw.customerDocumentFolder.create({
			data: {
				companyId: mergeSource.id,
				parentId: mergeFolder.id,
				name: "Owned child",
			},
		});
		const mergeDocument = await raw.customerDocument.create({
			data: {
				companyId: mergeSource.id,
				folderId: mergeChildFolder.id,
				name: "owned.txt",
				contentType: "text/plain",
				byteSize: 7n,
				sha256: "a".repeat(64),
				storageKey: crypto.randomUUID(),
				uploadedById: "writer",
				status: "READY",
			},
		});
		const scheduleStart = new Date("2030-01-01T10:00:00Z");
		const mergeSchedule = await raw.customerSchedule.create({
			data: {
				companyId: mergeSource.id,
				createdById: "writer",
				requestId: crypto.randomUUID(),
				inputHash: "b".repeat(64),
				title: "Owned merge schedule",
				startsAt: scheduleStart,
				endsAt: new Date(scheduleStart.getTime() + 60_000),
				isAllDay: false,
				timezone: "Asia/Shanghai",
			},
		});
		await raw.customerScheduleAttachment.create({
			data: {
				companyId: mergeSource.id,
				scheduleId: mergeSchedule.id,
				documentId: mergeDocument.id,
			},
		});
		const fieldPreview = await companies.mergePreview(
			mergeKeep.id,
			mergeSource.id,
			"writer",
		);
		const sourceHistory = await raw.customerHistoryEvent.create({
			data: {
				companyId: mergeSource.id,
				kind: "CONTACT_EDIT",
				actorId: "writer",
				actorName: "Owned history author",
				contactId: mergeContact.id,
				changes: [{ field: "title", before: "before", after: "after" }],
				createdAt: new Date("2020-01-01T00:00:00Z"),
			},
		});
		const mainHistory = await raw.customerHistoryEvent.create({
			data: {
				companyId: mergeKeep.id,
				kind: "COMPANY_EDIT",
				actorId: "writer",
				changes: [{ field: "industry", before: null, after: "keep-industry" }],
			},
		});
		const replacementSchedule = await raw.customerSchedule.create({
			data: {
				companyId: mergeSource.id,
				createdById: "writer",
				requestId: crypto.randomUUID(),
				inputHash: "c".repeat(64),
				title: "Owned replacement schedule",
				startsAt: new Date(scheduleStart.getTime() + 120_000),
				endsAt: new Date(scheduleStart.getTime() + 180_000),
				isAllDay: false,
				timezone: "Asia/Shanghai",
			},
		});
		const occurrenceEdit = await raw.customerScheduleOccurrenceEdit.create({
			data: {
				companyId: mergeSource.id,
				parentScheduleId: mergeSchedule.id,
				replacementScheduleId: replacementSchedule.id,
				occurrenceIndex: 0n,
				requestId: crypto.randomUUID(),
				inputHash: "d".repeat(64),
				editedById: "writer",
				originalStartsAt: mergeSchedule.startsAt,
				originalEndsAt: mergeSchedule.endsAt,
				parentVersion: mergeSchedule.version,
			},
		});
		const replyRule = await raw.customerMailReplyTaskRule.create({
			data: {
				name: "Owned merge reply rule",
				description: "Owned",
				enabled: false,
				executorMode: "MEMBER",
				memberIds: ["writer"],
				target: {},
				effectiveTime: {},
				deadlineMinutes: 60,
				reminderMinutes: 10,
				createdById: "writer",
				configuredById: "writer",
			},
		});
		const replyTask = await raw.customerMailReplyTask.create({
			data: {
				ruleId: replyRule.id,
				companyId: mergeSource.id,
				executorId: "writer",
				ruleVersion: 1,
				inboundSyncKey: crypto.randomUUID(),
				sourceMessageId: "owned-merge-message",
				sourceRfcMessageId: "owned-merge-rfc-message",
				sourceMailboxOwnerId: "writer",
				receivedAt: scheduleStart,
				dueAt: new Date(scheduleStart.getTime() + 60_000),
				reminderAt: scheduleStart,
			},
		});
		expect(
			fieldPreview.fields.find((entry) => entry.field === "industry"),
		).toMatchObject({
			keep: "keep-industry",
			merge: "source-industry",
			defaultSource: "KEEP",
		});
		expect(
			fieldPreview.fields.find((entry) => entry.field === "phone"),
		).toMatchObject({
			keep: null,
			merge: "source-merge-phone",
			defaultSource: "MERGE",
		});
		expect(fieldPreview.expected.keepUpdatedAt).toEqual(mergeKeep.updatedAt);
		const conflictingRoot = await raw.customerDocumentFolder.create({
			data: { companyId: mergeKeep.id, name: "Owned merge root" },
		});
		await expect(
			withAccess(staleMergeContext, () =>
				companies.merge(mergeKeep.id, mergeSource.id, "writer"),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: mergeContact.id } }))
				.companyId,
		).toBe(mergeSource.id);
		expect(
			await raw.customerDocument.findUniqueOrThrow({
				where: { id: mergeDocument.id },
			}),
		).toMatchObject({
			companyId: mergeSource.id,
			folderId: mergeChildFolder.id,
			version: 1,
		});
		expect(
			await raw.customerFollowTask.findUniqueOrThrow({
				where: { id: mergeTask.id },
			}),
		).toMatchObject({ companyId: mergeSource.id, version: 1 });
		expect(
			await raw.customerScheduleAttachment.count({
				where: { companyId: mergeSource.id, documentId: mergeDocument.id },
			}),
		).toBe(1);
		await raw.customerDocumentFolder.delete({
			where: { id: conflictingRoot.id },
		});
		expect(
			await raw.accessAudit.count({
				where: { targetId: mergeKeep.id, action: "customer.merge" },
			}),
		).toBe(0);
		expect(
			(
				await raw.customerHistoryEvent.findUniqueOrThrow({
					where: { id: sourceHistory.id },
				})
			).companyId,
		).toBe(mergeSource.id);
		expect(
			await raw.customerScheduleOccurrenceEdit.findUniqueOrThrow({
				where: { id: occurrenceEdit.id },
			}),
		).toMatchObject({
			companyId: mergeSource.id,
			replacementScheduleId: replacementSchedule.id,
		});
		expect(
			await raw.customerMailReplyTask.findUniqueOrThrow({
				where: { id: replyTask.id },
			}),
		).toMatchObject({
			companyId: mergeSource.id,
			version: 1,
			status: "PENDING",
		});
		await expect(
			withAccess(
				{
					...staleMergeContext,
					writeScopes: {
						...staleMergeContext.writeScopes,
						Contact: { id: { in: [] } },
					},
				},
				() => companies.merge(mergeKeep.id, mergeSource.id, "writer"),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await raw.company.count({
				where: { id: { in: [mergeKeep.id, mergeSource.id] } },
			}),
		).toBe(2);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: mergeContact.id } }))
				.companyId,
		).toBe(mergeSource.id);
		expect(
			await raw.accessAudit.count({
				where: { targetId: mergeKeep.id, action: "customer.merge" },
			}),
		).toBe(0);
		const successfulMerge = await withAccess(staleMergeContext, () =>
			companies.merge(mergeKeep.id, mergeSource.id, "writer", {
				expected: {
					keepUpdatedAt: mergeKeep.updatedAt,
					mergeUpdatedAt: mergeSource.updatedAt,
				},
				fields: [
					{ field: "mainProductCategoryIds", source: "MERGE" },
					{ field: "businessTypeId", source: "MERGE" },
					{ field: "customerStageId", source: "MERGE" },
					{ field: "createdAt", source: "MERGE" },
					{ field: "industry", source: "MERGE" },
					{ field: "description", source: "KEEP" },
				],
			}),
		);
		expect(
			await raw.company.findUniqueOrThrow({ where: { id: mergeKeep.id } }),
		).toMatchObject({
			industry: "source-industry",
			description: null,
			phone: "source-merge-phone",
		});
		expect(successfulMerge.id).toBe(mergeKeep.id);
		expect(
			await raw.company.findUniqueOrThrow({ where: { id: mergeKeep.id } }),
		).toMatchObject({
			mainProductCategoryIds: ["32"],
			businessTypeId: mergeBusinessType.id,
			customerStageId: mergeStage.id,
		});
		expect(
			fieldPreview.fields.find((entry) => entry.field === "businessTypeId")
				?.merge,
		).toBe(mergeBusinessType.name);
		expect(
			fieldPreview.fields.find((entry) => entry.field === "customerStageId")
				?.merge,
		).toBe(mergeStage.name);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: mergeKeep.id } }))
				.createdAt,
		).toEqual(mergeSource.createdAt);
		expect(
			await raw.accessAudit.findFirstOrThrow({
				where: { targetId: mergeKeep.id, action: "customer.merge" },
			}),
		).toMatchObject({
			actorId: "writer",
			before: {
				keepId: mergeKeep.id,
				mergeId: mergeSource.id,
				keepName: mergeKeep.name,
				mergeName: mergeSource.name,
			},
			after: { keepId: mergeKeep.id, mergedId: mergeSource.id },
		});
		expect(
			await raw.customerHistoryEvent.findUniqueOrThrow({
				where: { id: sourceHistory.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			contactId: mergeContact.id,
			kind: "CONTACT_EDIT",
			actorId: "writer",
			actorName: sourceHistory.actorName,
			changes: sourceHistory.changes,
			createdAt: sourceHistory.createdAt,
		});
		expect(
			await raw.customerHistoryEvent.findUniqueOrThrow({
				where: { id: mainHistory.id },
			}),
		).toEqual(mainHistory);
		expect(
			await raw.customerScheduleOccurrenceEdit.findUniqueOrThrow({
				where: { id: occurrenceEdit.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			parentScheduleId: mergeSchedule.id,
			replacementScheduleId: replacementSchedule.id,
			requestId: occurrenceEdit.requestId,
			inputHash: occurrenceEdit.inputHash,
			editedById: "writer",
			originalStartsAt: mergeSchedule.startsAt,
			createdAt: occurrenceEdit.createdAt,
		});
		expect(
			await raw.customerSchedule.findUniqueOrThrow({
				where: { id: replacementSchedule.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			startsAt: replacementSchedule.startsAt,
			version: 2,
		});
		expect(
			await raw.customerMailReplyTask.findUniqueOrThrow({
				where: { id: replyTask.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			executorId: "writer",
			status: "PENDING",
			version: 2,
			inboundSyncKey: replyTask.inboundSyncKey,
			dueAt: replyTask.dueAt,
		});
		expect(
			await raw.customerDocumentFolder.findUniqueOrThrow({
				where: { id: mergeFolder.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			name: "Owned merge root",
			parentId: null,
			version: 2,
		});
		expect(
			await raw.customerDocumentFolder.findUniqueOrThrow({
				where: { id: mergeChildFolder.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			name: "Owned child",
			parentId: mergeFolder.id,
			version: 2,
		});
		expect(
			await raw.customerDocument.findUniqueOrThrow({
				where: { id: mergeDocument.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			folderId: mergeChildFolder.id,
			storageKey: mergeDocument.storageKey,
			sha256: mergeDocument.sha256,
			byteSize: 7n,
			status: "READY",
			version: 2,
		});
		expect(
			await raw.customerSchedule.findUniqueOrThrow({
				where: { id: mergeSchedule.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			createdById: "writer",
			startsAt: scheduleStart,
			version: 2,
		});
		expect(
			await raw.customerScheduleAttachment.findUniqueOrThrow({
				where: {
					scheduleId_documentId: {
						scheduleId: mergeSchedule.id,
						documentId: mergeDocument.id,
					},
				},
			}),
		).toMatchObject({ companyId: mergeKeep.id });
		expect(
			await raw.customerFollowTask.findUniqueOrThrow({
				where: { id: mergeTask.id },
			}),
		).toMatchObject({
			companyId: mergeKeep.id,
			executorId: "writer",
			status: "PENDING",
			version: 2,
		});
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		expect(
			(
				await new AccessService(db).recordPermissions(
					"writer",
					"company",
					mergeKeep.id,
				)
			).merge,
		).toBe(false);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: mergeGrants },
		});
		expect(
			(
				await new AccessService(db).recordPermissions(
					"writer",
					"company",
					mergeKeep.id,
				)
			).merge,
		).toBe(true);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: mergeContact.id } }))
				.companyId,
		).toBe(mergeKeep.id);
		expect(await raw.company.count({ where: { id: mergeSource.id } })).toBe(0);
		const concurrentKeep = await raw.company.create({
			data: { name: "Concurrent keep", ownerId: "writer" },
		});
		const concurrentSources = await Promise.all(
			["first", "second"].map((industry) =>
				raw.company.create({
					data: { name: `Concurrent ${industry}`, ownerId: "writer", industry },
				}),
			),
		);
		const concurrentContacts = await Promise.all(
			concurrentSources.map((source) =>
				raw.contact.create({
					data: {
						firstName: "Concurrent contact",
						companyId: source.id,
						ownerId: "writer",
					},
				}),
			),
		);
		const competingMerges = await Promise.allSettled(
			concurrentSources.map((source) =>
				withAccess(staleMergeContext, () =>
					companies.merge(concurrentKeep.id, source.id, "writer", {
						expected: {
							keepUpdatedAt: concurrentKeep.updatedAt,
							mergeUpdatedAt: source.updatedAt,
						},
						fields: [{ field: "industry", source: "MERGE" }],
					}),
				),
			),
		);
		expect(
			competingMerges.filter((entry) => entry.status === "fulfilled"),
		).toHaveLength(1);
		const losingIndex = competingMerges.findIndex(
			(entry) => entry.status === "rejected",
		);
		const losingMerge = competingMerges[losingIndex];
		if (losingMerge?.status !== "rejected")
			throw Error("Expected competing merge rejection");
		expect(losingMerge.reason).toBeInstanceOf(ConflictException);
		const losingContact = concurrentContacts[losingIndex];
		const losingSource = concurrentSources[losingIndex];
		const winningSource = concurrentSources[1 - losingIndex];
		if (!losingContact || !losingSource || !winningSource)
			throw Error("Expected both competing fixtures");
		expect(
			await raw.company.count({
				where: {
					id: {
						in: [
							concurrentKeep.id,
							...concurrentSources.map((source) => source.id),
						],
					},
				},
			}),
		).toBe(2);
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: losingContact.id },
				})
			).companyId,
		).toBe(losingSource.id);
		expect(
			(
				await raw.company.findUniqueOrThrow({
					where: { id: concurrentKeep.id },
				})
			).industry,
		).toBe(winningSource.industry);
		await raw.company.deleteMany({
			where: {
				id: {
					in: [
						concurrentKeep.id,
						...concurrentSources.map((source) => source.id),
					],
				},
			},
		});
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: writeGrants },
		});
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: mergeGrants },
		});
		const batchKeep = await raw.company.create({
			data: { name: "Owned batch keep", ownerId: "writer" },
		});
		const batchFirst = await raw.company.create({
			data: {
				name: "Owned batch first",
				ownerId: "writer",
				industry: "first-value",
			},
		});
		const batchLast = await raw.company.create({
			data: {
				name: "Owned batch last",
				ownerId: "writer",
				industry: "last-value",
			},
		});
		const batchContact = await raw.contact.create({
			data: {
				firstName: "Owned batch contact",
				ownerId: "writer",
				companyId: batchFirst.id,
			},
		});
		await raw.customerDocumentFolder.create({
			data: { companyId: batchFirst.id, name: "Owned batch collision" },
		});
		const batchFolder = await raw.customerDocumentFolder.create({
			data: { companyId: batchLast.id, name: "Owned batch collision" },
		});
		const batchInput = {
			keepId: batchKeep.id,
			mergeIds: [batchFirst.id, batchLast.id],
			expected: [batchKeep, batchFirst, batchLast].map((record) => ({
				companyId: record.id,
				updatedAt: record.updatedAt,
			})),
			fields: [{ field: "industry" as const, sourceId: batchLast.id }],
		};
		const batchContext = await new AccessService(db).requestContext(
			"writer",
			"companies.mergeBatch",
			true,
		);
		if (!batchContext) throw Error("Expected explicit batch merge context");
		const batchPreview = await companies.mergeBatchPreview(
			{ keepId: batchKeep.id, mergeIds: [batchFirst.id, batchLast.id] },
			"writer",
		);
		expect(batchPreview.companies.map((company) => company.id)).toEqual([
			batchKeep.id,
			batchFirst.id,
			batchLast.id,
		]);
		expect(batchPreview.expected).toHaveLength(3);
		expect(
			batchPreview.fields.find((entry) => entry.field === "industry"),
		).toMatchObject({
			defaultSourceId: batchFirst.id,
			values: [
				{ companyId: batchKeep.id, value: null },
				{ companyId: batchFirst.id, value: "first-value" },
				{ companyId: batchLast.id, value: "last-value" },
			],
		});
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		await expect(
			companies.mergeBatchPreview(
				{ keepId: batchKeep.id, mergeIds: [batchFirst.id, batchLast.id] },
				"writer",
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			withAccess(batchContext, () =>
				companies.mergeBatch(batchInput, "writer"),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: mergeGrants },
		});
		await expect(
			withAccess(batchContext, () =>
				companies.mergeBatch(
					{
						...batchInput,
						expected: batchInput.expected.map((entry) => ({
							...entry,
							updatedAt: new Date(0),
						})),
					},
					"writer",
				),
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			withAccess(batchContext, () =>
				companies.mergeBatch(batchInput, "writer"),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await raw.company.count({
				where: { id: { in: [batchKeep.id, batchFirst.id, batchLast.id] } },
			}),
		).toBe(3);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: batchContact.id } }))
				.companyId,
		).toBe(batchFirst.id);
		expect(
			await raw.accessAudit.count({
				where: { targetId: batchKeep.id, action: "customer.merge" },
			}),
		).toBe(0);
		await raw.customerDocumentFolder.update({
			where: { id: batchFolder.id },
			data: { name: "Owned batch distinct" },
		});
		const batchResult = await withAccess(batchContext, () =>
			companies.mergeBatch(batchInput, "writer"),
		);
		expect(batchResult.merged).toHaveLength(2);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: batchKeep.id } }))
				.industry,
		).toBe("last-value");
		expect(
			await raw.company.count({
				where: { id: { in: [batchFirst.id, batchLast.id] } },
			}),
		).toBe(0);
		expect(
			(await raw.contact.findUniqueOrThrow({ where: { id: batchContact.id } }))
				.companyId,
		).toBe(batchKeep.id);
		expect(
			await raw.customerDocumentFolder.count({
				where: { companyId: batchKeep.id },
			}),
		).toBe(2);
		expect(
			await raw.accessAudit.count({
				where: { targetId: batchKeep.id, action: "customer.merge" },
			}),
		).toBe(2);
		await raw.company.delete({ where: { id: batchKeep.id } });
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: writeGrants },
		});
		const limitedKeep = await raw.company.create({
			data: { name: "Merge range keep", ownerId: "hidden" },
		});
		const limitedSource = await raw.company.create({
			data: { name: "Merge range source", ownerId: "writer" },
		});
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					...mergeGrants.filter(
						(grant) =>
							!(
								grant.resource === "company" &&
								["read", "merge"].includes(grant.action)
							),
					),
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "merge", scope: "all" },
				],
			},
		});
		const broadMergeContext = await new AccessService(db).requestContext(
			"writer",
			"companies.merge",
			true,
		);
		if (!broadMergeContext) throw Error("Broad merge context required");
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: [
					...mergeGrants.filter(
						(grant) =>
							!(grant.resource === "company" && grant.action === "read"),
					),
					{ resource: "company", action: "read", scope: "all" },
				],
			},
		});
		const beforeRestrictedMerge = await counts();
		await expect(
			withAccess(broadMergeContext, () =>
				companies.merge(limitedKeep.id, limitedSource.id, "writer"),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await counts()).toEqual(beforeRestrictedMerge);
		expect(await raw.company.count({ where: { id: limitedSource.id } })).toBe(
			1,
		);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: writeGrants },
		});
		const cleanContactUpdate = await withAccess(contactUpdateScope, () =>
			contacts.update(editableContact.id, { phone: "fresh-phone" }, "writer"),
		);
		expect(cleanContactUpdate).toEqual({
			id: editableContact.id,
			nickname: null,
			firstName: "Editable contact",
			lastName: null,
		});
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: editableContact.id },
				})
			).phone,
		).toBe("fresh-phone");
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: writeGrants.filter((grant) => grant.action !== "create"),
			},
		});
		const beforeRevoked = await counts();
		await expect(
			withAccess(createScope, () =>
				companies.create({ name: "Revoked creation" }, "writer"),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await counts()).toEqual(beforeRevoked);
		await expect(
			withAccess(contactCreateScope, () =>
				contacts.create(
					{ firstName: "Revoked contact", companyId: editable.id },
					"writer",
				),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await counts()).toEqual(beforeRevoked);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: {
				grants: writeGrants.filter(
					(grant) =>
						grant.action !== "create" &&
						!(grant.resource === "contact" && grant.action === "update"),
				),
			},
		});
		await expect(
			withAccess(contactUpdateScope, () =>
				contacts.update(
					editableContact.id,
					{ phone: "revoked-update" },
					"writer",
				),
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: editableContact.id },
				})
			).phone,
		).toBe("fresh-phone");
		const wide = await raw.company.create({
			data: {
				name: "Wide contact fixture",
				ownerId: "writer",
				customerType: "CUSTOMER",
			},
		});
		await raw.contact.createMany({
			data: Array.from({ length: 10_000 }, (_, index) => ({
				firstName: "Wide contact",
				ownerId: "writer",
				companyId: wide.id,
				email: `wide-${index}@wide.fixture.invalid`,
			})),
		});
		await withAccess(updateScope, () =>
			companies.update(
				wide.id,
				{ email: "root@wide.fixture.invalid" },
				"writer",
			),
		);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: wide.id } })).email,
		).toBe("root@wide.fixture.invalid");
		expect(await raw.contact.count({ where: { companyId: wide.id } })).toBe(
			10_000,
		);
		const ambiguousCompanies = await Promise.all(
			[1, 2].map((index) =>
				raw.company.create({
					data: {
						name: `Ambiguous domain fixture ${index}`,
						domain: "ambiguous-duplicate.example.test",
						ownerId: "writer",
						customerType: "CUSTOMER",
					},
				}),
			),
		);
		await Promise.all(
			ambiguousCompanies.map((company, index) =>
				raw.contact.create({
					data: {
						firstName: `Ambiguous email fixture ${index}`,
						email: "same@ambiguous-duplicate.example.test",
						ownerId: "writer",
						companyId: company.id,
					},
				}),
			),
		);
		expect(
			await raw.company.count({
				where: { domain: "ambiguous-duplicate.example.test" },
			}),
		).toBe(2);
		expect(
			await raw.contact.count({
				where: { email: "same@ambiguous-duplicate.example.test" },
			}),
		).toBe(2);
		const beforeAmbiguousCounts = await counts();
		await expect(
			raw.$transaction((tx) =>
				googleDirectory.companyForEmailInTransaction(
					tx,
					"new@ambiguous-duplicate.example.test",
					{ ownerId: "writer" },
				),
			),
		).rejects.toThrow("域名匹配多个客户");
		const ambiguousGoogle = await google.resolve(
			{
				participants: [
					{
						email: "same@ambiguous-duplicate.example.test",
						name: "Ambiguous fixture",
					},
				],
				allowCreate: true,
				source: "EMAIL",
				ownerId: "writer",
			},
			{
				ourAddresses: new Set(),
				ourDomains: new Set(),
				suppressedDomains: new Set(),
				suppressedEmails: new Set(),
			},
		);
		expect(ambiguousGoogle.companyId).toBeNull();
		expect(ambiguousGoogle.contactId).toBeNull();
		expect(await counts()).toEqual(beforeAmbiguousCounts);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: writeGrants },
		});
		const unnamedCreateScope = await new AccessService(db).requestContext(
			"writer",
			"contacts.create",
			true,
		);
		if (!unnamedCreateScope) throw Error("Unnamed create context required");
		const unnamed = await withAccess(unnamedCreateScope, () =>
			contacts.create(
				contactCreateInput.parse({
					nickname: "",
					email: "nickname-only@new-nick-fixture.invalid",
					companyId: editable.id,
				}),
				"writer",
			),
		);
		expect(
			await raw.contact.findUniqueOrThrow({
				where: { id: unnamed.id },
				select: {
					firstName: true,
					lastName: true,
					nickname: true,
					email: true,
				},
			}),
		).toEqual({
			firstName: "",
			lastName: null,
			nickname: "",
			email: "nickname-only@new-nick-fixture.invalid",
		});
		const unnamedReadScope = await new AccessService(db).requestContext(
			"writer",
			"contacts.byId",
			true,
		);
		if (!unnamedReadScope) throw Error("Unnamed read context required");
		expect(
			(
				await withAccess(unnamedReadScope, () =>
					contacts.byId(unnamed.id, "writer"),
				)
			).nickname,
		).toBe("");
	} finally {
		await raw.$disconnect();
	}
}, 60000);
