import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CompaniesService } from "../src/companies/companies.service";
import { activeCustomerLifecycleFixture } from "./support/customer-active-lifecycle-fixture";

test("company updates atomically append normalized profile and stage snapshots before post-commit work", async () => {
	let insideTransaction = false;
	let historyFailure = false;
	let historyWrites = 0;
	let agentCalls = 0;
	let history: unknown;
	let sourceEnabled = true;
	const before = {
		id: "company",
		name: "Old",
		domain: "old.example",
		country: null,
		city: null,
		website: null,
		industry: null,
		description: null,
		customerType: "CUSTOMER",
		leadSource: null as string | null,
		additionalLeadSources: [] as string[],
		customerStarRating: null as number | null,
		customerStage: { id: "old-stage", name: "Old stage snapshot" },
		businessType: null,
		owner: null as { id: string; name: string } | null,
	};
	const tx = {
		...activeCustomerLifecycleFixture(["company"], ["new-owner"]),
		customerFollower: {
			upsert: async (args: unknown) => {
				expect(insideTransaction).toBe(true);
				expect(args).toEqual({
					where: {
						companyId_userId: { companyId: "company", userId: "new-owner" },
					},
					create: {
						companyId: "company",
						userId: "new-owner",
						grantedById: "actor",
					},
					update: {},
				});
				return { companyId: "company", userId: "new-owner" };
			},
			deleteMany: async (args: unknown) => {
				expect(insideTransaction).toBe(true);
				expect(args).toEqual({
					where: { companyId: "company", userId: "new-owner" },
				});
				return { count: 1 };
			},
			count: async (args: unknown) => {
				expect(args).toEqual({
					where: { companyId: "company", userId: "new-owner" },
				});
				return 0;
			},
		},
		customerCapacityLimit: { findUnique: async () => null },
		member: { findUnique: async () => ({ role: "admin" }) },
		user: {
			findUnique: async () => ({ disabledAt: null, name: "Actor snapshot" }),
		},
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerSource: {
			findUnique: async () => ({
				name: "Trade Show",
				enabled: sourceEnabled,
				targets: ["CUSTOMER"],
			}),
			count: async () => 1,
		},
		company: {
			findFirst: async () => ({ id: "company" }),
			findUnique: async () => before,
			update: async (args: {
				where: unknown;
				data: Record<string, unknown>;
			}) => {
				expect(insideTransaction).toBe(true);
				expect(args.where).toEqual({ id: "company", poolState: "PRIVATE" });
				const owner = args.data.owner as
					| { connect?: { id: string }; disconnect?: boolean }
					| undefined;
				return {
					...before,
					owner: owner
						? owner.connect
							? { id: owner.connect.id, name: "New owner snapshot" }
							: null
						: before.owner,
					leadSource:
						args.data.leadSource === undefined
							? before.leadSource
							: args.data.leadSource,
					customerStarRating:
						args.data.customerStarRating === undefined
							? before.customerStarRating
							: args.data.customerStarRating,
					name: args.data.name ?? before.name,
					domain: args.data.domain ?? before.domain,
					customerStage: args.data.customerStage
						? { id: "new-stage", name: "New stage snapshot" }
						: before.customerStage,
				};
			},
		},
		customerHistoryEvent: {
			create: async (args: unknown) => {
				expect(insideTransaction).toBe(true);
				historyWrites += 1;
				history = args;
				if (historyFailure) throw new Error("history unavailable");
				return { id: "event" };
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			insideTransaction = true;
			try {
				return await operation(tx);
			} finally {
				insideTransaction = false;
			}
		},
	} as unknown as Db;
	const agent = {
		companyCreated: async () => {
			expect(insideTransaction).toBe(false);
			agentCalls += 1;
		},
	};
	const favicon = { backfill: async () => undefined };
	const service = new CompaniesService(
		db,
		agent as never,
		null as never,
		favicon as never,
		null as never,
		null as never,
	);
	expect(
		await service.update(
			"company",
			{ name: "  New  ", customerStageId: "new-stage" },
			"actor",
		),
	).toEqual({ id: "company", name: "New", domain: "old.example" });
	expect(history).toEqual({
		data: {
			companyId: "company",
			actorId: "actor",
			actorName: "Actor snapshot",
			kind: "COMPANY_EDIT",
			contactId: null,
			changes: [
				{ field: "name", before: "Old", after: "New" },
				{
					field: "stage",
					before: "Old stage snapshot",
					after: "New stage snapshot",
				},
			],
		},
		select: { id: true },
	});
	await service.update("company", { name: "Old" }, "actor");
	expect(historyWrites).toBe(1);
	historyFailure = true;
	await expect(
		service.update("company", { name: "New", domain: "new.example" }, "actor"),
	).rejects.toThrow("history unavailable");
	expect(agentCalls).toBe(0);
	historyFailure = false;
	await service.update(
		"company",
		{ name: "New", domain: "new.example" },
		"actor",
	);
	expect(agentCalls).toBe(1);
	await service.update("company", { customerStarRating: 3 }, "actor");
	expect(history).toHaveProperty("data.changes", [
		{ field: "starRating", before: null, after: "3" },
	]);
	before.customerStarRating = 3;
	const writesBeforeSame = historyWrites;
	await service.update("company", { customerStarRating: 3 }, "actor");
	expect(historyWrites).toBe(writesBeforeSame);
	await service.update("company", { customerStarRating: null }, "actor");
	expect(history).toHaveProperty("data.changes", [
		{ field: "starRating", before: "3", after: null },
	]);
	await service.update("company", { leadSource: " trade show " }, "actor");
	expect(history).toHaveProperty("data.changes", [
		{ field: "leadSource", before: null, after: "Trade Show" },
	]);
	before.leadSource = "Trade Show";
	const writesBeforeSource = historyWrites;
	await service.update("company", { leadSource: "Trade Show" }, "actor");
	expect(historyWrites).toBe(writesBeforeSource);
	sourceEnabled = false;
	await expect(
		service.update("company", { leadSource: "Different" }, "actor"),
	).rejects.toThrow("来源已停用");
	expect(historyWrites).toBe(writesBeforeSource);
	await service.update("company", { ownerId: "new-owner" }, "actor");
	expect(history).toHaveProperty("data.changes", [
		{ field: "owner", before: null, after: "New owner snapshot" },
	]);
	before.owner = { id: "new-owner", name: "Renamed owner" };
	const writesBeforeOwner = historyWrites;
	await service.update("company", { ownerId: "new-owner" }, "actor");
	expect(historyWrites).toBe(writesBeforeOwner);
	await service.update("company", { ownerId: null }, "actor");
	expect(history).toHaveProperty("data.changes", [
		{ field: "owner", before: "Renamed owner", after: null },
	]);
});

test("ordinary company updates reject public records even without an acting user", async () => {
	let writes = 0;
	const tx = {
		...activeCustomerLifecycleFixture(["public"]),
		company: {
			findUnique: async (args: unknown) => {
				expect(args).toHaveProperty("where.poolState", "PRIVATE");
				return null;
			},
			update: async () => {
				writes += 1;
				return {};
			},
		},
	};
	const db = {
		$transaction: async (operation: (client: typeof tx) => Promise<unknown>) =>
			operation(tx),
	} as unknown as Db;
	const service = new CompaniesService(
		db,
		null as never,
		null as never,
		null as never,
		null as never,
		null as never,
	);
	await expect(service.update("public", { name: "Changed" })).rejects.toThrow(
		"已移入公海",
	);
	expect(writes).toBe(0);
});
