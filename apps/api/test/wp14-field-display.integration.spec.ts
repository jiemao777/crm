import { afterAll, beforeAll, expect, test } from "bun:test";
import { db } from "@crm/db";
import { COMPANY_FIELD_CATALOG } from "@crm/db/customer-field-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";
import { mailFixture } from "./support/mail-fixture";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const fixture = mailFixture();
let admin: string;
let member: string;

beforeAll(async () => {
	await useEmptyCustomerFieldCatalog(db);
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "WP14",
			slug: "wp14",
			createdAt: new Date(),
		},
	});
	await fixture.start();
	const [owner, actor] = fixture.current.actors;
	if (!owner || !actor) throw new Error("Missing authenticated fixture users");
	admin = owner;
	member = actor;
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: admin },
		},
		data: { role: "admin" },
	});
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: member },
		},
		data: { role: "member" },
	});
	await db.company.create({
		data: { id: "wp14-backlog", name: "WP14 old", ownerId: member },
	});
	await db.company.create({
		data: {
			id: "wp14-stored",
			name: "WP14 stored",
			phone: "555-0010",
			ownerId: member,
		},
	});
	await db.contact.create({
		data: {
			id: "wp14-contact",
			firstName: "WP14",
			email: "private@example.test",
			ownerId: member,
		},
	});
}, 35000);

afterAll(() => fixture.stop());

const configure = (
	key: string,
	version: number,
	visible: boolean,
	required: boolean,
) =>
	fixture.rpc(
		"access.saveBuiltinField",
		{ key, version, visible, required },
		true,
	);

test("workspace field policies require admin, use version checks, and enforce create and historical updates", async () => {
	expect(
		(await fixture.rpc("access.fieldDisplay", undefined, false, 1)).status,
	).toBe(403);
	expect(
		(
			await fixture.rpc(
				"access.saveBuiltinField",
				{ key: "phone", version: 0, visible: true, required: true },
				true,
				1,
			)
		).status,
	).toBe(403);
	expect((await configure("name", 0, false, false)).status).toBe(400);
	expect((await configure("phone", 0, false, true)).status).toBe(400);
	expect((await configure("phone", 0, true, true)).status).toBe(200);
	expect((await configure("phone", 0, true, false)).status).toBe(409);
	const importPreview = await fixture.rpc<{
		rows: { valid: boolean; errors: string[] }[];
	}>(
		"customerImport.preview",
		{ csv: "name\nWP14 import", mapping: [{ column: 0, field: "name" }] },
		true,
	);
	expect(importPreview.status).toBe(200);
	expect(importPreview.data.rows[0]?.valid).toBe(false);
	expect(importPreview.data.rows[0]?.errors.join()).toContain("请填写必填字段");

	const missing = await fixture.rpc(
		"companies.create",
		{ name: "WP14 no phone" },
		true,
		1,
	);
	expect(missing.status).toBe(400);
	expect(await db.company.count({ where: { name: "WP14 no phone" } })).toBe(0);
	expect(
		(
			await fixture.rpc(
				"companies.update",
				{ id: "wp14-backlog", data: { description: "Preserved workflow" } },
				true,
				1,
			)
		).status,
	).toBe(200);
	expect(
		(
			await fixture.rpc(
				"companies.update",
				{ id: "wp14-stored", data: { phone: "" } },
				true,
				1,
			)
		).status,
	).toBe(400);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: "wp14-stored" } }))
			.phone,
	).toBe("555-0010");
	expect(
		(
			await fixture.rpc(
				"companies.create",
				{ name: "WP14 with phone", phone: "555-0789" },
				true,
				1,
			)
		).status,
	).toBe(200);

	expect((await configure("contact.title", 0, true, true)).status).toBe(200);
	expect(
		(
			await fixture.rpc(
				"contacts.create",
				{ firstName: "Missing title" },
				true,
				1,
			)
		).status,
	).toBe(400);
	expect(
		(
			await fixture.rpc(
				"contacts.create",
				{ firstName: "Entered title", title: "QA" },
				true,
				1,
			)
		).status,
	).toBe(200);
	expect(
		(
			await fixture.rpc(
				"companies.create",
				{
					name: "WP14 nested missing",
					phone: "555-0011",
					contacts: [{ firstName: "Nested" }],
				},
				true,
				1,
			)
		).status,
	).toBe(400);
	expect(
		await db.company.count({ where: { name: "WP14 nested missing" } }),
	).toBe(0);
	expect(
		(
			await fixture.rpc(
				"companies.create",
				{
					name: "WP14 nested valid",
					phone: "555-0011",
					contacts: [{ firstName: "Nested", title: "QA" }],
				},
				true,
				1,
			)
		).status,
	).toBe(200);
}, 35000);

test("visibility applies to administrators and members, preserves hidden values and published export selections", async () => {
	expect((await configure("phone", 1, false, false)).status).toBe(200);
	expect((await configure("contact.email", 0, false, false)).status).toBe(200);
	for (const actor of [0, 1]) {
		const company = await fixture.rpc<{ phone: string | null }>(
			"companies.byId",
			{ id: "wp14-stored" },
			false,
			actor,
		);
		expect(company.status).toBe(200);
		expect(company.data.phone).toBeNull();
		const contact = await fixture.rpc<{ email: string | null }>(
			"contacts.byId",
			{ id: "wp14-contact" },
			false,
			actor,
		);
		expect(contact.status).toBe(200);
		expect(contact.data.email).toBeNull();
	}
	expect(
		(
			await fixture.rpc(
				"companies.update",
				{ id: "wp14-stored", data: { phone: "555-9999" } },
				true,
				1,
			)
		).status,
	).toBe(403);
	expect(
		(
			await fixture.rpc(
				"companies.exportSelected",
				{ ids: ["wp14-stored"], columns: ["phone"] },
				true,
				1,
			)
		).status,
	).toBe(403);
	expect((await configure("phone", 2, true, false)).status).toBe(200);
	expect(
		(
			await fixture.rpc<{ phone: string }>(
				"companies.byId",
				{ id: "wp14-stored" },
				false,
				1,
			)
		).data.phone,
	).toBe("555-0010");

	const role = await db.accessRole.create({
		data: {
			name: "WP14 role",
			grants: [{ resource: "company", action: "create", scope: "all" }],
		},
	});
	const rules = Object.fromEntries(
		COMPANY_FIELD_CATALOG.map(([key]) => [
			key,
			key === "fax" ? ["read"] : ["read", "create", "update", "export"],
		]),
	);
	await db.accessRoleFieldPolicy.create({
		data: { roleId: role.id, rules: { company: rules, customer_pool: rules } },
	});
	expect((await configure("fax", 0, true, true)).status).toBe(409);
}, 35000);

test("filtered export shares the current record visibility and maps supported search modes and filters", async () => {
	const id = "wp15-export-fixture";
	await db.company.create({
		data: {
			id,
			name: "WP15 North Trading",
			customerNumber: "WPFIFTEEN",
			ownerId: admin,
			mainProductCategoryIds: ["wp15-main"],
		},
	});
	await db.customerFollow.create({ data: { companyId: id, userId: admin } });
	await db.activity.create({
		data: {
			companyId: id,
			createdById: admin,
			type: "CALL",
			occurredAt: new Date(Date.now() - 10 * 86400000),
		},
	});
	const count = async (filters: object) => {
		const result = await fixture.rpc<{ count: number }>(
			"customerExportJobs.previewFiltered",
			{ filters },
		);
		expect(result.status).toBe(200);
		return result.data.count;
	};
	expect(await count({ keywordMode: "words", q: "Trading North WP15" })).toBe(
		1,
	);
	expect(await count({ keywordMode: "prefix", q: "Trading North WP15" })).toBe(
		0,
	);
	expect(
		await count({
			keywordMode: "prefix",
			q: "WPFIFTEEN",
			following: "true",
			mainProductIds: ["wp15-main"],
		}),
	).toBe(1);
	expect(
		await count({
			keywordMode: "prefix",
			q: "WPFIFTEEN",
			mainProductIds: ["wp15-missing"],
		}),
	).toBe(0);
	expect(
		await count({
			keywordMode: "prefix",
			q: "WPFIFTEEN",
			contactWindow: "last7days",
		}),
	).toBe(0);
	expect(
		await count({
			keywordMode: "prefix",
			q: "WPFIFTEEN",
			contactWindow: "last14days",
		}),
	).toBe(1);
});
