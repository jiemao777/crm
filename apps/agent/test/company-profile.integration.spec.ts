import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { APP_AUTH } from "../agent/lib/app-auth";
import {
	companyProfilePrompt,
	readCompanyProfile,
	updateCompanyProfile,
} from "../agent/lib/company-profile";
import tool from "../agent/tools/update_company";
import { requireIsolatedTaskDatabase } from "./support/isolated-task-database";

const suffix = randomUUID();
const sales = `profile-sales-${suffix}`;
const limited = `profile-limited-${suffix}`;
const outsider = `profile-outsider-${suffix}`;
const users = [sales, limited, outsider];
const companyId = `profile-company-${suffix}`;
const address = "11 Herkimer Place, Brooklyn, NY 11216";
const evidence = ["2026-12-09 邮件：Sample ship to 11 Herkimer Place"];

const session = (userId: string) => ({
	auth: { current: { principalType: "user", principalId: userId } },
});
const update = (
	userId: string,
	changes: Parameters<typeof updateCompanyProfile>[1]["changes"],
) => updateCompanyProfile(session(userId), { companyId, changes, evidence });

beforeAll(async () => {
	requireIsolatedTaskDatabase();
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Test workspace",
			slug: WORKSPACE_ID,
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id,
				organizationId: WORKSPACE_ID,
				userId: id,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessRole.create({
			data: {
				id,
				name: id,
				grants: ["read", "update"].map((action) => ({
					resource: "company",
					action,
					scope: id === limited ? "all" : "own",
				})),
			},
		});
		await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
	}
	await db.accessRoleFieldPolicy.create({
		data: {
			roleId: limited,
			rules: {
				company: { address: ["read"], phone: [], city: ["read", "update"] },
				customer_pool: {},
			},
		},
	});
	await db.company.create({
		data: { id: companyId, name: companyId, ownerId: sales, country: "美国" },
	});
});

beforeEach(async () => {
	await db.company.update({
		where: { id: companyId },
		data: { address: null, city: null, stateCode: null, phone: null },
	});
	await db.customerHistoryEvent.deleteMany({ where: { companyId } });
	await db.accessAudit.deleteMany({ where: { targetId: companyId } });
});

afterAll(async () => {
	await db.accessAudit.deleteMany({ where: { targetId: companyId } });
	await db.company.deleteMany({ where: { id: companyId } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
});

test("fills empty fields and records history and evidence", async () => {
	const result = await update(sales, [
		{ field: "address", value: ` ${address} ` },
		{ field: "stateCode", value: "NY" },
	]);
	expect(result).toEqual({
		written: true,
		updated: { address, stateCode: "NY" },
	});
	expect(await readCompanyProfile(companyId, sales)).toEqual({
		address,
		city: null,
		stateCode: "NY",
		phone: null,
	});
	const [history] = await db.customerHistoryEvent.findMany({
		where: { companyId },
	});
	expect(history).toMatchObject({
		kind: "COMPANY_EDIT",
		actorId: sales,
		changes: [{ field: "address", before: null, after: address }],
	});
	const audit = await db.accessAudit.findFirstOrThrow({
		where: { targetId: companyId },
	});
	expect(audit).toMatchObject({
		action: "company.assistant_update",
		after: { address, stateCode: "NY", evidence },
	});
});

test("replaces a value only when the rep approved the one on the record", async () => {
	await db.company.update({
		where: { id: companyId },
		data: { phone: "347-000-0000" },
	});
	const blind = await update(sales, [
		{ field: "phone", value: "347-748-1839" },
		{ field: "address", value: address },
	]);
	expect(blind).toMatchObject({
		written: false,
		current: { phone: "347-000-0000" },
	});
	expect(
		await db.company.findUniqueOrThrow({
			where: { id: companyId },
			select: { phone: true, address: true },
		}),
	).toEqual({ phone: "347-000-0000", address: null });

	expect(
		await update(sales, [
			{
				field: "phone",
				value: "347-748-1839",
				currentValue: "347-000-0000",
			},
		]),
	).toMatchObject({ written: true });
});

test("respects record and field permissions", async () => {
	await expect(
		update(outsider, [{ field: "city", value: "Brooklyn" }]),
	).rejects.toThrow("操作权限");
	expect(
		await update(limited, [{ field: "address", value: address }]),
	).toMatchObject({ written: false });
	expect(
		await update(limited, [{ field: "city", value: "Brooklyn" }]),
	).toMatchObject({ written: true });
	expect(await readCompanyProfile(companyId, limited)).toEqual({
		address: null,
		city: "Brooklyn",
		stateCode: null,
	});
	await db.customerBuiltinFieldPolicy.create({
		data: { fieldKey: "address", visible: false },
	});
	try {
		expect(
			await update(sales, [{ field: "address", value: address }]),
		).toMatchObject({ written: false });
	} finally {
		await db.customerBuiltinFieldPolicy.delete({
			where: { fieldKey: "address" },
		});
	}
});

test("asks the rep with the exact values and never runs unattended", async () => {
	const input = {
		companyId,
		changes: [
			{ field: "address" as const, value: address },
			{ field: "phone" as const, value: "2", currentValue: "1" },
		],
		evidence,
	};
	const prompt = companyProfilePrompt(input);
	expect(prompt).toContain(`详细地址填写「${address}」`);
	expect(prompt).toContain("电话「1」改为「2」");
	expect(prompt).toContain(evidence[0] ?? "");

	const approval = tool.approval;
	if (!approval || typeof approval === "function" || !approval.request)
		throw new Error("Approval configuration required");
	const request = (current: object) =>
		approval.request?.({
			session: { auth: { current } },
			toolInput: input,
			toolName: "update_company",
			callId: "call",
		} as never);
	expect(await request({ ...APP_AUTH, attributes: {} })).toMatchObject({
		type: "denied",
	});
	expect(
		await request({
			authenticator: "session",
			principalType: "user",
			principalId: sales,
			attributes: {},
		}),
	).toBe("user-approval");
});
