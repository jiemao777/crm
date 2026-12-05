import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { currentAccess, withAccess } from "../src/access/access-context";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("public profile communication dates separately honor mail and follow-up visibility", async () => {
	let mail = false;
	let activity = false;
	let mailReads = 0;
	let activityReads = 0;
	const callAt = new Date("2026-10-08T10:00:00Z");
	const noteAt = new Date("2026-10-08T11:00:00Z");
	const mailAt = new Date("2026-10-08T12:00:00Z");
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({ roleIds: ["role"], teamIds: [] }),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "Role",
					grants: [
						{ resource: "customer_pool", action: "read", scope: "all" },
						...(mail
							? [{ resource: "mail", action: "read", scope: "own" }]
							: []),
						...(activity
							? [{ resource: "followup", action: "read", scope: "all" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async () => ({
				id: "company",
				name: "Customer",
				createdAt: callAt,
				updatedAt: mailAt,
				poolEnteredAt: callAt,
				poolPreviousOwnerId: null,
				poolVersion: 1,
				customerGroups: [],
				customerTags: [],
				customerFollows: [],
			}),
		},
		customerPoolEvent: { count: async () => 1, findFirst: async () => null },
		activity: {
			groupBy: async (args: { where: { occurredAt: unknown } }) => {
				activityReads += 1;
				expect(args).toHaveProperty("where.emailThreadId", null);
				expect(args).toHaveProperty("where.AND.1.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(currentAccess()?.scopes.Activity).toHaveProperty(
					"companyId",
					"company",
				);
				return args.where.occurredAt === null
					? []
					: [{ companyId: "company", _max: { occurredAt: callAt } }];
			},
			findFirst: async (args: unknown) => {
				activityReads += 1;
				expect(args).toHaveProperty("where.type.in", [
					"NOTE",
					"CALL",
					"MEETING",
				]);
				expect(args).toHaveProperty("select", { createdAt: true });
				return { createdAt: noteAt };
			},
		},
		emailMessage: {
			groupBy: async (args: unknown) => {
				mailReads += 1;
				expect(args).toHaveProperty("where.deletedAt", null);
				expect(args).toHaveProperty("where.AND.1.thread.is.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args).toHaveProperty(
					"where.AND.1.thread.is.AND.1.OR.1.deal.is.company.is",
					{ id: "company", poolState: "PUBLIC" },
				);
				return [{ threadId: "thread", _max: { sentAt: mailAt } }];
			},
		},
		emailThread: {
			findMany: async () => [{ id: "thread", companyId: "company" }],
		},
	};
	const db = {
		$transaction: async (operation: (client: typeof tx) => Promise<unknown>) =>
			operation(tx),
	} as unknown as Db;
	const router = new CustomerPoolRouter(db);
	const ctx = { user: { id: "actor" } } as AuthedTrpcContext;
	const invoke = () =>
		withAccess(
			{ userId: "actor", grants: [], scopes: { Activity: { id: { in: [] } } } },
			() => router.byId(ctx, { companyId: "company" }),
		);
	const hidden = await invoke();
	expect(hidden.lastContactAt).toBeNull();
	expect(hidden.lastFollowupAt).toBeNull();
	expect(mailReads).toBe(0);
	expect(activityReads).toBe(0);
	mail = true;
	const mailOnly = await invoke();
	expect(mailOnly.lastContactAt).toBe(mailAt.toISOString());
	expect(mailOnly.lastFollowupAt).toBeNull();
	expect(activityReads).toBe(0);
	mail = false;
	activity = true;
	const activityOnly = await invoke();
	expect(activityOnly.lastContactAt).toBe(callAt.toISOString());
	expect(activityOnly.lastFollowupAt).toBe(noteAt.toISOString());
	expect(mailReads).toBe(1);
	mail = true;
	expect((await invoke()).lastContactAt).toBe(mailAt.toISOString());
	mail = false;
	activity = false;
	expect((await invoke()).lastContactAt).toBeNull();
	expect(mailReads).toBe(2);
	expect(activityReads).toBe(6);
});
