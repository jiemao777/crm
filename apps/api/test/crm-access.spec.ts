import { describe, expect, it, mock, spyOn } from "bun:test";
import { auth, type Session } from "@crm/auth";
import type { Db } from "@crm/db";
import { ActivityType } from "@crm/db";
import {
	BadRequestException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { ActivitiesService } from "../src/activities/activities.service";
import {
	assertCompanyAccess,
	requireWorkspaceRole,
	resolveOwnerId,
} from "../src/crm/access";
import type { BaseTrpcContext } from "../src/trpc/context.types";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";

type Fixture = {
	policyEnabled?: boolean;
	members?: Record<string, string>;
	companies?: Record<
		string,
		{ ownerId: string | null; poolState?: "PRIVATE" | "PUBLIC" }
	>;
	contacts?: Record<
		string,
		{ ownerId: string | null; companyId: string | null }
	>;
	deals?: Record<string, { ownerId: string; companyId: string }>;
};

function fakeDb(fixture: Fixture = {}): Db {
	const members = fixture.members ?? {};
	const companies = fixture.companies ?? {};
	const contacts = fixture.contacts ?? {};
	const deals = fixture.deals ?? {};

	return {
		accessPolicy: {
			findUnique: async () =>
				fixture.policyEnabled ? { enabled: true } : null,
		},
		$transaction: async function <T>(operation: (tx: Db) => Promise<T>) {
			return operation(this as unknown as Db);
		},
		user: { findUnique: async () => ({ disabledAt: null }) },
		member: {
			findUnique: async (args: unknown) => {
				const userId = (
					args as { where: { organizationId_userId: { userId: string } } }
				).where.organizationId_userId.userId;
				const role = members[userId];
				return role ? { userId, role } : null;
			},
		},
		company: {
			findUnique: async (args: unknown) => {
				const { id, poolState } = (
					args as { where: { id: string; poolState?: string } }
				).where;
				const row = companies[id];
				if (row && poolState && poolState !== (row.poolState ?? "PRIVATE"))
					return null;
				return row ? { id, ...row } : null;
			},
		},
		contact: {
			findUnique: async (args: unknown) => {
				const id = (args as { where: { id: string } }).where.id;
				const row = contacts[id];
				return row ? { id, ...row } : null;
			},
		},
		deal: {
			findUnique: async (args: unknown) => {
				const id = (args as { where: { id: string } }).where.id;
				const row = deals[id];
				return row ? { id, ...row } : null;
			},
		},
		activity: {
			create: async () => {
				throw new Error("activity.create should not be reached");
			},
		},
	} as unknown as Db;
}

describe("workspace access", () => {
	it("preserves legacy ownership permissions inside pool visibility contexts", async () => {
		const db = fakeDb({
			members: { admin: "admin", member: "member", target: "member" },
		});
		await withAccess(
			{ userId: "admin", grants: [], scopes: { Deal: { companyId: null } } },
			async () => {
				expect(await resolveOwnerId(db, "admin", "target", "company")).toBe(
					"target",
				);
				await expect(
					resolveOwnerId(db, "admin", "outsider", "company"),
				).rejects.toBeInstanceOf(ForbiddenException);
			},
		);
		await withAccess(
			{ userId: "member", grants: [], scopes: { Deal: { companyId: null } } },
			async () => {
				await expect(
					resolveOwnerId(db, "member", "target", "company"),
				).rejects.toBeInstanceOf(ForbiddenException);
				expect(await resolveOwnerId(db, "member", "member", "company")).toBe(
					"member",
				);
			},
		);
	});
	it("rejects assignment when an enabled policy has no assignment grant", async () => {
		const db = fakeDb({
			members: { member: "member", target: "member" },
			policyEnabled: true,
		});
		await withAccess({ userId: "member", grants: [], scopes: {} }, async () => {
			await expect(
				resolveOwnerId(db, "member", "target", "company"),
			).rejects.toBeInstanceOf(ForbiddenException);
		});
	});
	it("rejects ordinary mutations of public-pool companies even for administrators", async () => {
		const db = fakeDb({
			members: { admin: "admin" },
			companies: {
				public: { ownerId: null, poolState: "PUBLIC" },
				unassigned: { ownerId: null, poolState: "PRIVATE" },
			},
		});
		await expect(
			assertCompanyAccess(db, "admin", "public"),
		).rejects.toBeInstanceOf(NotFoundException);
		expect((await assertCompanyAccess(db, "admin", "unassigned")).id).toBe(
			"unassigned",
		);
	});
	it("rejects a signed-in user who is not a member", async () => {
		const database = fakeDb();
		const middleware = new AuthMiddleware(
			database,
			new AccessService(database),
		);
		const options = {
			path: "companies.update",
			type: "mutation",
			ctx: { session: { user: { id: "outsider" } } },
			next: async ({ ctx }: { ctx: unknown }) => ({ ctx }),
		};

		await expect(middleware.use(options as never)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
	});

	it("shares concurrent authorization reads while checking every procedure and refreshing the next request", async () => {
		const member = mock(async () => ({ role: "owner" }));
		let disabledAt: Date | null = null;
		const user = mock(async () => ({ disabledAt }));
		const policy = mock(async () => ({ enabled: true, version: 1 }));
		const assignment = mock(async () => null);
		const roles = mock(async () => []);
		const database = Object.assign(fakeDb(), {
			member: { findUnique: member },
			user: { findUnique: user },
			accessPolicy: { findUnique: policy },
			accessMember: { findUnique: assignment },
			accessRole: { findMany: roles },
		});
		const session = {
			user: { id: "owner" },
			session: { id: "session" },
		} as Session;
		const sessionRead = spyOn(auth.api, "getSession").mockResolvedValue(
			session,
		);
		try {
			const middleware = new AuthMiddleware(
				database,
				new AccessService(database),
			);
			const createContext = () =>
				new TrpcContext().create({ req: { headers: {} } } as never);
			const invoke = (ctx: BaseTrpcContext, path: string) =>
				middleware.use({
					ctx,
					path,
					type: "query",
					next: async () => ({ ok: true, data: null }),
				} as never);
			const ctx = await createContext();
			const results = await Promise.allSettled([
				invoke(ctx, "partnerReviews.list"),
				invoke(ctx, "partnerReviews.list"),
				invoke(ctx, "partnerReviews.decide"),
			]);
			expect(results.map(({ status }) => status)).toEqual([
				"fulfilled",
				"fulfilled",
				"rejected",
			]);
			expect(sessionRead).toHaveBeenCalledTimes(2);
			for (const read of [member, user, policy, assignment, roles])
				expect(read).toHaveBeenCalledTimes(1);
			disabledAt = new Date();
			await expect(
				invoke(await createContext(), "partnerReviews.list"),
			).rejects.toBeInstanceOf(ForbiddenException);
			expect(member).toHaveBeenCalledTimes(2);
			expect(user).toHaveBeenCalledTimes(2);
			expect(policy).toHaveBeenCalledTimes(1);
		} finally {
			sessionRead.mockRestore();
		}
	});

	it("lets an admin assign only to another workspace member", async () => {
		const db = fakeDb({ members: { admin: "admin", member: "member" } });

		expect(await requireWorkspaceRole(db, "admin")).toBe("admin");
		expect(await resolveOwnerId(db, "admin", "member")).toBe("member");
		await expect(
			resolveOwnerId(db, "admin", "outsider"),
		).rejects.toBeInstanceOf(ForbiddenException);
	});

	it("does not let a member mutate a company owned by someone else", async () => {
		const db = fakeDb({
			members: { member: "member" },
			companies: { company: { ownerId: "other" } },
		});

		await expect(
			assertCompanyAccess(db, "member", "company"),
		).rejects.toBeInstanceOf(ForbiddenException);
	});
});

describe("activity associations", () => {
	it("rejects a cross-company contact and inquiry combination", async () => {
		const db = fakeDb({
			members: { admin: "admin" },
			companies: {
				companyA: { ownerId: "admin" },
				companyB: { ownerId: "admin" },
			},
			contacts: {
				contactB: { ownerId: "admin", companyId: "companyB" },
			},
			deals: { dealA: { ownerId: "admin", companyId: "companyA" } },
		});
		const service = new ActivitiesService(db, {
			touch: async () => undefined,
		} as never);

		await expect(
			service.create(
				{
					type: ActivityType.NOTE,
					body: "cross-link",
					dealId: "dealA",
					contactId: "contactB",
				},
				"admin",
			),
		).rejects.toBeInstanceOf(BadRequestException);
	});
});
