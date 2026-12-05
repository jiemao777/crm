import { beforeAll, expect, spyOn, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import ExcelJS from "exceljs";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	orderCreateInput,
	quotationCreateInput,
} from "../src/deals/deals.contracts";
import { DealsService } from "../src/deals/deals.service";
import { fundAccountSaveInput } from "../src/deals/fund-accounts.contracts";
import { FundAccountsService } from "../src/deals/fund-accounts.service";
import {
	maskDocumentFundAccount,
	salesOrderDocumentSnapshot,
} from "../src/deals/sales-order-document-snapshot";
import { renderSalesOrderDocumentXlsx } from "../src/deals/sales-order-document-xlsx";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const owner = "owned-fund-owner";
const admin = "owned-fund-admin";
const member = "owned-fund-member";
const outsider = "owned-fund-outsider";
const dealId = "owned-fund-deal";
const accounts = new FundAccountsService(db);
const agent = new AgentTriggerService(db);
spyOn(agent, "inquiryChanged").mockResolvedValue(undefined);
const orders = new DealsService(db, new ActivityStampService(db), agent);

beforeAll(async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Fund account test",
			slug: "fund-account-test",
			createdAt: new Date(),
		},
	});
	for (const [userId, role] of [
		[owner, "owner"],
		[admin, "admin"],
		[member, "member"],
		[outsider, null],
	] as const) {
		await db.user.create({
			data: { id: userId, email: `${userId}@example.test`, name: userId },
		});
		if (role) {
			await db.member.create({
				data: {
					id: userId,
					userId,
					organizationId: WORKSPACE_ID,
					role,
					createdAt: new Date(),
				},
			});
			await db.accessMember.create({ data: { userId } });
		}
	}
	const company = await db.company.create({
		data: { name: "Fund account buyer", ownerId: member },
	});
	await db.deal.create({
		data: {
			id: dealId,
			companyId: company.id,
			name: "Fund account inquiry",
			ownerId: member,
		},
	});
});

const accountInput = {
	name: "Settlement",
	holder: "Test holder",
	bank: "Test bank",
	number: "0000-0012-3456",
	address: "Test address",
	moreInformation: "Test notes",
	active: true,
	version: 0,
};

function createOrder(account?: { id: string; version: number }) {
	return orders.createOrder(
		orderCreateInput.parse({
			dealId,
			currency: "CNY",
			items: [{ description: "Part", quantity: 1, unitPrice: 100 }],
			fundAccountId: account?.id,
			expectedFundAccountVersion: account?.version,
		}),
		member,
	);
}

test("members read masked rows, admin writes are versioned and recorded without the bank number", async () => {
	const input = fundAccountSaveInput.parse(accountInput);
	await expect(accounts.list(outsider, 1)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(accounts.options(outsider)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(accounts.save(member, input)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	const account = await accounts.save(admin, input);
	await expect(
		accounts.save(
			owner,
			fundAccountSaveInput.parse({ ...input, name: "ＳＥＴＴＬＥＭＥＮＴ" }),
		),
	).rejects.toBeInstanceOf(ConflictException);
	expect(await accounts.list(member, 1)).toMatchObject({
		canManage: false,
		rows: [{ ...account, number: "••••3456" }],
	});
	expect(await accounts.list(admin, 1)).toMatchObject({ canManage: true });
	expect(await accounts.options(member)).toEqual([
		{ id: account.id, name: account.name, version: account.version },
	]);
	const edit = fundAccountSaveInput.parse({
		...input,
		id: account.id,
		version: account.version,
		number: undefined,
		address: "New test address",
	});
	const results = await Promise.allSettled([
		accounts.save(owner, edit),
		accounts.save(admin, edit),
	]);
	expect(
		results.filter((result) => result.status === "fulfilled"),
	).toHaveLength(1);
	expect(
		results.find((result) => result.status === "rejected")?.reason,
	).toBeInstanceOf(ConflictException);
	const saved = await db.fundAccount.findUniqueOrThrow({
		where: { id: account.id },
	});
	expect(saved).toMatchObject({ number: accountInput.number, version: 2 });
	const audit = await db.accessAudit.findMany({
		where: { targetId: account.id },
		orderBy: { createdAt: "asc" },
	});
	expect(audit.map(({ action }) => action)).toEqual([
		"fundAccount.create",
		"fundAccount.update",
	]);
	expect(JSON.stringify(audit)).not.toContain(accountInput.number);
});

test("order selection keeps a versioned snapshot and renders text into PI files", async () => {
	const account = await accounts.save(
		owner,
		fundAccountSaveInput.parse({ ...accountInput, name: "PI test account" }),
	);
	const order = await createOrder(account);
	await db.salesOrder.update({
		where: { id: order.id },
		data: { approvalState: null, status: "CONFIRMED" },
	});
	const { snapshot, sha256 } = await salesOrderDocumentSnapshot(
		db,
		member,
		order.id,
	);
	const revised = await accounts.save(
		admin,
		fundAccountSaveInput.parse({
			...accountInput,
			id: account.id,
			version: account.version,
			name: "PI test renamed",
			number: "0000-0012-9876",
		}),
	);
	await expect(createOrder(account)).rejects.toBeInstanceOf(ConflictException);
	const stopped = await accounts.save(
		admin,
		fundAccountSaveInput.parse({
			...accountInput,
			id: revised.id,
			version: revised.version,
			name: revised.name,
			number: undefined,
			active: false,
		}),
	);
	await expect(createOrder(stopped)).rejects.toBeInstanceOf(ConflictException);
	expect(
		(await accounts.options(member)).some((entry) => entry.id === account.id),
	).toBe(false);
	expect(await orders.order(order.id, member)).toMatchObject({
		fundAccount: { name: account.name, number: "••••3456" },
	});
	expect(await salesOrderDocumentSnapshot(db, member, order.id)).toEqual({
		snapshot,
		sha256,
	});
	await expect(
		salesOrderDocumentSnapshot(db, outsider, order.id),
	).rejects.toBeInstanceOf(ForbiddenException);

	const workbook = new ExcelJS.Workbook();
	workbook.addWorksheet("PI");
	const bytes = Buffer.from(await workbook.xlsx.writeBuffer());
	const bindings = {
		sheet: "PI",
		cells: {
			A1: "fundAccount.name",
			A2: "fundAccount.holder",
			A3: "fundAccount.bank",
			A4: "fundAccount.number",
			A5: "fundAccount.address",
			A6: "fundAccount.moreInformation",
		},
		items: { startRow: 10, capacity: 4, columns: { A: "description" } },
	};
	const values = async (input: typeof snapshot) => {
		const rendered = new ExcelJS.Workbook();
		const output = await renderSalesOrderDocumentXlsx(bytes, bindings, input);
		await rendered.xlsx.load(output as unknown as ExcelJS.Buffer);
		const sheet = rendered.getWorksheet("PI");
		return [1, 2, 3, 4, 5, 6].map((row) => sheet?.getCell(`A${row}`).value);
	};
	expect(await values(snapshot)).toEqual([
		account.name,
		accountInput.holder,
		accountInput.bank,
		accountInput.number,
		accountInput.address,
		accountInput.moreInformation,
	]);
	expect((await values(maskDocumentFundAccount(snapshot)))[3]).toBe("••••3456");
	await orders.updateOrder(order.id, { fundAccountId: null }, member);
	await orders.updateOrder(order.id, { fundAccountId: null }, member);
	const cleared = await salesOrderDocumentSnapshot(db, member, order.id);
	expect(cleared.snapshot.fundAccount).toBeUndefined();
	expect(await values(cleared.snapshot)).toEqual(["", "", "", "", "", ""]);
	const replacement = await accounts.save(
		owner,
		fundAccountSaveInput.parse({ ...accountInput, name: "PI replacement" }),
	);
	await orders.updateOrder(
		order.id,
		{
			fundAccountId: replacement.id,
			expectedFundAccountVersion: replacement.version,
		},
		member,
	);
	expect((await orders.order(order.id, member))?.fundAccount).toMatchObject({
		sourceId: replacement.id,
		sourceVersion: replacement.version,
	});
});

test("quotation conversion selects an account and retries preserve the original snapshot", async () => {
	const account = await accounts.save(
		admin,
		fundAccountSaveInput.parse({
			...accountInput,
			name: "Quotation test account",
		}),
	);
	const quote = await orders.createQuotation(
		quotationCreateInput.parse({
			dealId,
			currency: "CNY",
			items: [{ productName: "Quote part", quantity: 1, unitPriceCents: 100 }],
		}),
		member,
	);
	const selection = {
		fundAccountId: account.id,
		expectedFundAccountVersion: account.version,
	};
	const created = await orders.convertQuotationToOrder(
		quote.id,
		member,
		selection,
	);
	await accounts.save(
		admin,
		fundAccountSaveInput.parse({
			...accountInput,
			id: account.id,
			version: account.version,
			name: account.name,
			number: "0000-0012-9876",
			active: false,
		}),
	);
	const repeated = await orders.convertQuotationToOrder(
		quote.id,
		member,
		selection,
	);
	expect(repeated).toMatchObject({ id: created.id, created: false });
	expect((await orders.order(created.id, member))?.fundAccount).toMatchObject({
		name: account.name,
		number: "••••3456",
	});
});
