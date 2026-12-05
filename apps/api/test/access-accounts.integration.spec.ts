import { beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { HttpException } from "@nestjs/common";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
process.env.ALLOWED_SIGN_IN = "allow-list-only.test";

const { auth, WORKSPACE_ID } = await import("@crm/auth");
const { db } = await import("@crm/db");
const { hashPassword } = await import("better-auth/crypto");
const { AccessAccountsService } = await import(
	"../src/access/access-accounts.service"
);
const { AccessService } = await import("../src/access/access.service");
const { CustomerOwnerTransferService } = await import(
	"../src/companies/customer-owner-transfer.service"
);

const suffix = randomUUID().slice(0, 8);
const seedPassword = `Seed-${randomUUID()}`;
const people = {
	owner: { id: `acct-owner-${suffix}`, role: "owner" },
	admin: { id: `acct-admin-${suffix}`, role: "admin" },
	member: { id: `acct-member-${suffix}`, role: "member" },
} as const;
const accounts = new AccessAccountsService(db);
const access = new AccessService(db);
const transfer = new CustomerOwnerTransferService(db);
const created: { id?: string } = {};
const staffEmail = `Zhang.San.${suffix}@Staff-Company.test`;
const staffPassword = `Staff-${randomUUID().slice(0, 12)}`;

async function signIn(email: string, password: string) {
	try {
		const response = await auth.api.signInEmail({
			body: { email, password },
			asResponse: true,
		});
		return response.status;
	} catch (error) {
		return (error as { statusCode?: number }).statusCode ?? 500;
	}
}

async function failure(run: () => Promise<unknown>) {
	try {
		await run();
	} catch (error) {
		expect(error).toBeInstanceOf(HttpException);
		const http = error as HttpException;
		return { status: http.getStatus(), message: http.message };
	}
	throw new Error("Expected the call to fail");
}

beforeAll(async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Accounts fixture",
			slug: "accounts-fixture",
			createdAt: new Date(),
		},
	});
	const hash = await hashPassword(seedPassword);
	for (const { id, role } of Object.values(people)) {
		await db.user.create({
			data: { id, name: id, email: `${id}@seed.test`, emailVerified: true },
		});
		await db.account.create({
			data: {
				id: `${id}-credential`,
				accountId: id,
				userId: id,
				providerId: "credential",
				password: hash,
				updatedAt: new Date(),
			},
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				organizationId: WORKSPACE_ID,
				userId: id,
				role,
				createdAt: new Date(),
			},
		});
	}
	await db.accessInvitation.create({
		data: {
			email: staffEmail.toLowerCase(),
			roleIds: [],
			teamIds: [],
			expiresAt: new Date(Date.now() + 86400000),
		},
	});
});

describe("admin-managed accounts", () => {
	it("lets an admin create a password account outside the sign-in allow-list", async () => {
		const result = await accounts.create(people.admin.id, {
			email: staffEmail,
			name: "  张三 ",
			password: staffPassword,
			roleIds: [],
			teamIds: [],
		});
		created.id = result.userId;
		expect(result).toEqual({
			userId: expect.any(String),
			email: staffEmail.toLowerCase(),
			name: "张三",
		});
		const member = await db.member.findFirst({
			where: { userId: result.userId, organizationId: WORKSPACE_ID },
			select: { role: true },
		});
		expect(member).toEqual({ role: "member" });
		expect(
			await db.accessMember.findUnique({ where: { userId: result.userId } }),
		).toMatchObject({ roleIds: [], teamIds: [] });
		expect(
			(
				await db.accessInvitation.findUnique({
					where: { email: staffEmail.toLowerCase() },
				})
			)?.acceptedAt,
		).toBeInstanceOf(Date);
		const audit = await db.accessAudit.findFirst({
			where: { action: "user.create", targetId: result.userId },
		});
		expect(audit?.actorId).toBe(people.admin.id);
		expect(JSON.stringify(audit)).not.toContain(staffPassword);
		const stored = await db.account.findFirst({
			where: { userId: result.userId, providerId: "credential" },
			select: { password: true },
		});
		expect(stored?.password).not.toContain(staffPassword);
	});

	it("lets the new account sign in with its password, in any letter case", async () => {
		expect(await signIn(staffEmail.toLowerCase(), staffPassword)).toBe(200);
		expect(await signIn(staffEmail, staffPassword)).toBe(200);
		expect(await signIn(staffEmail.toLowerCase(), "wrong-password-1")).toBe(
			401,
		);
		expect(
			await db.session.count({ where: { userId: created.id } }),
		).toBeGreaterThan(0);
	});

	it("refuses a duplicate email, unknown roles and members without admin rights", async () => {
		const before = await db.user.count();
		expect(
			(
				await failure(() =>
					accounts.create(people.owner.id, {
						email: staffEmail.toUpperCase(),
						name: "重复",
						password: "Another-pass-1",
						roleIds: [],
						teamIds: [],
					}),
				)
			).status,
		).toBe(409);
		expect(
			(
				await failure(() =>
					accounts.create(people.owner.id, {
						email: `role-${suffix}@staff-company.test`,
						name: "角色",
						password: "Another-pass-1",
						roleIds: ["no-such-role"],
						teamIds: [],
					}),
				)
			).status,
		).toBe(400);
		expect(
			(
				await failure(() =>
					accounts.create(people.member.id, {
						email: `member-${suffix}@staff-company.test`,
						name: "成员",
						password: "Another-pass-1",
						roleIds: [],
						teamIds: [],
					}),
				)
			).status,
		).toBe(403);
		expect(await db.user.count()).toBe(before);
	});

	it("resets a member's password, signs them out and keeps the hierarchy", async () => {
		const id = created.id as string;
		const next = `Reset-${randomUUID().slice(0, 12)}`;
		await accounts.resetPassword(people.admin.id, {
			userId: id,
			password: next,
		});
		expect(await db.session.count({ where: { userId: id } })).toBe(0);
		expect(await signIn(staffEmail, staffPassword)).toBe(401);
		expect(await signIn(staffEmail, next)).toBe(200);
		const audit = await db.accessAudit.findFirst({
			where: { action: "user.password", targetId: id },
		});
		expect(JSON.stringify(audit)).not.toContain(next);

		expect(
			(
				await failure(() =>
					accounts.resetPassword(people.admin.id, {
						userId: people.owner.id,
						password: "Owner-reset-1",
					}),
				)
			).status,
		).toBe(403);
		expect(
			(
				await failure(() =>
					accounts.resetPassword(people.admin.id, {
						userId: people.admin.id,
						password: "Self-reset-12",
					}),
				)
			).status,
		).toBe(403);
		expect(
			(
				await failure(() =>
					accounts.resetPassword(people.member.id, {
						userId: id,
						password: "Member-reset-1",
					}),
				)
			).status,
		).toBe(403);
		expect(await signIn(`${people.owner.id}@seed.test`, seedPassword)).toBe(
			200,
		);
		await accounts.resetPassword(people.owner.id, {
			userId: people.admin.id,
			password: "Admin-reset-12",
		});
		expect(await signIn(`${people.admin.id}@seed.test`, "Admin-reset-12")).toBe(
			200,
		);
	});

	it("counts the private customers a person owns and transfers all of them with the existing transfer", async () => {
		const id = created.id as string;
		const ids = Array.from(
			{ length: 3 },
			(_, index) => `acct-co-${suffix}-${index}`,
		);
		await db.company.createMany({
			data: [
				...ids.map((companyId) => ({
					id: companyId,
					name: companyId,
					ownerId: id,
				})),
				{ id: `acct-bin-${suffix}`, name: "bin", ownerId: id },
				{ id: `acct-other-${suffix}`, name: "other", ownerId: people.admin.id },
			],
		});
		await db.customerRecycleEntry.create({
			data: { companyId: `acct-bin-${suffix}`, deletedById: people.owner.id },
		});
		const owned = await accounts.ownedCustomers(people.admin.id, id);
		expect(owned).toEqual({ total: 3, companyIds: [...ids].sort() });
		expect(
			(await failure(() => accounts.ownedCustomers(people.member.id, id)))
				.status,
		).toBe(403);

		await access.disable(people.admin.id, id, true);
		expect(await signIn(staffEmail, "anything-at-all")).not.toBe(200);
		const prepared = await transfer.prepare(people.admin.id, {
			mode: "TRANSFER",
			companyIds: owned.companyIds,
		});
		const result = await transfer.apply(people.admin.id, {
			requestId: randomUUID(),
			mode: "TRANSFER",
			targetUserId: people.member.id,
			companies: prepared,
			sharing: { orders: false, mail: false, calendar: false },
		});
		expect(result.updated).toBe(3);
		expect(await accounts.ownedCustomers(people.admin.id, id)).toEqual({
			total: 0,
			companyIds: [],
		});
		expect(
			await db.company.count({
				where: { id: { in: ids }, ownerId: people.member.id },
			}),
		).toBe(3);
	});

	it("requires a role once fine-grained access has been initialized", async () => {
		await access.initialize(people.owner.id);
		const result = await failure(() =>
			accounts.create(people.owner.id, {
				email: `norole-${suffix}@staff-company.test`,
				name: "无角色",
				password: "Another-pass-1",
				roleIds: [],
				teamIds: [],
			}),
		);
		expect(result.status).toBe(400);
		const withRole = await accounts.create(people.owner.id, {
			email: `sales-${suffix}@staff-company.test`,
			name: "销售",
			password: "Sales-pass-12",
			roleIds: ["access-sales"],
			teamIds: [],
		});
		expect(
			await db.accessMember.findUnique({ where: { userId: withRole.userId } }),
		).toMatchObject({ roleIds: ["access-sales"] });
	});

	it("allows admins to delete local sign-in access while retaining history and freeing the email", async () => {
		const email = `remove-${suffix}@staff-company.test`;
		const input = {
			email,
			name: "Remove fixture",
			password: "Remove-pass-12",
			roleIds: ["access-sales"],
			teamIds: [],
		};
		const person = await accounts.create(people.admin.id, input);
		expect(await signIn(email, input.password)).toBe(200);
		const history = await db.contact.create({
			data: { firstName: "Retained", ownerId: person.userId },
		});
		await db.agentTask.create({
			data: {
				kind: "requested",
				reason: "Removal fixture",
				userId: person.userId,
				dueAt: new Date(),
			},
		});
		expect(await accounts.remove(people.admin.id, person.userId)).toEqual({
			userId: person.userId,
			removed: true,
		});
		expect(await signIn(email, input.password)).not.toBe(200);
		expect(await db.session.count({ where: { userId: person.userId } })).toBe(
			0,
		);
		expect(await db.account.count({ where: { userId: person.userId } })).toBe(
			0,
		);
		expect(await db.member.count({ where: { userId: person.userId } })).toBe(0);
		expect(
			(await db.user.findUniqueOrThrow({ where: { id: person.userId } }))
				.disabledAt,
		).not.toBeNull();
		expect(
			await db.contact.findUnique({ where: { id: history.id } }),
		).not.toBeNull();
		expect(
			await db.agentTask.count({
				where: { userId: person.userId, finishedAt: null },
			}),
		).toBe(0);
		const replacement = await accounts.create(people.admin.id, input);
		expect(replacement.userId).not.toBe(person.userId);
		expect(await signIn(email, input.password)).toBe(200);
	});

	it("refuses deletion of self, privileged accounts by admins, and another member by members", async () => {
		expect(
			(await failure(() => accounts.remove(people.owner.id, people.owner.id)))
				.status,
		).toBe(403);
		expect(
			(await failure(() => accounts.remove(people.admin.id, people.owner.id)))
				.status,
		).toBe(403);
		expect(
			(await failure(() => accounts.remove(people.member.id, people.admin.id)))
				.status,
		).toBe(403);
	});

	it("refuses deletion until private customers have been transferred", async () => {
		const person = await accounts.create(people.admin.id, {
			email: `owned-remove-${suffix}@staff-company.test`,
			name: "Owner fixture",
			password: "Owner-pass-12",
			roleIds: ["access-sales"],
			teamIds: [],
		});
		await db.company.create({
			data: { name: "Transfer before deletion", ownerId: person.userId },
		});
		expect(
			(await failure(() => accounts.remove(people.admin.id, person.userId)))
				.status,
		).toBe(409);
		expect(await signIn(person.email, "Owner-pass-12")).toBe(200);
	});
});
