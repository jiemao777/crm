import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	supplierBankInput,
	supplierContactInput,
	supplierListInput,
	supplierQuoteInput,
	supplierSaveInput,
} from "../src/suppliers/suppliers.contracts";
import { SuppliersService } from "../src/suppliers/suppliers.service";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(target.hostname !== "127.0.0.1" ||
		target.port !== "55442" ||
		target.pathname !== "/crm_fumeng_m2_tests")
)
	throw new Error("M2 tests require the separate 55442 runner database");

const prefix = randomUUID();
const owner = `owner-${prefix}`;
const viewer = `viewer-${prefix}`;
const service = new SuppliersService(db);
const profile = {
	code: `${prefix}-abc`,
	name: `测试供应商 ${prefix}`,
	status: "lead",
};
const generalInput = supplierListInput.parse({ q: prefix });
const products = {
	id: `product-${prefix}`,
	code: prefix,
	normalizedCode: prefix,
	name: "测试产品",
	organizationId: WORKSPACE_ID,
};

beforeAll(async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: "测试",
			slug: "m2-test",
			createdAt: new Date(),
		},
		update: {},
	});
	for (const userId of [owner, viewer]) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@example.test` },
		});
		await db.member.create({
			data: {
				id: userId,
				organizationId: WORKSPACE_ID,
				userId,
				role: userId === owner ? "owner" : "member",
				createdAt: new Date(),
			},
		});
	}
	await db.accessRole.create({
		data: {
			id: viewer,
			name: viewer,
			grants: [{ resource: "supplier", action: "read", scope: "all" }],
		},
	});
	await db.accessMember.create({ data: { userId: viewer, roleIds: [viewer] } });
	await db.productCatalogEntry.create({ data: products });
});

afterAll(async () => {
	const where = { supplier: { createdById: owner } };
	await db.supplierProductPrice.deleteMany({
		where: { supplierProduct: where },
	});
	await db.supplierProduct.deleteMany({ where });
	await db.supplierContact.deleteMany({ where });
	await db.supplierBankAccount.deleteMany({ where });
	await db.supplier.deleteMany({
		where: { OR: [{ createdById: owner }, { legacySourceId: prefix }] },
	});
	await db.productCatalogEntry.deleteMany({ where: { id: products.id } });
	await db.accessAudit.deleteMany({
		where: { actorId: { in: [owner, viewer] } },
	});
	await db.accessMember.deleteMany({ where: { userId: viewer } });
	await db.accessRole.deleteMany({ where: { id: viewer } });
	await db.member.deleteMany({ where: { id: { in: [owner, viewer] } } });
	await db.user.deleteMany({ where: { id: { in: [owner, viewer] } } });
	await db.$disconnect();
});

test("供应商 CRUD、联系人、银行权限、追加报价、历史只读、分页和审计", async () => {
	const item = await service.save(owner, supplierSaveInput.parse(profile));
	const created = await service.detail(owner, item.id);
	expect(created.code).toMatch(/^SUP-\d{6}$/);
	expect(created.status).toBe("lead");
	const updated = await service.save(
		owner,
		supplierSaveInput.parse({
			...profile,
			id: item.id,
			version: item.version,
			status: "deal",
			advantages: "现货库存",
			salespersonId: viewer,
			countryCode: "历史地区",
			defaultCurrency: "旧币种",
			incoterm: "历史术语",
		}),
	);
	await expect(service.remove(owner, item)).rejects.toMatchObject({
		status: 409,
	});
	await expect(
		service.save(
			viewer,
			supplierSaveInput.parse({ ...profile, code: `${prefix}-denied` }),
		),
	).rejects.toMatchObject({ status: 403 });
	const contact = await service.saveContact(
		owner,
		supplierContactInput.parse({
			supplierId: item.id,
			name: "测试联系人",
			isPrimary: true,
		}),
	);
	const contactUpdated = await service.saveContact(
		owner,
		supplierContactInput.parse({
			...contact,
			supplierId: item.id,
			name: "更新联系人",
			isPrimary: true,
		}),
	);
	const bank = await service.saveBank(
		owner,
		supplierBankInput.parse({
			supplierId: item.id,
			bankName: "测试银行",
			number: "1234567890",
			isDefault: true,
		}),
	);
	const bankUpdated = await service.saveBank(
		owner,
		supplierBankInput.parse({
			...bank,
			supplierId: item.id,
			bankName: "更新银行",
			isDefault: true,
		}),
	);
	const detail = await service.detail(owner, item.id);
	expect(detail).toMatchObject({
		advantages: "现货库存",
		salespersonId: viewer,
		salesperson: { name: viewer },
		countryCode: "历史地区",
		defaultCurrency: "旧币种",
		incoterm: "历史术语",
	});
	expect(detail.contacts[0]?.name).toBe("更新联系人");
	expect(detail.accounts[0]?.number).not.toBe("1234567890");
	expect(await service.bankNumber(owner, item.id, bank.id)).toEqual({
		number: "1234567890",
	});
	expect(await service.bankNumber(viewer, item.id, bank.id)).toEqual({
		number: "1234567890",
	});
	expect((await service.detail(viewer, item.id)).accounts).toMatchObject([
		{ number: "••••7890" },
	]);
	await service.removeContact(owner, {
		...contactUpdated,
		supplierId: item.id,
	});
	await service.removeBank(owner, { ...bankUpdated, supplierId: item.id });
	const quote = {
		supplierId: item.id,
		productId: products.id,
		currency: "USD",
		priceUnit: "件",
		quoteDate: "2026-11-02",
	};
	await service.addQuote(
		owner,
		supplierQuoteInput.parse({ ...quote, unitPrice: "3.123456" }),
	);
	await service.addQuote(
		owner,
		supplierQuoteInput.parse({
			...quote,
			unitPrice: "2.222222",
			quoteDate: "2026-11-20",
		}),
	);
	await service.addQuote(
		owner,
		supplierQuoteInput.parse({
			...quote,
			unitPrice: "1.111111",
			quoteDate: "2026-11-01",
		}),
	);
	const linkId = (await service.detail(owner, item.id)).products[0]?.id;
	if (!linkId) throw new Error("报价缺少产品关联");
	const history = await service.quoteHistory(owner, {
		supplierId: item.id,
		linkId,
		page: 1,
		pageSize: 2,
	});
	expect(history.total).toBe(3);
	expect(history.rows.map((row) => row.unitPrice)).toEqual([
		"2.222222",
		"3.123456",
	]);
	expect(
		(await service.comparisons(owner, products.id))[0]?.latest.unitPrice,
	).toBe("2.222222");
	await expect(service.remove(owner, updated)).rejects.toMatchObject({
		status: 409,
	});
	const historical = await db.supplier.create({
		data: {
			code: `${prefix}-history`,
			normalizedCode: `${prefix}-history`,
			name: "历史供应商",
			legacySource: "FUMENG",
			legacySourceId: prefix,
		},
	});
	await expect(service.remove(owner, historical)).rejects.toMatchObject({
		status: 403,
	});
	await expect(
		service.saveContact(
			owner,
			supplierContactInput.parse({
				supplierId: historical.id,
				name: "不应写入",
			}),
		),
	).rejects.toMatchObject({ status: 403 });
	await expect(
		service.addQuote(
			owner,
			supplierQuoteInput.parse({
				...quote,
				supplierId: historical.id,
				unitPrice: "1",
			}),
		),
	).rejects.toMatchObject({ status: 403 });
	const archived = await service.list(owner, {
		...generalInput,
		source: "fumeng",
	});
	expect(archived.rows.map((row) => row.id)).toEqual([historical.id]);
	expect(
		await service.export(owner, { ...generalInput, source: "fumeng" }),
	).toContain("孚盟历史");
	await expect(service.export(viewer, generalInput)).rejects.toMatchObject({
		status: 403,
	});
	const disposable = await service.save(
		owner,
		supplierSaveInput.parse({ ...profile, code: `${prefix}-delete` }),
	);
	await service.remove(owner, disposable);
	const audit = await db.accessAudit.findMany({ where: { actorId: owner } });
	expect(audit.map((row) => row.action)).toContain("supplier.quote.create");
	expect(JSON.stringify(audit)).not.toContain("1234567890");
});

test("读取历史供应商可以查看完整账号，停用和撤销读取权限后拒绝", async () => {
	const record = await db.supplier.create({
		data: {
			code: prefix + "-history-bank",
			normalizedCode: prefix + "-history-bank",
			name: "历史供应商",
			legacySource: "FUMENG",
			legacySourceId: prefix + "-bank",
			createdByName: viewer,
			legacyCreatorName: viewer,
			salespersonId: viewer,
			accounts: { create: { bankName: "历史银行", number: "1234 0099" } },
		},
		include: { accounts: true },
	});
	const id = record.accounts[0]!.id;
	try {
		expect(await service.detail(viewer, record.id)).toMatchObject({
			canReadBankAccounts: true,
			canRevealBankNumber: true,
			canSubmitChanges: false,
			accounts: [{ number: "••••0099" }],
		});
		expect(await service.bankNumber(viewer, record.id, id)).toEqual({
			number: "1234 0099",
		});
		expect(await service.bankNumber(owner, record.id, id)).toEqual({
			number: "1234 0099",
		});
		await db.supplier.update({
			where: { id: record.id },
			data: { createdById: viewer },
		});
		expect(await service.detail(viewer, record.id)).toMatchObject({
			canReadBankAccounts: true,
			canRevealBankNumber: true,
			accounts: [{ number: "••••0099" }],
		});
		expect(await service.bankNumber(viewer, record.id, id)).toEqual({
			number: "1234 0099",
		});
		await db.user.update({
			where: { id: viewer },
			data: { disabledAt: new Date() },
		});
		await expect(
			service.bankNumber(viewer, record.id, id),
		).rejects.toMatchObject({ status: 403 });
		await db.user.update({ where: { id: viewer }, data: { disabledAt: null } });
		await db.accessRole.update({ where: { id: viewer }, data: { grants: [] } });
		await expect(
			service.bankNumber(viewer, record.id, id),
		).rejects.toMatchObject({ status: 403 });
	} finally {
		await db.user.update({ where: { id: viewer }, data: { disabledAt: null } });
		await db.accessRole.update({
			where: { id: viewer },
			data: {
				grants: [{ resource: "supplier", action: "read", scope: "all" }],
			},
		});
		await db.supplierBankAccount.delete({ where: { id } });
		await db.supplier.delete({ where: { id: record.id } });
	}
});
