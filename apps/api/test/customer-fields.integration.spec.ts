import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerFieldsService } from "../src/companies/customer-fields.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("custom field definitions stay versioned, permissioned and unique", async () => {
	await useEmptyCustomerFieldCatalog(db);
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned custom fields",
			slug: "owned-custom-fields",
			createdAt: new Date(),
		},
	});
	for (const [id, role] of [
		["alice", "owner"],
		["bob", "member"],
	] as const) {
		await db.user.create({
			data: { id, name: id, email: `${id}-fields@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role,
				createdAt: new Date(),
			},
		});
	}
	const fields = new CustomerFieldsService(db);
	expect(await fields.list("alice", {})).toEqual({
		total: 0,
		page: 1,
		pageSize: 50,
		rows: [],
	});
	await expect(
		fields.save("bob", { name: "Owned tier", type: "TEXT" }),
	).rejects.toThrow("没有访问自定义字段的权限");

	const tier = await fields.save("alice", {
		name: "Tier",
		type: "TEXT",
		required: true,
	});
	const seats = await fields.save("alice", {
		name: "Seats",
		type: "NUMBER",
	});
	const carrier = await db.company.create({
		data: {
			name: "Owned value carrier",
			ownerId: "alice",
			customerType: "CUSTOMER",
		},
	});
	expect(
		await fields.setValues("alice", {
			target: "COMPANY",
			id: carrier.id,
			values: { [tier.id]: " gold ", [seats.id]: "12" },
		}),
	).toEqual({
		id: carrier.id,
		customFields: { [tier.id]: "gold", [seats.id]: 12 },
	});
	expect(
		await fields.setValues("alice", {
			target: "COMPANY",
			id: carrier.id,
			values: { [seats.id]: 8 },
		}),
	).toEqual({
		id: carrier.id,
		customFields: { [tier.id]: "gold", [seats.id]: 8 },
	});
	const empty = await db.company.create({
		data: {
			name: "Owned empty carrier",
			ownerId: "alice",
			customerType: "CUSTOMER",
		},
	});
	await expect(
		fields.setValues("alice", { target: "COMPANY", id: empty.id, values: {} }),
	).rejects.toThrow("「Tier」为必填");
	await expect(
		fields.setValues("alice", {
			target: "COMPANY",
			id: carrier.id,
			values: { [tier.id]: null },
		}),
	).rejects.toThrow("「Tier」为必填");
	await expect(
		fields.setValues("alice", {
			target: "COMPANY",
			id: carrier.id,
			values: { [tier.id]: "gold", nope: "x" },
		}),
	).rejects.toThrow("未知字段");
	expect(
		await fields.values("alice", { target: "COMPANY", id: carrier.id }),
	).toEqual({ values: { [tier.id]: "gold", [seats.id]: 8 } });
	expect(
		await fields.grid("alice", {
			target: "COMPANY",
			ids: [carrier.id, carrier.id],
		}),
	).toEqual({ values: { [carrier.id]: { [tier.id]: "gold", [seats.id]: 8 } } });
	expect(
		(
			await fields.grid("alice", {
				target: "COMPANY",
				ids: ["missing-company"],
			})
		).values,
	).toEqual({});
	await expect(
		fields.setValues("bob", {
			target: "COMPANY",
			id: carrier.id,
			values: { [tier.id]: "gold" },
		}),
	).rejects.toThrow();
	expect(
		await db.accessAudit.count({ where: { action: "customer_field.values" } }),
	).toBe(2);

	const created = await fields.save("alice", {
		name: "Owned tier",
		type: "TEXT",
		required: true,
		position: 3,
	});
	expect(created).toMatchObject({
		name: "Owned tier",
		type: "TEXT",
		required: true,
		visible: true,
		position: 3,
		version: 1,
	});
	await expect(
		fields.save("alice", { name: "owned TIER", type: "NUMBER" }),
	).rejects.toThrow("自定义字段已变更，请重新加载");

	const updated = await fields.save("alice", {
		id: created.id,
		version: 1,
		name: "Owned tier",
		type: "NUMBER",
		visible: false,
	});
	expect(updated).toMatchObject({ type: "NUMBER", visible: false, version: 2 });
	await expect(
		fields.save("alice", {
			id: created.id,
			version: 1,
			name: "Owned tier",
			type: "TEXT",
		}),
	).rejects.toThrow("自定义字段已变更，请重新加载");
	await expect(
		fields.delete("alice", { id: created.id, version: 1 }),
	).rejects.toThrow("自定义字段已变更，请重新加载");

	const company = await db.company.create({
		data: {
			name: "Owned field carrier",
			ownerId: "alice",
			customerType: "CUSTOMER",
			customFields: { "owned tier": "gold" },
		},
		select: { customFields: true },
	});
	expect(company.customFields).toEqual({ "owned tier": "gold" });
	const contact = await db.contact.create({
		data: {
			firstName: "Owner",
			companyId: undefined,
			ownerId: "alice",
			customFields: { "owned tier": "silver" },
		},
		select: { customFields: true },
	});
	expect(contact.customFields).toEqual({ "owned tier": "silver" });

	expect(await fields.delete("alice", { id: created.id, version: 2 })).toEqual({
		id: created.id,
	});
	await fields.delete("alice", { id: tier.id, version: tier.version });
	await fields.delete("alice", { id: seats.id, version: seats.version });
	expect((await fields.list("alice", {})).total).toBe(0);
});
