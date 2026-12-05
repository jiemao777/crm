import { expect, test } from "bun:test";
import { db } from "@crm/db";
import {
	customerDuplicateRejection,
	defaultCustomerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { customerPoolProfileUpdateInput } from "../src/companies/customer-pool.contracts";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

test("public-pool editing enforces live permissions, visibility, optimistic versions and transactional history", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Pool editing",
			slug: "pool-edit",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	const grants = [
		{ resource: "customer_pool", action: "read", scope: "all" },
		{ resource: "customer_pool", action: "update", scope: "all" },
	];
	await db.accessRole.create({
		data: { id: "editor-role", name: "Editor", grants },
	});
	await db.user.create({
		data: { id: "editor", name: "Editor", email: "editor@example.test" },
	});
	await db.member.create({
		data: {
			id: "editor-member",
			userId: "editor",
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessMember.create({
		data: { userId: "editor", roleIds: ["editor-role"] },
	});
	await db.customerPoolSettings.create({
		data: {
			id: WORKSPACE_ID,
			showContactsInPool: true,
			cooldownEnabled: false,
			showHistoricalDealsAfterClaim: false,
			releaseReasonRequired: false,
			hideDisabledWhitelistMembers: true,
			timezone: "UTC",
		},
	});
	const customer = await db.company.create({
		data: {
			name: "Public buyer",
			poolState: "PUBLIC",
			poolEnteredAt: new Date(),
			customerNumber: "POOL-001",
			timezone: "Asia/Shanghai",
		},
	});
	const router = new CustomerPoolRouter(accessDatabase(db));
	const access = new AccessService(db);
	const ctx = { user: { id: "editor" } } as AuthedTrpcContext;
	const input = {
		companyId: customer.id,
		version: customer.poolVersion,
		expectedUpdatedAt: customer.updatedAt.toISOString(),
		data: { city: "Shanghai", timezone: "Asia/Shanghai" },
	};
	const save = async (raw = input) => {
		const context = await access.requestContext(
			"editor",
			"customerPool.updateProfile",
			true,
		);
		if (!context) throw Error("Access context required");
		return withAccess(context, () => router.updateProfile(ctx, raw));
	};
	await save();
	const saved = await db.company.findUniqueOrThrow({
		where: { id: customer.id },
	});
	expect(saved.city).toBe("Shanghai");
	expect(saved.customerNumber).toBe("POOL-001");
	expect(saved.poolState).toBe("PUBLIC");
	expect(saved.ownerId).toBeNull();
	expect(saved.poolVersion).toBe(customer.poolVersion);
	expect(
		await db.customerHistoryEvent.count({ where: { companyId: customer.id } }),
	).toBe(1);
	expect(await db.accessAudit.count({ where: { targetId: customer.id } })).toBe(
		1,
	);
	await expect(save()).rejects.toThrow("资料已变化");
	const next = {
		...input,
		expectedUpdatedAt: saved.updatedAt.toISOString(),
		data: { city: "Beijing", timezone: "Asia/Shanghai" },
	};
	await expect(save({ ...next, version: input.version + 1 })).rejects.toThrow(
		"资料已变化",
	);
	await db.customerPoolSettings.update({
		where: { id: WORKSPACE_ID },
		data: { showContactsInPool: false },
	});
	await expect(save(next)).rejects.toThrow("不显示公海联系人");
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: customer.id } })).city,
	).toBe("Shanghai");
	await db.customerPoolSettings.update({
		where: { id: WORKSPACE_ID },
		data: { showContactsInPool: true },
	});
	await db.accessRole.update({
		where: { id: "editor-role" },
		data: { grants: grants.slice(0, 1) },
	});
	await expect(save(next)).rejects.toThrow("权限");
	await expect(router.updateProfile(ctx, next)).rejects.toThrow("编辑公海客户");
	await db.accessRole.update({
		where: { id: "editor-role" },
		data: { grants },
	});
	await db.accessRole.update({
		where: { id: "editor-role" },
		data: {
			grants: [
				...grants,
				{ resource: "contact", action: "read", scope: "all" },
			],
		},
	});
	await db.contact.createMany({
		data: Array.from({ length: 25 }, (_, n) => ({
			id: `pool-contact-${n}`,
			companyId: customer.id,
			firstName: `Buyer ${String(n).padStart(2, "0")}`,
			email: n === 0 || n === 24 ? `buyer${n}@example.test` : null,
		})),
	});
	await db.company.update({
		where: { id: customer.id },
		data: { primaryContactId: "pool-contact-24" },
	});
	const recipient = async () => {
		const context = await access.requestContext(
			"editor",
			"customerPool.composeRecipient",
			false,
		);
		if (!context) throw Error("Access context required");
		return withAccess(context, () =>
			router.composeRecipient(ctx, { companyId: customer.id }),
		);
	};
	expect((await recipient())?.email).toBe("buyer24@example.test");
	await db.contact.update({
		where: { id: "pool-contact-24" },
		data: { email: null },
	});
	expect((await recipient())?.email).toBe("buyer0@example.test");
	await db.customerPoolSettings.update({
		where: { id: WORKSPACE_ID },
		data: { showContactsInPool: false },
	});
	expect(await recipient()).toBeNull();
	await db.customerPoolSettings.update({
		where: { id: WORKSPACE_ID },
		data: { showContactsInPool: true },
	});
	await db.accessRole.update({
		where: { id: "editor-role" },
		data: { grants },
	});
	expect(await recipient()).toBeNull();
	await db.accessRole.update({
		where: { id: "editor-role" },
		data: {
			grants: [
				...grants,
				{ resource: "contact", action: "read", scope: "all" },
			],
		},
	});
	await db.contact.update({
		where: { id: "pool-contact-0" },
		data: { email: null },
	});
	expect(await recipient()).toBeNull();
	const duplicate = await db.company.create({
		data: {
			name: "Existing duplicate",
			ownerId: "editor",
			customerType: "CUSTOMER",
		},
	});
	const current = await db.company.findUniqueOrThrow({
		where: { id: customer.id },
	});
	const context = await access.requestContext(
		"editor",
		"customerPool.updateProfile",
		true,
	);
	if (!context) throw Error("Access context required");
	await expect(
		withAccess(context, () =>
			router.updateProfile(ctx, {
				...input,
				expectedUpdatedAt: current.updatedAt.toISOString(),
				data: { name: duplicate.name, city: "Should roll back" },
			}),
		),
	).rejects.toThrow();
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: customer.id } })).city,
	).toBe("Shanghai");
	expect(
		await db.customerHistoryEvent.count({ where: { companyId: customer.id } }),
	).toBe(1);
	expect(await db.accessAudit.count({ where: { targetId: customer.id } })).toBe(
		1,
	);
	const policy = defaultCustomerDuplicatePolicy("LEAD");
	await db.customerDuplicateSettings.create({
		data: {
			scenario: "LEAD",
			rules: { ...policy.rules, name: "WARN" },
			emailMode: "FULL",
			updatedById: "editor",
		},
	});
	const warningInput = {
		...input,
		expectedUpdatedAt: current.updatedAt.toISOString(),
		data: { name: duplicate.name, city: "Confirmed warning" },
	};
	let confirmation: { version: number; fingerprint: string } | undefined;
	try {
		await withAccess(context, () => router.updateProfile(ctx, warningInput));
		throw Error("Duplicate warning must require confirmation");
	} catch (error) {
		if (!(error instanceof ConflictException)) throw error;
		const response = error.getResponse();
		if (typeof response !== "object" || !("duplicate" in response))
			throw Error("Structured duplicate result required");
		const decision = customerDuplicateRejection.parse(response.duplicate);
		expect(decision.status).toBe("CONFIRMATION_REQUIRED");
		confirmation = decision.confirmation ?? undefined;
	}
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: customer.id } })).city,
	).toBe("Shanghai");
	if (!confirmation) throw Error("Confirmation fingerprint required");
	await withAccess(context, () =>
		router.updateProfile(ctx, {
			...warningInput,
			duplicateConfirmation: confirmation,
		}),
	);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: customer.id } })).city,
	).toBe("Confirmed warning");
	expect(
		await db.customerHistoryEvent.count({ where: { companyId: customer.id } }),
	).toBe(2);
	expect(await db.accessAudit.count({ where: { targetId: customer.id } })).toBe(
		2,
	);
	await db.user.update({
		where: { id: "editor" },
		data: { disabledAt: new Date() },
	});
	await expect(save(next)).rejects.toThrow();
	await db.user.update({ where: { id: "editor" }, data: { disabledAt: null } });
	await db.company.update({
		where: { id: customer.id },
		data: { poolState: "PRIVATE" },
	});
	await expect(save(next)).rejects.toThrow("已移出公海");
	for (const field of ["ownerId", "poolGroupId", "poolState", "customerNumber"])
		expect(
			customerPoolProfileUpdateInput.safeParse({
				...next,
				data: { [field]: "forbidden" },
			}).success,
		).toBe(false);
	expect(
		customerPoolProfileUpdateInput.safeParse({
			...next,
			data: { timezone: "Not/AZone" },
		}).success,
	).toBe(false);
	expect(
		customerPoolProfileUpdateInput.safeParse({ ...next, data: {} }).success,
	).toBe(false);
});

test("public profile permissions reject stale authorization and keep canEdit consistent with save", async () => {
	await db.customerPoolSettings.update({
		where: { id: WORKSPACE_ID },
		data: { showContactsInPool: true },
	});
	await db.accessRole.update({
		where: { id: "editor-role" },
		data: {
			grants: [
				{ resource: "customer_pool", action: "read", scope: "all" },
				{ resource: "customer_pool", action: "update", scope: "all" },
			],
		},
	});
	const customer = await db.company.create({
		data: {
			name: "Permission matrix buyer",
			poolState: "PUBLIC",
			poolEnteredAt: new Date(),
			city: "Original",
		},
	});
	const router = new CustomerPoolRouter(accessDatabase(db));
	const access = new AccessService(db);
	const context = await access.requestContext(
		"editor",
		"customerPool.updateProfile",
		true,
	);
	if (!context) throw Error("Initial authorized context required");
	const ctx = { user: { id: "editor" } } as AuthedTrpcContext;
	const detail = () =>
		withAccess(context, () => router.byId(ctx, { companyId: customer.id }));
	const save = () =>
		withAccess(context, () =>
			router.updateProfile(ctx, {
				companyId: customer.id,
				version: customer.poolVersion,
				expectedUpdatedAt: customer.updatedAt.toISOString(),
				data: { city: "Rejected" },
			}),
		);
	expect((await detail()).canEdit).toBe(true);
	const scenarios = [
		{
			name: "read only",
			read: "all",
			update: false,
			contacts: true,
			readable: true,
		},
		{
			name: "hidden contacts",
			read: "all",
			update: true,
			contacts: false,
			readable: true,
		},
		{
			name: "own scope",
			read: "own",
			update: true,
			contacts: true,
			readable: false,
		},
		{
			name: "update without read",
			read: null,
			update: true,
			contacts: true,
			readable: false,
		},
	] as const;
	for (const scenario of scenarios) {
		const grants = [
			...(scenario.read
				? [{ resource: "customer_pool", action: "read", scope: scenario.read }]
				: []),
			...(scenario.update
				? [{ resource: "customer_pool", action: "update", scope: "all" }]
				: []),
		];
		await db.accessRole.update({
			where: { id: "editor-role" },
			data: { grants },
		});
		await db.customerPoolSettings.update({
			where: { id: WORKSPACE_ID },
			data: { showContactsInPool: scenario.contacts },
		});
		if (scenario.readable) expect((await detail()).canEdit).toBe(false);
		else await expect(detail()).rejects.toThrow("权限");
		await expect(save()).rejects.toThrow();
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: customer.id } })).city,
		).toBe("Original");
		expect(
			await db.customerHistoryEvent.count({
				where: { companyId: customer.id },
			}),
		).toBe(0);
		expect(
			await db.accessAudit.count({ where: { targetId: customer.id } }),
		).toBe(0);
	}
});
