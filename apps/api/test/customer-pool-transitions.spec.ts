import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerPoolTransitionsService } from "../src/companies/customer-pool-transitions.service";
import { withCustomerDuplicateScopeFixture } from "./support/customer-duplicate-scope-fixture";

const input = {
	companyId: "customer",
	version: 1,
	requestId: "bdbdbdbd-1111-4111-8111-bdbdbdbdbdbd",
	reasonId: "reason",
};

function fixture(
	options: {
		revoked?: boolean;
		reasonRequired?: boolean;
		missingReason?: boolean;
		conflict?: boolean;
		auditFailure?: boolean;
	} = {},
) {
	const updates: unknown[] = [];
	const audits: unknown[] = [];
	let event: Record<string, unknown> | null = null;
	let eventReads = 0;
	let recordReads = 0;
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: {
			findUnique: async () => ({
				roleIds: ["role"],
				teamIds: [],
				managedTeamIds: [],
			}),
		},
		accessRole: {
			findMany: async () => [
				{
					id: "role",
					name: "角色",
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						...(options.revoked
							? []
							: [{ resource: "company", action: "release", scope: "all" }]),
					],
				},
			],
		},
		company: {
			findFirst: async () => {
				recordReads += 1;
				return { id: "customer", ownerId: "previous-owner", poolVersion: 1 };
			},
			updateMany: async (data: unknown) => {
				expect(data).toHaveProperty("data.poolEntryMethod", "MANUAL");
				updates.push(data);
				return { count: options.conflict ? 0 : 1 };
			},
		},
		customerPoolSettings: {
			findUnique: async () => ({
				version: 7,
				releaseReasonRequired: !!options.reasonRequired,
			}),
		},
		customerPoolReason: {
			findMany: async (args: unknown) => {
				expect(args).toEqual({
					select: { id: true, name: true },
					orderBy: [{ position: "asc" }, { id: "asc" }],
				});
				return [{ id: "reason", name: "无效线索" }];
			},
			findUnique: async () =>
				options.missingReason ? null : { id: "reason", name: "无效线索" },
		},
		customerFollower: { deleteMany: async () => ({ count: 0 }) },
		customerPoolEvent: {
			findUnique: async () => {
				eventReads += 1;
				return event;
			},
			create: async ({ data }: { data: Record<string, unknown> }) => {
				event = { id: "event", ...data };
				return event;
			},
		},
		accessAudit: {
			create: async (data: unknown) => {
				if (options.auditFailure) throw new Error("audit unavailable");
				audits.push(data);
				return { id: "audit" };
			},
		},
	};
	const db = {
		$transaction: async (
			operation: (database: typeof tx) => Promise<unknown>,
		) => operation(withCustomerDuplicateScopeFixture(tx)),
	} as unknown as Db;
	return {
		service: new CustomerPoolTransitionsService(db),
		updates,
		audits,
		event: () => event,
		eventReads: () => eventReads,
		recordReads: () => recordReads,
	};
}

test("release options require actual record release access and expose only form data", async () => {
	const scenario = fixture({ reasonRequired: true });
	expect(await scenario.service.releaseOptions("actor", "customer")).toEqual({
		companyId: "customer",
		version: 1,
		reasonRequired: true,
		reasons: [{ id: "reason", name: "无效线索" }],
	});
	expect(scenario.updates).toHaveLength(0);
	expect(scenario.audits).toHaveLength(0);
	const revoked = fixture({ revoked: true });
	await expect(
		revoked.service.releaseOptions("actor", "customer"),
	).rejects.toThrow();
	expect(revoked.recordReads()).toBe(0);
});

test("release records owner and reason snapshots and returns the original receipt on identical retry", async () => {
	const scenario = fixture();
	const first = await scenario.service.release("actor", input);
	const repeated = await scenario.service.release("actor", input);
	expect(repeated).toEqual(first);
	expect(scenario.updates).toHaveLength(1);
	expect(scenario.audits).toHaveLength(1);
	expect(scenario.recordReads()).toBe(1);
	expect(scenario.event()).toMatchObject({
		kind: "RELEASE",
		actorId: "actor",
		previousOwnerId: "previous-owner",
		nextOwnerId: null,
		reasonId: "reason",
		reasonName: "无效线索",
		settingsVersion: 7,
		poolVersion: 2,
	});
	await expect(
		scenario.service.release("actor", { ...input, reasonId: null }),
	).rejects.toThrow();
	expect(scenario.updates).toHaveLength(1);
});

test("a revoked actor cannot recover a receipt or perform a repeated release", async () => {
	const options = { revoked: false };
	const scenario = fixture(options);
	await scenario.service.release("actor", input);
	const reads = scenario.eventReads();
	options.revoked = true;
	await expect(scenario.service.release("actor", input)).rejects.toThrow();
	expect(scenario.eventReads()).toBe(reads);
	expect(scenario.updates).toHaveLength(1);
});

test("required or missing reasons reject before updates and a competing version produces no event", async () => {
	for (const options of [{ reasonRequired: true }, { missingReason: true }]) {
		const scenario = fixture(options);
		await expect(
			scenario.service.release("actor", {
				...input,
				reasonId: options.reasonRequired ? null : "missing",
			}),
		).rejects.toThrow();
		expect(scenario.updates).toHaveLength(0);
		expect(scenario.event()).toBeNull();
	}
	const race = fixture({ conflict: true });
	await expect(race.service.release("actor", input)).rejects.toThrow();
	expect(race.event()).toBeNull();
	expect(race.audits).toHaveLength(0);
	const auditFailure = fixture({ auditFailure: true });
	await expect(auditFailure.service.release("actor", input)).rejects.toThrow(
		"audit unavailable",
	);
});
