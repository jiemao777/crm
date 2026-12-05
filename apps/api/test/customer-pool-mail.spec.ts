import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { customerActivityMailTrailBoundary } from "@crm/db/customer-activity-mail";
import { readableMailMessages } from "@crm/db/mail-access";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import type { AuthedTrpcContext } from "../src/trpc/context.types";

test("public mail activity applies mailbox authorization on rows and counts independently of follow-up permission", async () => {
	let poolRead = true;
	let mailRead = true;
	let publicCustomer = true;
	let reads = 0;
	let whereUsed: Record<string, unknown> | undefined;
	let direction: "all" | "INBOUND" = "all";
	const date = new Date("2026-10-09T00:00:00Z");
	const tx = {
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
						...(poolRead
							? [{ resource: "customer_pool", action: "read", scope: "all" }]
							: []),
						...(mailRead
							? [{ resource: "mail", action: "read", scope: "own" }]
							: []),
					],
				},
			],
		},
		company: {
			findFirst: async (args: unknown) => {
				expect(args).toEqual({
					where: { id: "company", poolState: "PUBLIC" },
					select: { id: true },
				});
				return publicCustomer ? { id: "company" } : null;
			},
		},
		customerActivitySettings: {
			findUnique: async () => ({ nonFollowerMail: true }),
		},
		emailMessage: {
			findMany: async (args: {
				where: Record<string, unknown>;
				select: Record<string, unknown>;
			}) => {
				reads += 1;
				whereUsed = args.where;
				expect(args.where.AND).toEqual([
					readableMailMessages("actor"),
					customerActivityMailTrailBoundary(),
				]);
				expect(args).toHaveProperty("where.deletedAt", null);
				expect(args).toHaveProperty("where.thread.is.companyId", "company");
				expect(args).toHaveProperty("where.thread.is.company.is", {
					id: "company",
					poolState: "PUBLIC",
				});
				expect(args).toHaveProperty(
					"where.thread.is.AND.1.OR.1.deal.is.company.is",
					{ id: "company", poolState: "PUBLIC" },
				);
				expect(args).toHaveProperty("orderBy", [
					{ sentAt: "desc" },
					{ id: "desc" },
				]);
				expect(args).toHaveProperty("skip", 20);
				expect(args).toHaveProperty("take", 20);
				if (direction === "all")
					expect(args.where).not.toHaveProperty("direction");
				else expect(args.where.direction).toBe(direction);
				for (const field of [
					"attachments",
					"body",
					"bodyHtml",
					"recipients",
					"syncs",
					"rfcMessageId",
				])
					expect(args.select).not.toHaveProperty(field);
				return [
					{
						id: "message",
						direction: "INBOUND",
						subject: "Subject",
						snippet: "Summary",
						fromEmail: "test@example.test",
						fromName: "Test",
						sentAt: date,
					},
				];
			},
			count: async (args: unknown) => {
				reads += 1;
				expect(args).toEqual({ where: whereUsed });
				return 21;
			},
		},
	};
	const db = {
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const router = new CustomerPoolRouter(db);
	const ctx = { user: { id: "actor" } } as AuthedTrpcContext;
	const invoke = () =>
		router.mail(ctx, {
			companyId: "company",
			page: 2,
			pageSize: 20,
			direction,
		});
	expect((await invoke()).rows[0]?.sentAt).toBe(date.toISOString());
	direction = "INBOUND";
	await invoke();
	expect(reads).toBe(4);
	mailRead = false;
	await expect(invoke()).rejects.toThrow("没有读取公海邮件动态的权限");
	mailRead = true;
	poolRead = false;
	await expect(invoke()).rejects.toThrow("没有读取全部公海客户的权限");
	poolRead = true;
	publicCustomer = false;
	await expect(invoke()).rejects.toThrow("已移出公海");
	expect(reads).toBe(4);
});
