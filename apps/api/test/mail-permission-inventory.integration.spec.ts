import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { GMAIL_SCOPE } from "@crm/auth";
import { db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { mailInventoryInput } from "../src/access-hierarchy/mail-inventory.contracts";
import { MailInventoryService } from "../src/access-hierarchy/mail-inventory.service";
import { assertMailboxAccount } from "../src/mail-accounts/mail-account-access";

import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const run = `mail-inventory-${randomUUID()}`;
const owner = `${run}-0-owner`;
const admin = `${run}-1-admin`;
const reader = `${run}-2-reader`;
const disabled = `${run}-3-disabled`;
const colleague = `${run}-4-colleague`;
const outsider = `${run}-5-outsider`;
const users = [owner, admin, reader, disabled, colleague, outsider];
const roleId = `${run}-reader-role`;
const accountIds = [0, 1, 2, 3, 4].map((value) => `${run}-account-${value}`);
const googleIds = [0, 1].map((value) => `${run}-google-${value}`);
const service = new MailInventoryService(db);
let workspaceCreated = false;
let beforePolicy: { enabled: boolean; version: number } | null = null;

function inventory(input: Parameters<typeof mailInventoryInput.parse>[0] = {}) {
	return service.inventory(mailInventoryInput.parse(input), owner);
}
async function state() {
	return JSON.stringify({
		policy: await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		roles: await db.accessRole.findMany({ where: { id: roleId } }),
		members: await db.accessMember.findMany({
			where: { userId: { in: users } },
			orderBy: { userId: "asc" },
		}),
		accounts: await db.mailboxAccount.findMany({
			where: { id: { in: accountIds } },
			select: { id: true, version: true, enabled: true },
			orderBy: { id: "asc" },
		}),
		legacyGrants: await db.accessMailboxGrant.findMany({
			where: { recipientId: { in: users } },
			orderBy: { id: "asc" },
		}),
		accountGrants: await db.mailboxAccountGrant.findMany({
			where: { recipientId: { in: users } },
			orderBy: { id: "asc" },
		}),
		shares: await db.mailboxShare.findMany({
			where: { recipientId: { in: users } },
			orderBy: [{ ownerId: "asc" }, { recipientId: "asc" }],
		}),
		audits: await db.accessAudit.count({ where: { actorId: { in: users } } }),
		tasks: await db.agentTask.count({ where: { userId: { in: users } } }),
	});
}

beforeAll(async () => {
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		workspaceCreated = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Mail inventory fixture",
				slug: "mail-inventory-fixture",
				createdAt: new Date(),
			},
		});
	}
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "mail", action: "download", scope: "own" },
			],
		},
	});
	for (const id of users) {
		await db.user.create({
			data: {
				id,
				name: id,
				email: `${id}@example.test`,
				...(id === disabled ? { disabledAt: new Date() } : {}),
			},
		});
		if (id !== outsider) {
			await db.member.create({
				data: {
					id: `membership-${id}`,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: id === owner ? "owner" : id === admin ? "admin" : "member",
					createdAt: new Date(),
				},
			});
			await db.accessMember.create({ data: { userId: id, roleIds: [roleId] } });
		}
	}
	for (const [index, id] of accountIds.entries()) {
		await db.mailboxAccount.create({
			data: {
				id,
				userId: index < 2 ? reader : colleague,
				provider: index === 4 ? "GMAIL" : "ZOHO",
				email: `inventory-${index}@example.test`,
				legacyDefault: index === 2,
				smtpHost: index === 4 ? null : "smtp.example.test",
				encryptedPassword: "credential-sentinel-never-return",
			},
		});
	}
	await db.zohoMailbox.create({
		data: {
			userId: reader,
			email: "unmapped-zoho@example.test",
			encryptedPassword: "zoho-credential-sentinel-never-return",
		},
	});
	for (const id of googleIds) {
		await db.account.create({
			data: {
				id,
				accountId: id,
				providerId: "google",
				userId: reader,
				scope: GMAIL_SCOPE,
				accessToken: "access-token-sentinel-never-return",
				refreshToken: "refresh-token-sentinel-never-return",
				createdAt: new Date(),
				updatedAt: new Date(),
			},
		});
	}
	for (const id of [colleague, admin]) {
		await db.accessMailboxGrant.create({
			data: {
				id: `${run}-legacy-${id}`,
				ownerId: id,
				recipientId: reader,
				canRead: true,
				canSend: true,
				canDownload: true,
			},
		});
		await db.mailboxShare.create({
			data: { ownerId: id, recipientId: reader },
		});
	}
	for (const [index, accountId] of accountIds.slice(2).entries()) {
		await db.mailboxAccountGrant.create({
			data: {
				id: `${run}-grant-${index}`,
				mailboxAccountId: accountId,
				recipientId: reader,
				canRead: index !== 0,
				canSend: index !== 0,
				canDownload: index !== 0,
			},
		});
	}
});

afterAll(async () => {
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.agentTask.deleteMany({ where: { userId: { in: users } } });
	await db.accessMailboxGrant.deleteMany({
		where: { recipientId: { in: users } },
	});
	await db.mailboxAccount.deleteMany({ where: { id: { in: accountIds } } });
	await db.zohoMailbox.deleteMany({ where: { userId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	if (beforePolicy)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: beforePolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (
		workspaceCreated &&
		(await db.member.count({ where: { organizationId: WORKSPACE_ID } })) === 0
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	expect(await db.user.count({ where: { id: { in: users } } })).toBe(0);
	expect(
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	).toBe(0);
});

describe("read-only mail permission migration inventory", () => {
	it("requires current workspace administrator membership for list and detail", async () => {
		await expect(
			service.inventory(mailInventoryInput.parse({}), reader),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			service.inventory(
				mailInventoryInput.parse({ memberId: reader }),
				outsider,
			),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(inventory({ memberId: outsider })).rejects.toBeInstanceOf(
			NotFoundException,
		);
		await expect(
			inventory({ memberId: "missing-member" }),
		).rejects.toBeInstanceOf(NotFoundException);
	});
	it("rejects a disabled or downgraded administrator despite an earlier guarded request context", async () => {
		const access = new AccessService(db);
		const old = await access.requestContext(
			admin,
			"accessHierarchy.mailInventory",
			false,
		);
		if (!old) throw new Error("Expected enabled access context");
		const guarded = new MailInventoryService(accessDatabase(db));
		await db.user.update({
			where: { id: admin },
			data: { disabledAt: new Date() },
		});
		try {
			await expect(
				withAccess(old, () =>
					guarded.inventory(
						mailInventoryInput.parse({ memberId: reader }),
						admin,
					),
				),
			).rejects.toBeInstanceOf(ForbiddenException);
		} finally {
			await db.user.update({
				where: { id: admin },
				data: { disabledAt: null },
			});
		}
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId: admin },
			},
			data: { role: "member" },
		});
		try {
			await expect(
				withAccess(old, () =>
					guarded.inventory(mailInventoryInput.parse({}), admin),
				),
			).rejects.toBeInstanceOf(ForbiddenException);
		} finally {
			await db.member.update({
				where: {
					organizationId_userId: {
						organizationId: WORKSPACE_ID,
						userId: admin,
					},
				},
				data: { role: "admin" },
			});
		}
	});
	it("shows configured roles and independent effective global actions without reading private mail", async () => {
		const result = await inventory({
			cursor: run,
			limit: 50,
			memberId: reader,
		});
		const own = result.members.items.find((row) => row.userId === reader);
		expect(own).toMatchObject({
			systemRole: "member",
			disabled: false,
			ownedMailboxCount: 3,
			mailboxAccountRecordCount: 2,
			legacyZohoMailboxCount: 1,
			legacyGoogleIdentityCount: 2,
			receivedLegacyGrantCount: 2,
			receivedAccountGrantCount: 3,
		});
		expect(own?.configuredRoles.map((role) => role.id)).toEqual([roleId]);
		expect(own?.configuredMailGrants).toHaveLength(2);
		expect(
			own?.currentMailActions.find((row) => row.action === "read"),
		).toMatchObject({ allowed: true, source: "BUSINESS_ROLE" });
		expect(
			own?.currentMailActions.find((row) => row.action === "send")?.allowed,
		).toBe(false);
		const inactive = result.members.items.find(
			(row) => row.userId === disabled,
		);
		expect(
			inactive?.currentMailActions.every(
				(row) => !row.allowed && row.source === "INACTIVE",
			),
		).toBe(true);
		const administrator = result.members.items.find(
			(row) => row.userId === admin,
		);
		expect(
			administrator?.currentMailActions.every(
				(row) => row.allowed && row.source === "SYSTEM_ROLE",
			),
		).toBe(true);
		expect(result.actionScope).toBe("GLOBAL_ELIGIBILITY");
		expect(
			result.detail?.legacyMailboxes.items
				.filter((row) => row.recordType === "UNMAPPED_GOOGLE_IDENTITY")
				.every(
					(row) =>
						row.accountUsability === "IDENTITY_ONLY" &&
						!row.currentCapabilities.canRead &&
						!row.currentCapabilities.canSend &&
						!row.currentCapabilities.canDownload,
				),
		).toBe(true);
	});
	it("preserves disabled account grants over old sharing in compatibility mode", async () => {
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: false },
		});
		try {
			const result = await inventory({ memberId: reader });
			expect(
				result.detail?.member.currentMailActions.every(
					(row) => row.allowed && row.source === "COMPATIBILITY",
				),
			).toBe(true);
			const revoked = result.detail?.accountGrants.items.find(
				(row) => row.account.id === accountIds[2],
			);
			expect(revoked).toMatchObject({
				canRead: false,
				canSend: false,
				canDownload: false,
				precedence: "ACCOUNT_OVERRIDES_LEGACY",
				currentCapabilities: {
					canRead: false,
					canSend: false,
					canDownload: false,
				},
			});
			await expect(
				assertMailboxAccount(db, reader, accountIds[2] as string, "read"),
			).rejects.toBeInstanceOf(ForbiddenException);
			expect(
				result.detail?.legacyGrants.items.every(
					(row) => !row.currentModeActive,
				),
			).toBe(true);
			expect(
				result.detail?.legacyShares.items.every(
					(row) =>
						!row.canSend &&
						row.precedence === "LEGACY_DEFAULT_WITHOUT_ACCOUNT_GRANT",
				),
			).toBe(true);
			const gmail = result.detail?.accountGrants.items.find(
				(row) => row.account.id === accountIds[4],
			);
			expect(gmail?.currentCapabilities).toEqual({
				canRead: true,
				canSend: false,
				canDownload: true,
			});
		} finally {
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: true },
			});
		}
	});
	it("paginates members and every detail collection with independent stable cursors", async () => {
		const first = await inventory({
			cursor: run,
			limit: 2,
			memberId: reader,
			detailLimit: 1,
		});
		expect(first.members.items.map((row) => row.userId)).toEqual([
			owner,
			admin,
		]);
		expect(first.members.nextCursor).toBe(admin);
		const second = await inventory({
			cursor: first.members.nextCursor ?? undefined,
			limit: 2,
			memberId: reader,
			detailLimit: 1,
			accountCursor: first.detail?.accounts.nextCursor ?? undefined,
			legacyGrantCursor: first.detail?.legacyGrants.nextCursor ?? undefined,
			accountGrantCursor: first.detail?.accountGrants.nextCursor ?? undefined,
			legacyShareCursor: first.detail?.legacyShares.nextCursor ?? undefined,
			googleCursor: first.detail?.legacyMailboxes.nextCursor ?? undefined,
		});
		expect(second.members.items.map((row) => row.userId)).toEqual([
			reader,
			disabled,
		]);
		for (const key of [
			"accounts",
			"legacyGrants",
			"accountGrants",
			"legacyShares",
		] as const) {
			expect(first.detail?.[key].items).toHaveLength(1);
			expect(first.detail?.[key].nextCursor).not.toBeNull();
			expect(second.detail?.[key].items).toHaveLength(1);
			expect(first.detail?.[key].items[0]?.id).not.toBe(
				second.detail?.[key].items[0]?.id,
			);
		}
		expect(first.detail?.legacyMailboxes.items).toHaveLength(2);
		expect(second.detail?.legacyMailboxes.items).toHaveLength(1);
		expect(second.detail?.legacyMailboxes.items[0]?.recordType).toBe(
			"UNMAPPED_GOOGLE_IDENTITY",
		);
		expect(second.detail?.legacyMailboxes.nextCursor).toBeNull();
	});
	it("validates paging input and rejects malformed composite cursors", async () => {
		expect(mailInventoryInput.safeParse({ limit: 51 }).success).toBe(false);
		expect(mailInventoryInput.safeParse({ detailLimit: 0 }).success).toBe(
			false,
		);
		expect(
			mailInventoryInput.safeParse({ roleMapping: { old: "new" } }).success,
		).toBe(false);
		await expect(
			inventory({ memberId: reader, legacyShareCursor: "invalid" }),
		).rejects.toBeInstanceOf(BadRequestException);
	});
	it("keeps one snapshot when configuration changes during the report", async () => {
		const originalPolicy = await db.accessPolicy.findUniqueOrThrow({
			where: { id: WORKSPACE_ID },
			select: { enabled: true, version: true },
		});
		const originalRole = await db.accessRole.findUniqueOrThrow({
			where: { id: roleId },
			select: { grants: true, version: true },
		});
		let changed = false;
		const instrumented = new Proxy(db, {
			get(target, key, receiver) {
				if (key === "$transaction")
					return (
						operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
						options?: {
							isolationLevel?: Prisma.TransactionIsolationLevel;
							timeout?: number;
						},
					) =>
						target.$transaction(async (tx) => {
							const snapshotClient = new Proxy(tx, {
								get(client, property, context) {
									if (property === "accessPolicy")
										return new Proxy(client.accessPolicy, {
											get(delegate, method, delegateContext) {
												if (method === "findUnique")
													return async (
														args: Prisma.AccessPolicyFindUniqueArgs,
													) => {
														const result = await delegate.findUnique(args);
														if (!changed) {
															changed = true;
															await db.$transaction([
																db.accessRole.update({
																	where: { id: roleId },
																	data: {
																		grants: [],
																		version: { increment: 1 },
																	},
																}),
																db.accessPolicy.update({
																	where: { id: WORKSPACE_ID },
																	data: { version: { increment: 1 } },
																}),
															]);
														}
														return result;
													};
												return Reflect.get(delegate, method, delegateContext);
											},
										});
									return Reflect.get(client, property, context);
								},
							});
							return operation(snapshotClient);
						}, options);
				const value = Reflect.get(target, key, receiver);
				return typeof value === "function" ? value.bind(target) : value;
			},
		});
		try {
			const result = await new MailInventoryService(instrumented).inventory(
				mailInventoryInput.parse({ memberId: reader }),
				owner,
			);
			expect(changed).toBe(true);
			expect(result.policy.version).toBe(originalPolicy.version);
			expect(result.detail?.member.configuredMailGrants).toHaveLength(2);
			expect(
				result.detail?.member.currentMailActions.find(
					(row) => row.action === "read",
				)?.allowed,
			).toBe(true);
			expect(
				(
					await db.accessRole.findUniqueOrThrow({
						where: { id: roleId },
						select: { grants: true },
					})
				).grants,
			).toEqual([]);
		} finally {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: originalRole.grants as Prisma.InputJsonValue,
					version: originalRole.version,
				},
			});
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: originalPolicy,
			});
		}
	});
	it("does not expose credentials, mutate permissions or create audits and Agent work", async () => {
		const before = await state();
		const result = await inventory({
			cursor: run,
			limit: 50,
			memberId: reader,
		});
		expect(result).toMatchObject({
			mappingsApplied: false,
			assignmentsChanged: 0,
			mailboxGrantsChanged: 0,
		});
		const rendered = JSON.stringify(result);
		for (const value of [
			"encryptedPassword",
			"accessToken",
			"refreshToken",
			"password",
			"credential-sentinel",
			"token-sentinel",
			"smtpHost",
			"imapHost",
			"verificationHash",
			"body",
			"snippet",
		])
			expect(rendered.includes(value)).toBe(false);
		expect(await state()).toBe(before);
	});
});
