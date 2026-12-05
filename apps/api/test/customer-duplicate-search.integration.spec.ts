import { expect, test } from "bun:test";
import { db, type Prisma } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerDuplicateSearchService } from "../src/companies/customer-duplicate-search.service";
import { customerDuplicateSearchColumns } from "../src/companies/customer-duplicate-search-preferences.contracts";
import { CustomerDuplicateSearchPreferencesService } from "../src/companies/customer-duplicate-search-preferences.service";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("archive time records first registration without inventing historical dates", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned search test database required");
	const createdAt = new Date("2001-01-02T00:00:00Z");
	const lead = await db.company.create({
		data: { id: "archive-lead", name: "Archive lead", createdAt },
	});
	expect(lead.customerArchivedAt).toBeNull();
	const registered = await db.company.update({
		where: { id: lead.id },
		data: { customerType: "CUSTOMER" },
	});
	expect(registered.customerArchivedAt).toBeInstanceOf(Date);
	expect(registered.customerArchivedAt?.getTime()).toBeGreaterThan(
		createdAt.getTime(),
	);
	const edited = await db.company.update({
		where: { id: lead.id },
		data: { name: "Edited", customerType: "BUYER" },
	});
	expect(edited.customerArchivedAt).toEqual(registered.customerArchivedAt);
	await db.company.update({
		where: { id: lead.id },
		data: { customerType: "LEAD" },
	});
	const registeredAgain = await db.company.update({
		where: { id: lead.id },
		data: { customerType: "CUSTOMER" },
	});
	expect(registeredAgain.customerArchivedAt).toEqual(
		registered.customerArchivedAt,
	);
	const direct = await db.company.create({
		data: {
			id: "archive-direct",
			name: "Direct customer",
			customerType: "CUSTOMER",
			createdAt,
		},
	});
	expect(direct.customerArchivedAt).toBeInstanceOf(Date);
	const importedAt = new Date("2020-01-02T00:00:00Z");
	const imported = await db.company.create({
		data: {
			id: "archive-import",
			name: "Historical customer",
			customerType: "CUSTOMER",
			customerArchivedAt: importedAt,
		},
	});
	expect(imported.customerArchivedAt).toEqual(importedAt);
	await db.company.update({
		where: { id: direct.id },
		data: { customerArchivedAt: null },
	});
	const legacy = await db.company.update({
		where: { id: direct.id },
		data: { name: "Legacy unknown", customerType: "BUYER" },
	});
	expect(legacy.customerArchivedAt).toBeNull();
	await db.company.deleteMany({
		where: { id: { in: [lead.id, direct.id, imported.id] } },
	});
}, 30000);

test("duplicate search paginates current readable customers without exposing hidden contacts", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned search test database required");
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Fixture",
			slug: "fixture",
			createdAt: new Date(),
		},
	});
	await db.user.createMany({
		data: ["reader", "hidden"].map((id) => ({
			id,
			name: id,
			email: `${id}@example.test`,
		})),
	});
	await db.member.createMany({
		data: ["reader", "hidden"].map((id) => ({
			id,
			userId: id,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		})),
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	const grants = [
		{ resource: "company", action: "duplicate_search", scope: "all" },
		{ resource: "company", action: "read", scope: "own" },
		{ resource: "contact", action: "read", scope: "own" },
	];
	await db.accessRole.create({
		data: { id: "reader-role", name: "Reader", grants },
	});
	await db.accessMember.create({
		data: { userId: "reader", roleIds: ["reader-role"] },
	});
	await db.company.createMany({
		data: [
			{
				id: "alpha",
				name: "Visible Alpha",
				shortName: "Short fixture",
				customerNumber: "0001",
				leadSource: "Fixture customer source",
				createdAt: new Date("2026-01-02T03:04:05.000Z"),
				customerArchivedAt: new Date("2025-06-07T08:09:10.000Z"),
				email: "sales@exact.example.test",
				ownerId: "reader",
				customerType: "CUSTOMER",
				phone: "001234",
				linkedinUrl: "https://linkedin.com/company/visible-fixture",
			},
			{
				id: "beta",
				name: "Visible Beta",
				ownerId: "reader",
				customerType: "CUSTOMER",
			},
			{
				id: "hidden",
				name: "Visible Hidden",
				ownerId: "hidden",
				customerType: "CUSTOMER",
			},
			{
				id: "lead",
				name: "Visible Lead",
				ownerId: "reader",
				customerType: "LEAD",
			},
			{
				id: "recycled",
				name: "Visible Recycled",
				ownerId: "reader",
				customerType: "CUSTOMER",
			},
			{
				id: "pool",
				name: "Visible Pool",
				customerType: "CUSTOMER",
				poolState: "PUBLIC",
				poolEnteredAt: new Date(),
				poolEntryMethod: "MANUAL",
				poolPreviousOwnerId: "reader",
			},
		],
	});
	await db.customerRecycleEntry.create({
		data: { companyId: "recycled", deletedById: "reader" },
	});
	await db.contact.createMany({
		data: [
			{
				id: "contact",
				firstName: "Ada",
				lastName: "Lovelace",
				email: "ada@contact.example.test",
				phone: "008765",
				companyId: "beta",
				ownerId: "reader",
				facebookUrl: "https://facebook.com/visible-fixture",
			},
			{
				id: "secret",
				firstName: "Secret Contact",
				email: "secret@hidden.example.test",
				companyId: "alpha",
				ownerId: "hidden",
			},
		],
	});
	await db.customerStage.create({
		data: { id: "search-stage", name: "Fixture stage", color: "#123456" },
	});
	await db.company.update({
		where: { id: "alpha" },
		data: {
			customerStageId: "search-stage",
			primaryContactId: "secret",
			country: "Fixture country",
			countryCode: "CN",
		},
	});
	const service = new CustomerDuplicateSearchService(db);
	const readNickname = () =>
		db.$queryRaw<
			{ firstName: string; lastName: string | null; nickname: string | null }[]
		>`SELECT "firstName", "lastName", "nickname" FROM "contact" WHERE "id" = 'contact'`;
	expect(await readNickname()).toEqual([
		{ firstName: "Ada", lastName: "Lovelace", nickname: null },
	]);
	try {
		await db.$executeRaw`UPDATE "contact" SET "nickname" = ${"Fixture alias"} WHERE "id" = 'contact'`;
		expect(
			(
				await service.search("reader", {
					field: "CONTACT_NAME",
					query: "alias Fixture",
				})
			).rows[0]?.contacts[0]?.nickname,
		).toBe("Fixture alias");
		expect(await readNickname()).toEqual([
			{
				firstName: "Ada",
				lastName: "Lovelace",
				nickname: "Fixture alias",
			},
		]);
		await db.$executeRaw`UPDATE "contact" SET "nickname" = ${""} WHERE "id" = 'contact'`;
		expect(
			(await service.search("reader", { field: "CONTACT_NAME", query: "Ada" }))
				.total,
		).toBe(0);
		expect(
			(
				await service.search("reader", {
					field: "EMAIL",
					query: "ada@contact.example.test",
				})
			).rows[0]?.contacts[0]?.nickname,
		).toBe("");
		expect(await readNickname()).toEqual([
			{ firstName: "Ada", lastName: "Lovelace", nickname: "" },
		]);
	} finally {
		await db.$executeRaw`UPDATE "contact" SET "nickname" = NULL WHERE "id" = 'contact'`;
	}
	const first = await service.search("reader", {
		field: "NAME",
		query: " visible ",
		pageSize: 1,
	});
	expect(first.total).toBe(2);
	expect(first.rows[0]?.leadSource).toBe("Fixture customer source");
	expect(first.rows[0]?.customerArchivedAt?.toISOString()).toBe(
		"2025-06-07T08:09:10.000Z",
	);
	expect(first.rows[0]?.createdAt.toISOString()).toBe(
		"2026-01-02T03:04:05.000Z",
	);
	expect(first.rows[0]?.customerStage?.name).toBe("Fixture stage");
	expect(first.rows[0]?.country).toBe("Fixture country");
	expect(first.rows[0]?.countryCode).toBe("CN");
	expect(first.rows.map((row) => row.id)).toEqual(["alpha"]);
	expect(first.rows[0]?.contacts).toEqual([]);
	expect(JSON.stringify(first)).not.toContain("secret");
	const second = await service.search("reader", {
		field: "NAME",
		query: "visible",
		page: 1,
		pageSize: 1,
	});
	expect(second.rows.map((row) => row.id)).toEqual(["beta"]);
	expect(second.rows[0]?.customerStage).toBeNull();
	expect(second.rows[0]?.leadSource).toBeNull();
	expect(
		second.rows[0]?.contacts.map((contact) => ({
			name: `${contact.firstName} ${contact.lastName}`,
			email: contact.email,
			phone: contact.phone,
			facebook: contact.facebookUrl,
		})),
	).toEqual([
		{
			name: "Ada Lovelace",
			email: "***@***.***",
			phone: "008765",
			facebook: "https://facebook.com/visible-fixture",
		},
	]);
	expect(
		(await service.search("reader", { field: "NAME", query: "short FIXTURE" }))
			.rows[0]?.id,
	).toBe("alpha");
	expect(
		(await service.search("reader", { field: "NUMBER", query: "0001" })).rows[0]
			?.id,
	).toBe("alpha");
	expect(
		(await service.search("reader", { field: "EMAIL", query: "ADA@CONTACT" }))
			.rows[0]?.id,
	).toBe("beta");
	expect(
		(
			await service.search("reader", {
				field: "EMAIL",
				query: "da@contact.example.test",
			})
		).total,
	).toBe(0);
	expect(
		(await service.search("reader", { field: "EMAIL", query: "ada" })).total,
	).toBe(0);
	expect(
		(
			await service.search("reader", {
				field: "EMAIL",
				query: "contact.example.test",
			})
		).rows[0]?.id,
	).toBe("beta");
	expect(
		(
			await service.search("reader", {
				field: "EMAIL_SUFFIX",
				query: "@exact.example.test",
			})
		).rows[0]?.id,
	).toBe("alpha");
	expect(
		(
			await service.search("reader", {
				field: "EMAIL_SUFFIX",
				query: "example.test",
			})
		).total,
	).toBe(0);
	expect(
		(
			await service.search("reader", {
				field: "CONTACT_NAME",
				query: "Ada Lovelace",
			})
		).rows[0]?.id,
	).toBe("beta");
	expect(
		(await service.search("reader", { field: "PHONE", query: "008765" }))
			.rows[0]?.id,
	).toBe("beta");
	expect(
		(
			await service.search("reader", {
				field: "SOCIAL",
				query: "facebook.com/visible",
			})
		).rows[0]?.id,
	).toBe("beta");
	expect(
		(await service.search("reader", { field: "ALL", query: "secret" })).total,
	).toBe(0);
	expect(JSON.stringify(first)).not.toContain("hidden");
	expect(JSON.stringify(first)).not.toContain("exact.example.test");
	await db.contact.create({
		data: {
			id: "other-contact",
			firstName: "Zed",
			email: "zed@contact.example.test",
			companyId: "beta",
			ownerId: "reader",
		},
	});
	await db.company.update({
		where: { id: "beta" },
		data: { primaryContactId: "other-contact" },
	});
	const primary = await service.search("reader", {
		field: "NAME",
		query: "Visible Beta",
	});
	expect(
		primary.rows[0]?.contacts.map((contact) => ({
			id: contact.id,
			email: contact.email,
		})),
	).toEqual([{ id: "other-contact", email: "***@***.***" }]);
	const matched = await service.search("reader", {
		field: "ALL",
		query: "ada@contact.example.test",
	});
	expect(
		matched.rows[0]?.contacts.map((contact) => ({
			id: contact.id,
			firstName: contact.firstName,
			lastName: contact.lastName,
			email: contact.email,
		})),
	).toEqual([
		{
			id: "contact",
			firstName: "Ada",
			lastName: "Lovelace",
			email: "ada@contact.example.test",
		},
	]);
	const matchedPrimary = await service.search("reader", {
		field: "EMAIL",
		query: "zed@contact.example.test",
	});
	expect(
		matchedPrimary.rows[0]?.contacts.map((contact) => ({
			id: contact.id,
			firstName: contact.firstName,
			lastName: contact.lastName,
			email: contact.email,
		})),
	).toEqual([
		{
			id: "other-contact",
			firstName: "Zed",
			lastName: null,
			email: "zed@contact.example.test",
		},
	]);
	await db.contact.create({
		data: {
			id: "unnamed-contact",
			firstName: "",
			email: "unnamed@contact.example.test",
			companyId: "beta",
			ownerId: "reader",
		},
	});
	try {
		const unnamed = await service.search("reader", {
			field: "EMAIL",
			query: "unnamed@contact.example.test",
		});
		expect(
			unnamed.rows[0]?.contacts.map((contact) => ({
				id: contact.id,
				firstName: contact.firstName,
				lastName: contact.lastName,
				email: contact.email,
			})),
		).toEqual([
			{
				id: "unnamed-contact",
				firstName: "",
				lastName: null,
				email: "unnamed@contact.example.test",
			},
		]);
		expect(
			(
				await service.search("reader", {
					field: "NAME",
					query: "Visible Beta",
				})
			).rows[0]?.contacts.map((contact) => contact.id),
		).toEqual(["other-contact"]);
	} finally {
		await db.contact.delete({ where: { id: "unnamed-contact" } });
	}
	const masked = await service.search("reader", {
		field: "EMAIL",
		query: "ada@",
	});
	expect(
		masked.rows[0]?.contacts.map((contact) => ({
			id: contact.id,
			email: contact.email,
		})),
	).toEqual([{ id: "contact", email: "ada@***************.test" }]);
	const domainOnly = await service.search("reader", {
		field: "EMAIL_SUFFIX",
		query: "contact.example.test",
	});
	expect(
		domainOnly.rows[0]?.contacts.map((contact) => ({
			id: contact.id,
			email: contact.email,
		})),
	).toEqual([{ id: "other-contact", email: "***@contact.example.test" }]);
	expect(JSON.stringify(domainOnly.rows)).not.toContain("zed@");
	await db.contact.create({
		data: {
			id: "pool-contact",
			firstName: "Pool Contact",
			email: "pool@public.example.test",
			phone: "009911",
			companyId: "pool",
			ownerId: "hidden",
		},
	});
	await db.company.update({
		where: { id: "pool" },
		data: { primaryContactId: "pool-contact" },
	});
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "duplicate_search", scope: "all" },
				{ resource: "contact", action: "read", scope: "own" },
				{ resource: "customer_pool", action: "read", scope: "all" },
			],
		},
	});
	const pool = await service.search("reader", {
		field: "NAME",
		query: "Visible Pool",
	});
	expect(
		pool.rows.map((row) => ({
			id: row.id,
			poolState: row.poolState,
			contacts: row.contacts,
		})),
	).toEqual([{ id: "pool", poolState: "PUBLIC", contacts: [] }]);
	expect(pool.rows[0]?.previousOwnerName).toBe(
		(await db.user.findUniqueOrThrow({ where: { id: "reader" } })).name,
	);
	expect(pool.rows[0]).not.toHaveProperty("poolPreviousOwnerId");
	const previousMember = await db.member.findUniqueOrThrow({
		where: { id: "hidden" },
	});
	try {
		await db.company.update({
			where: { id: "pool" },
			data: { poolPreviousOwnerId: "hidden" },
		});
		await db.member.delete({ where: { id: "hidden" } });
		expect(
			(await service.search("reader", { field: "NAME", query: "Visible Pool" }))
				.rows[0]?.previousOwnerName,
		).toBeNull();
		await db.company.update({
			where: { id: "pool" },
			data: { poolPreviousOwnerId: "deleted-fixture-user" },
		});
		expect(
			(await service.search("reader", { field: "NAME", query: "Visible Pool" }))
				.rows[0]?.previousOwnerName,
		).toBeNull();
		await db.company.update({
			where: { id: "alpha" },
			data: { poolPreviousOwnerId: "reader" },
		});
		expect(
			(
				await service.search("reader", {
					field: "NAME",
					query: "Visible Alpha",
				})
			).rows[0]?.previousOwnerName,
		).toBeNull();
	} finally {
		await db.member.upsert({
			where: { id: "hidden" },
			create: previousMember,
			update: {},
		});
		await db.company.update({
			where: { id: "pool" },
			data: { poolPreviousOwnerId: "reader" },
		});
		await db.company.update({
			where: { id: "alpha" },
			data: { poolPreviousOwnerId: null },
		});
	}
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "duplicate_search", scope: "all" },
				{ resource: "contact", action: "read", scope: "all" },
				{ resource: "customer_pool", action: "read", scope: "all" },
			],
		},
	});
	const poolContact = await service.search("reader", {
		field: "NAME",
		query: "Visible Pool",
	});
	const savedPoolSettings = await db.customerPoolSettings.findUnique({
		where: { id: WORKSPACE_ID },
	});
	const savedPoolRole = await db.accessRole.findUniqueOrThrow({
		where: { id: "reader-role" },
	});
	const poolRouter = new CustomerPoolRouter(db);
	const poolContacts = () =>
		poolRouter.contacts({ user: { id: "reader" } } as AuthedTrpcContext, {
			companyId: "pool",
			page: 1,
			pageSize: 20,
		});
	await db.customerPoolSettings.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			cooldownEnabled: false,
			showHistoricalDealsAfterClaim: false,
			showContactsInPool: true,
			releaseReasonRequired: false,
			hideDisabledWhitelistMembers: true,
			timezone: "Asia/Shanghai",
		},
		update: { showContactsInPool: true },
	});
	try {
		await db.contact.update({
			where: { id: "pool-contact" },
			data: { nickname: "Public alias" },
		});
		expect((await poolContacts()).rows[0]?.nickname).toBe("Public alias");
		await db.contact.update({
			where: { id: "pool-contact" },
			data: { nickname: "" },
		});
		expect((await poolContacts()).rows[0]?.nickname).toBe("");
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: "pool-contact" } }))
				.firstName,
		).toBe("Pool Contact");
		await db.customerPoolSettings.update({
			where: { id: WORKSPACE_ID },
			data: { showContactsInPool: false },
		});
		expect((await poolContacts()).visible).toBe(false);
		await db.customerPoolSettings.update({
			where: { id: WORKSPACE_ID },
			data: { showContactsInPool: true },
		});
		await db.accessRole.update({
			where: { id: "reader-role" },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "company", action: "duplicate_search", scope: "all" },
					{ resource: "contact", action: "read", scope: "own" },
					{ resource: "customer_pool", action: "read", scope: "all" },
				],
			},
		});
		expect(await poolContacts()).toEqual({
			visible: false,
			rows: [],
			total: 0,
			page: 1,
			pageSize: 20,
		});
		await db.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: savedPoolRole.grants as Prisma.InputJsonValue },
		});
		await db.company.update({
			where: { id: "pool" },
			data: { poolState: "PRIVATE" },
		});
		await expect(poolContacts()).rejects.toThrow("已移出公海");
	} finally {
		await db.company.update({
			where: { id: "pool" },
			data: { poolState: "PUBLIC" },
		});
		await db.contact.update({
			where: { id: "pool-contact" },
			data: { nickname: null },
		});
		await db.accessRole.update({
			where: { id: "reader-role" },
			data: { grants: savedPoolRole.grants as Prisma.InputJsonValue },
		});
		if (savedPoolSettings)
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { showContactsInPool: savedPoolSettings.showContactsInPool },
			});
		else await db.customerPoolSettings.delete({ where: { id: WORKSPACE_ID } });
	}
	expect(
		poolContact.rows[0]?.contacts.map((contact) => ({
			id: contact.id,
			firstName: contact.firstName,
			email: contact.email,
			phone: contact.phone,
		})),
	).toEqual([
		{
			id: "pool-contact",
			firstName: "Pool Contact",
			email: "***@***.***",
			phone: null,
		},
	]);
	expect(
		(
			await service.search("reader", {
				field: "EMAIL",
				query: "pool@public.example.test",
			})
		).rows[0]?.contacts[0]?.email,
	).toBe("pool@public.example.test");
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "duplicate_search", scope: "all" },
				{ resource: "customer_pool", action: "read", scope: "all" },
			],
		},
	});
	expect(
		(await service.search("reader", { field: "NAME", query: "Visible Pool" }))
			.rows[0]?.contacts,
	).toEqual([]);
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: {
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "duplicate_search", scope: "all" },
			],
		},
	});
	expect(
		(await service.search("reader", { field: "EMAIL", query: "ada@contact" }))
			.total,
	).toBe(0);
	expect(
		(await service.search("reader", { field: "NAME", query: "visible" })).total,
	).toBe(2);
	expect(
		(await service.search("reader", { field: "NAME", query: "Visible Pool" }))
			.total,
	).toBe(0);
	expect(
		(
			await service.search("reader", { field: "NAME", query: "visible" })
		).rows.every((row) => row.contacts.length === 0),
	).toBe(true);
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: { grants: [] },
	});
	await expect(
		service.search("reader", { field: "NAME", query: "visible" }),
	).rejects.toThrow();
	expect(await db.company.count()).toBe(6);
	expect(await db.contact.count()).toBe(4);
	expect(await db.accessAudit.count()).toBe(0);
}, 30000);

test("duplicate search preferences isolate users and reject stale versions and revoked qualifications", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned preference test database required");
	const grants = [
		{ resource: "company", action: "read", scope: "own" },
		{ resource: "company", action: "duplicate_search", scope: "all" },
	];
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: { grants },
	});
	const service = new CustomerDuplicateSearchPreferencesService(db);
	const initial = await service.preferences("reader");
	expect(initial.version).toBeNull();
	expect(initial.columnOrder).toEqual([...customerDuplicateSearchColumns]);
	expect(initial.visibleColumns).toEqual([...customerDuplicateSearchColumns]);
	expect(await db.customerDuplicateSearchPreference.count()).toBe(0);
	const input = {
		columnOrder: [
			"number",
			"name",
			"stage",
			"shortName",
			"country",
			"owner",
			"source",
			"createdAt",
			"contactName",
			"email",
			"phone",
			"social",
			"previousOwner",
		] as const,
		visibleColumns: ["number", "name"] as const,
	};
	const saved = await service.save("reader", {
		columnOrder: [...input.columnOrder],
		visibleColumns: [...input.visibleColumns],
		version: null,
	});
	expect(saved.version).toBe(1);
	expect(await service.preferences("reader")).toEqual(saved);
	expect(await db.accessAudit.count()).toBe(1);
	expect((await service.save("reader", { ...saved })).version).toBe(1);
	expect(await db.accessAudit.count()).toBe(1);
	await expect(
		service.save("reader", {
			columnOrder: [...input.columnOrder],
			visibleColumns: ["number"],
			version: null,
		}),
	).rejects.toThrow();
	expect((await service.preferences("reader")).visibleColumns).toEqual([
		"number",
		"name",
	]);
	await expect(
		service.save("reader", {
			columnOrder: [...input.columnOrder],
			visibleColumns: ["name"],
			version: 1,
		}),
	).rejects.toThrow();
	await expect(
		service.save("reader", {
			columnOrder: [...input.columnOrder.slice(0, 7), "number"],
			visibleColumns: ["number"],
			version: 1,
		}),
	).rejects.toThrow();
	await expect(service.preferences("hidden")).rejects.toThrow();
	await db.accessMember.create({
		data: { userId: "hidden", roleIds: ["reader-role"] },
	});
	expect((await service.preferences("hidden")).version).toBeNull();
	const other = await service.save("hidden", {
		columnOrder: [...customerDuplicateSearchColumns],
		visibleColumns: ["number", "country"],
		version: null,
	});
	expect(other.visibleColumns).toEqual(["number", "country"]);
	expect((await service.preferences("reader")).visibleColumns).toEqual([
		"number",
		"name",
	]);
	const updated = await service.save("reader", {
		...saved,
		visibleColumns: ["number"],
		version: 1,
	});
	expect(updated.version).toBe(2);
	await expect(service.save("reader", { ...saved })).rejects.toThrow();
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
	});
	await expect(service.preferences("reader")).rejects.toThrow();
	await expect(service.save("reader", { ...updated })).rejects.toThrow();
	expect(await db.customerDuplicateSearchPreference.count()).toBe(2);
	expect(await db.accessAudit.count()).toBe(3);
	const legacyOrder: Array<(typeof customerDuplicateSearchColumns)[number]> = [
		"number",
		"stage",
		"name",
		"shortName",
		"country",
		"owner",
		"source",
		"createdAt",
	];
	await db.customerDuplicateSearchPreference.update({
		where: { userId: "hidden" },
		data: { columnOrder: legacyOrder, visibleColumns: ["number", "country"] },
	});
	await db.accessRole.update({
		where: { id: "reader-role" },
		data: { grants },
	});
	const legacyPreference = await service.preferences("hidden");
	expect(legacyPreference.columnOrder).toEqual([
		...legacyOrder,
		"contactName",
		"email",
		"phone",
		"previousOwner",
		"social",
	]);
	expect(legacyPreference.visibleColumns).toEqual(["number", "country"]);
	expect(
		(
			await db.customerDuplicateSearchPreference.findUnique({
				where: { userId: "hidden" },
			})
		)?.columnOrder,
	).toEqual(legacyOrder);
	expect(await db.accessAudit.count()).toBe(3);
	const previousTwelve = customerDuplicateSearchColumns.filter(
		(id) => id !== "previousOwner",
	);
	await db.customerDuplicateSearchPreference.update({
		where: { userId: "hidden" },
		data: {
			columnOrder: previousTwelve,
			visibleColumns: ["number", "country"],
		},
	});
	const normalizedTwelve = await service.preferences("hidden");
	expect(normalizedTwelve.columnOrder).toEqual([
		...previousTwelve,
		"previousOwner",
	]);
	expect(normalizedTwelve.visibleColumns).toEqual(["number", "country"]);
	expect(
		(
			await db.customerDuplicateSearchPreference.findUniqueOrThrow({
				where: { userId: "hidden" },
			})
		).columnOrder,
	).toEqual(previousTwelve);
	expect(await db.accessAudit.count()).toBe(3);
}, 30000);
test("nested required reminder relations preserve company scope in real SQL", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned search test database required");
	const startsAt = new Date("2026-01-02T03:04:05Z");
	for (const companyId of ["alpha", "hidden", "recycled"]) {
		const schedule = await db.customerSchedule.create({
			data: {
				companyId,
				createdById: "reader",
				requestId: `scope-${companyId}`,
				inputHash: "fixture",
				isAllDay: false,
				title: `Schedule ${companyId}`,
				startsAt,
				endsAt: new Date("2026-01-02T04:04:05Z"),
				timezone: "UTC",
			},
		});
		await db.customerScheduleReminderNotice.create({
			data: {
				scheduleId: schedule.id,
				scheduleVersion: 1,
				recipientId: "reader",
				occurrenceStartsAt: startsAt,
				reminderAt: startsAt,
			},
		});
	}
	const guarded = scopedDatabase(db, () => ({
		scopes: {
			Company: { ownerId: "reader", recycleEntry: { is: null } },
		},
	}));
	const args = {
		where: { recipientId: "reader" },
		include: {
			schedule: {
				select: { id: true, company: { select: { id: true, name: true } } },
			},
		},
	};
	const rows = await guarded.customerScheduleReminderNotice.findMany(args);
	expect(rows.map((row) => row.schedule.company?.id)).toEqual(["alpha"]);
	const transactional = await guarded.$transaction((tx) =>
		tx.customerScheduleReminderNotice.findMany(args),
	);
	expect(transactional.map((row) => row.schedule.company?.id)).toEqual([
		"alpha",
	]);
	expect(await db.customerScheduleReminderNotice.count()).toBe(3);
}, 30000);
