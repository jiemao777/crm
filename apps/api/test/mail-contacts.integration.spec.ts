import { afterAll, beforeAll, expect, it } from "bun:test";
import { db } from "@crm/db";
import { defaultCustomerDuplicatePolicy } from "@crm/db/customer-duplicate-policy";
import { mailDuplicateCompanyIds } from "../src/mail-contacts/mail-customer-duplicates";
import { mailFixture } from "./support/mail-fixture";

const fixture = mailFixture();
beforeAll(() => fixture.start(), 30000);
afterAll(() => fixture.stop());
type Listing = {
	total: number;
	rows: { id: string; email: string; version: number }[];
};
const list = (source: string, filters = {}, actor = 0) =>
	fixture.rpc<Listing>("mailContacts.list", { source, filters }, false, actor);

it("filters source accounts by identity including inactive accounts and combines duplicate flags", async () => {
	const actor = fixture.current.actors[0];
	const account = await db.customerSourceDetail.create({
		data: {
			provider: "ALIBABA",
			externalId: "mail-rule-test",
			name: "Historical store",
			inactive: true,
		},
	});
	const company = await db.company.create({
		data: {
			name: "Source rules test",
			customerType: "CUSTOMER",
			ownerId: actor,
			sourceDetailId: account.id,
			sourceDuplicateFlag: true,
			leadSource: "Alibaba",
		},
	});
	const contact = await db.contact.create({
		data: {
			firstName: "Source",
			email: "source@example.test",
			ownerId: actor,
			companyId: company.id,
		},
	});
	try {
		const options = await fixture.rpc<{
			sourceDetails: { id: string; inactive: boolean }[];
		}>("mailContacts.options", undefined);
		expect(
			options.data.sourceDetails.find((row) => row.id === account.id)?.inactive,
		).toBe(true);
		const found = await list("customer", {
			sourceDetails: [account.id],
			duplicate: "yes",
		});
		expect(found.status).toBe(200);
		expect(found.data.rows.map((row) => row.id)).toEqual([contact.id]);
		expect(
			(await list("customer", { sourceDetails: [account.id], duplicate: "no" }))
				.data.total,
		).toBe(0);
		expect(
			(
				await list("customer", {
					sourceDetails: [account.id],
					leadSource: "Other",
				})
			).data.total,
		).toBe(0);
		expect(
			(await list("customer", { sourceDetails: ["missing"] })).data.total,
		).toBe(0);
		expect(
			(
				await list("customer", { sourceDetails: ["missing", account.id] })
			).data.rows.map((row) => row.id),
		).toEqual([contact.id]);
	} finally {
		await db.contact.delete({ where: { id: contact.id } });
		await db.company.delete({ where: { id: company.id } });
		await db.customerSourceDetail.delete({ where: { id: account.id } });
	}
});

it("uses configured duplicate fields, distinct customers, visibility and imported historical decisions", async () => {
	const actor = fixture.current.actors[0];
	if (!actor) throw Error("Fixture actor missing");
	const policy = defaultCustomerDuplicatePolicy("CUSTOMER");
	const rows = await Promise.all(
		[
			{ name: "Alpha", email: "ONE@shared.test" },
			{ name: "Beta", email: "one@shared.test" },
			{ name: "Gamma", email: "other@shared.test" },
			{ name: "Imported", sourceDuplicateFlag: true },
			{
				name: "Dismissed",
				email: "one@shared.test",
				sourceDuplicateFlag: false,
			},
		].map((data) =>
			db.company.create({
				data: { ...data, customerType: "CUSTOMER", ownerId: actor },
			}),
		),
	);
	const ids = rows.map((row) => row.id);
	const scope = { id: { in: ids } };
	const [a, b, c, historical, dismissed] = rows;
	if (!a || !b || !c || !historical || !dismissed)
		throw Error("Fixture rows missing");
	await db.customerDuplicateSettings.upsert({
		where: { scenario: "CUSTOMER" },
		create: {
			scenario: "CUSTOMER",
			rules: policy.rules,
			emailMode: "FULL",
			updatedById: actor,
		},
		update: { rules: policy.rules, emailMode: "FULL" },
	});
	try {
		expect(
			(await mailDuplicateCompanyIds(db, scope, {}, "CUSTOMER")).sort(),
		).toEqual([a.id, b.id, historical.id].sort());
		expect(
			await mailDuplicateCompanyIds(db, { id: a.id }, {}, "CUSTOMER"),
		).toEqual([]);
		await db.customerDuplicateSettings.update({
			where: { scenario: "CUSTOMER" },
			data: { emailMode: "SUFFIX" },
		});
		expect(
			(await mailDuplicateCompanyIds(db, scope, {}, "CUSTOMER")).sort(),
		).toEqual([a.id, b.id, c.id, historical.id].sort());
		await db.customerDuplicateSettings.update({
			where: { scenario: "CUSTOMER" },
			data: { rules: { ...policy.rules, email: "IGNORE" } },
		});
		expect(await mailDuplicateCompanyIds(db, scope, {}, "CUSTOMER")).toEqual([
			historical.id,
		]);
		await db.contact.createMany({
			data: [a, b].map((row) => ({
				firstName: "Phone",
				phone: "+1234567",
				companyId: row.id,
				ownerId: actor,
			})),
		});
		expect(
			(await mailDuplicateCompanyIds(db, scope, {}, "CUSTOMER")).sort(),
		).toEqual([a.id, b.id, historical.id].sort());
		expect(
			await mailDuplicateCompanyIds(
				db,
				scope,
				{ id: "inaccessible" },
				"CUSTOMER",
			),
		).toEqual([historical.id]);
		await db.customerRecycleEntry.create({
			data: { companyId: b.id, deletedById: actor },
		});
		expect(await mailDuplicateCompanyIds(db, scope, {}, "CUSTOMER")).toEqual([
			historical.id,
		]);
	} finally {
		await db.contact.deleteMany({ where: { companyId: { in: ids } } });
		await db.company.deleteMany({ where: scope });
		await db.customerDuplicateSettings.delete({
			where: { scenario: "CUSTOMER" },
		});
	}
});

it("isolates personal entries, validates edits, and applies group and keyword search", async () => {
	const saved = await fixture.rpc<{ id: string }>(
		"mailContacts.save",
		{
			scope: "PERSONAL",
			name: "Directory QA",
			email: "DIRECTORY@example.test",
			groupName: "Suppliers",
		},
		true,
	);
	expect(saved.status).toBe(200);
	const id = saved.data.id;
	expect(
		(await list("personal", {}, 1)).data.rows.some((row) => row.id === id),
	).toBe(false);
	const found = await fixture.rpc<Listing>("mailContacts.list", {
		source: "personal",
		q: "directory",
		group: "Suppliers",
	});
	expect(found.data.rows.find((row) => row.id === id)?.email).toBe(
		"directory@example.test",
	);
	expect(
		(
			await fixture.rpc(
				"mailContacts.save",
				{
					id,
					version: 1,
					scope: "PERSONAL",
					name: "Foreign",
					email: "foreign@example.test",
				},
				true,
				1,
			)
		).status,
	).toBe(409);
	expect(
		(
			await fixture.rpc(
				"mailContacts.save",
				{
					id,
					version: 1,
					scope: "PERSONAL",
					name: "Renamed",
					email: "directory@example.test",
				},
				true,
			)
		).status,
	).toBe(200);
	expect(
		(await fixture.rpc("mailContacts.remove", { id, version: 1 }, true)).status,
	).toBe(409);
	expect(
		(await fixture.rpc("mailContacts.remove", { id, version: 2 }, true)).status,
	).toBe(200);
	expect((await list("personal")).data.rows.some((row) => row.id === id)).toBe(
		false,
	);
});

it("shares company entries while checking the current administrator role on writes", async () => {
	const input = {
		scope: "TEAM",
		name: "Company QA",
		email: "team@example.test",
	};
	await db.member.updateMany({
		where: { userId: fixture.current.actors[0] },
		data: { role: "member" },
	});
	expect((await fixture.rpc("mailContacts.save", input, true)).status).toBe(
		403,
	);
	await db.member.updateMany({
		where: { userId: fixture.current.actors[0] },
		data: { role: "admin" },
	});
	const saved = await fixture.rpc<{ id: string }>(
		"mailContacts.save",
		input,
		true,
	);
	expect(saved.status).toBe(200);
	expect(
		(await list("team", {}, 1)).data.rows.some(
			(row) => row.id === saved.data.id,
		),
	).toBe(true);
	expect(
		(
			await fixture.rpc(
				"mailContacts.remove",
				{ id: saved.data.id, version: 1 },
				true,
				1,
			)
		).status,
	).toBe(403);
	await db.member.updateMany({
		where: { userId: fixture.current.actors[0] },
		data: { role: "member" },
	});
	expect(
		(
			await fixture.rpc(
				"mailContacts.save",
				{ ...input, id: saved.data.id, version: 1 },
				true,
			)
		).status,
	).toBe(403);
});

it("combines customer fields, primary contacts and dates without including leads or empty email", async () => {
	const actor = fixture.current.actors[0]!;
	const company = await db.company.create({
		data: {
			name: "Directory Filter Company",
			customerType: "CUSTOMER",
			ownerId: actor,
			poolState: "PRIVATE",
			customerStarRating: 4,
			country: "Germany",
			purchaseIntent: "HIGH",
			source: "IMPORT",
			createdAt: new Date("2026-10-20T12:00:00Z"),
		},
	});
	const contact = await db.contact.create({
		data: {
			firstName: "Filter",
			email: "filter@example.test",
			ownerId: actor,
			companyId: company.id,
		},
	});
	await db.contact.create({
		data: { firstName: "Empty", ownerId: actor, companyId: company.id },
	});
	await db.company.update({
		where: { id: company.id },
		data: { primaryContactId: contact.id },
	});
	const filters = {
		ratings: [4],
		countries: ["Germany"],
		purchaseIntent: "HIGH",
		sources: ["IMPORT"],
		primary: "yes",
		createdFrom: "2026-10-20",
		createdTo: "2026-10-20",
	};
	const matching = await fixture.rpc<Listing>("mailContacts.list", {
		source: "customer",
		q: "Directory Filter",
		filters,
	});
	expect(matching.status).toBe(200);
	expect(matching.data.rows.map((row) => row.id)).toEqual([contact.id]);
	expect(
		(
			await fixture.rpc<Listing>("mailContacts.list", {
				source: "customer",
				q: "Directory Filter",
				filters: { ...filters, ratings: [1] },
			})
		).data.total,
	).toBe(0);
	expect(
		(
			await fixture.rpc<Listing>("mailContacts.list", {
				source: "lead",
				q: "Directory Filter",
			})
		).data.total,
	).toBe(0);
	expect(
		(
			await fixture.rpc("mailContacts.list", {
				source: "customer",
				filters: { createdFrom: "2026-10-21", createdTo: "2026-10-20" },
			})
		).status,
	).toBe(400);
	await db.company.update({
		where: { id: company.id },
		data: { primaryContactId: null },
	});
	await db.contact.deleteMany({ where: { companyId: company.id } });
	await db.company.delete({ where: { id: company.id } });
});
