import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { AccessService } from "../src/access/access.service";
import { CustomerPoolSettingsService } from "../src/companies/customer-pool-settings.service";

const settings = {
	version: null,
	cooldownEnabled: false,
	cooldownDays: null,
	showHistoricalDealsAfterClaim: false,
	showContactsInPool: true,
	releaseReasonRequired: true,
	notificationLeadDays: null,
	hideDisabledWhitelistMembers: true,
	timezone: "Asia/Shanghai",
};

function fixture(
	options: {
		revoked?: boolean;
		readOnly?: boolean;
		disabled?: boolean;
		invalidTarget?: boolean;
		duplicateLimit?: boolean;
		existingVersion?: number;
		auditFailure?: boolean;
		invalidSegmentFilters?: boolean;
		ruleRows?: { id: string; target: unknown }[];
	} = {},
) {
	const writes: { model: string; input: unknown }[] = [];
	const audits: unknown[] = [];
	const memberReads: unknown[] = [];
	const targetReads: unknown[] = [];
	const mutate = (model: string) => async (input: { data?: object }) => {
		writes.push({ model, input });
		return { id: model, ...input.data };
	};
	const tx = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({
				disabledAt: options.disabled ? new Date() : null,
			}),
			findMany: async (input: { where: { id?: { in: string[] } } }) => {
				memberReads.push(input);
				return options.invalidTarget
					? []
					: input.where.id
						? input.where.id.in.map((id) => ({ id }))
						: [{ id: "member", name: "成员" }];
			},
			count: async (input: unknown) => {
				memberReads.push(input);
				return 1;
			},
		},
		accessPolicy: { findUnique: async () => ({ enabled: true }) },
		accessMember: { findUnique: async () => ({ roleIds: ["role"] }) },
		accessRole: {
			findMany: async () => [
				{
					grants: options.revoked
						? []
						: [
								{ resource: "settings", action: "read", scope: "all" },
								...(options.readOnly
									? []
									: [{ resource: "settings", action: "manage", scope: "all" }]),
							],
				},
			],
		},
		customerPoolSettings: {
			findUnique: async () =>
				options.existingVersion
					? { id: "workspace", ...settings, version: options.existingVersion }
					: null,
			create: mutate("settings"),
			update: mutate("settings"),
		},
		customerPoolReason: {
			findFirst: async () => ({ position: 12 }),
			findUnique: async () => ({
				id: "reason",
				name: "原原因",
				position: 3,
				version: options.existingVersion ?? 1,
			}),
			create: mutate("reason"),
			update: mutate("reason"),
			delete: mutate("reason.delete"),
		},
		customerPoolClaimLimit: {
			count: async () => (options.duplicateLimit ? 1 : 0),
			findUnique: async () => ({
				id: "limit",
				userId: "member",
				quantity: 1,
				period: "DAY",
				version: options.existingVersion ?? 1,
			}),
			create: mutate("limit"),
			update: mutate("limit"),
			delete: mutate("limit.delete"),
		},
		customerPoolWhitelist: {
			createMany: async (input: unknown) => {
				writes.push({ model: "whitelist.add", input });
				return { count: 2 };
			},
			deleteMany: async (input: unknown) => {
				writes.push({ model: "whitelist.remove", input });
				return { count: 1 };
			},
		},
		customerGroup: {
			findMany: async (input: unknown) => {
				targetReads.push({ model: "group", input });
				return [{ id: "group", name: "有效分组" }];
			},
			findUnique: async () => (options.invalidTarget ? null : { id: "group" }),
		},
		customerStage: {
			findMany: async (input: unknown) => {
				targetReads.push({ model: "stage", input });
				return [{ id: "stage", name: "有效阶段" }];
			},
			findUnique: async () => (options.invalidTarget ? null : { id: "stage" }),
		},
		customerSegment: {
			findMany: async (input: {
				where: { userId: string; id: { in: string[] } };
			}) => {
				targetReads.push({ model: "segment", input });
				return [
					{ id: "own-segment", name: "自己的客群", userId: "actor" },
					{ id: "other-segment", name: "其他成员私有客群", userId: "other" },
				]
					.filter(
						(row) =>
							row.userId === input.where.userId &&
							input.where.id.in.includes(row.id),
					)
					.map(({ id, name }) => ({ id, name }));
			},
			findFirst: async (input: unknown) => {
				memberReads.push(input);
				return options.invalidTarget
					? null
					: {
							filters: options.invalidSegmentFilters
								? { unexpected: true }
								: {},
						};
			},
		},
		customerPoolRule: {
			findMany: async () => options.ruleRows ?? [],
			count: async () => options.ruleRows?.length ?? 0,
			findUnique: async () => ({
				id: "rule",
				name: "规则",
				target: { kind: "GROUP", groupId: "group" },
				version: options.existingVersion ?? 1,
				enabled: false,
			}),
			create: mutate("rule"),
			update: mutate("rule.update"),
			delete: mutate("rule.delete"),
		},
		accessAudit: {
			create: async (input: unknown) => {
				if (options.auditFailure) throw new Error("audit unavailable");
				audits.push(input);
				return { id: "audit" };
			},
		},
	};
	const db = {
		...tx,
		user: { findUnique: async () => ({ disabledAt: null }) },
		$transaction: async (
			operation: (database: typeof tx) => Promise<unknown>,
		) => operation(tx),
	} as unknown as Db;
	const service = new CustomerPoolSettingsService(db, {
		requestContext: async () => null,
	} as unknown as AccessService);
	return { service, writes, audits, memberReads, targetReads };
}

test("rule list resolves names in batches without exposing another member's private segment name", async () => {
	const scenario = fixture({
		readOnly: true,
		ruleRows: [
			{ id: "r1", target: { kind: "GROUP", groupId: "group" } },
			{ id: "r2", target: { kind: "STAGE", stageId: "stage" } },
			{ id: "r3", target: { kind: "SEGMENT", segmentId: "own-segment" } },
			{ id: "r4", target: { kind: "SEGMENT", segmentId: "other-segment" } },
			{ id: "r5", target: { kind: "GROUP", groupId: null } },
		],
	});
	const result = await scenario.service.rules("actor", {
		q: "",
		page: 1,
		pageSize: 20,
	});
	expect(result.rows.map((row) => row.targetName)).toEqual([
		"有效分组",
		"有效阶段",
		"自己的客群",
		null,
		null,
	]);
	expect(scenario.targetReads).toEqual([
		{
			model: "group",
			input: {
				where: { id: { in: ["group"] } },
				select: { id: true, name: true },
			},
		},
		{
			model: "stage",
			input: {
				where: { id: { in: ["stage"] } },
				select: { id: true, name: true },
			},
		},
		{
			model: "segment",
			input: {
				where: {
					id: { in: ["own-segment", "other-segment"] },
					userId: "actor",
				},
				select: { id: true, name: true },
			},
		},
	]);
	expect(scenario.writes).toHaveLength(0);
	expect(scenario.audits).toHaveLength(0);
});

test("pool member options restrict active enterprise members and project only selection fields", async () => {
	const scenario = fixture({ readOnly: true });
	const result = await scenario.service.memberOptions("actor", {
		q: " 成员 ",
		page: 2,
		pageSize: 20,
	});
	const where = {
		disabledAt: null,
		members: { some: { organizationId: WORKSPACE_ID } },
		name: { contains: "成员", mode: "insensitive" },
	};
	expect(result).toEqual({ rows: [{ id: "member", name: "成员" }], total: 1 });
	expect(scenario.memberReads).toEqual([
		{
			where,
			select: { id: true, name: true },
			orderBy: [{ name: "asc" }, { id: "asc" }],
			skip: 20,
			take: 20,
		},
		{ where },
	]);
	for (const options of [{ revoked: true }, { disabled: true }]) {
		const rejected = fixture(options);
		await expect(
			rejected.service.memberOptions("actor", { q: "", page: 1, pageSize: 20 }),
		).rejects.toThrow();
		expect(rejected.memberReads).toHaveLength(0);
	}
});

test("pool reason creation appends and records audit in the same transaction callback", async () => {
	const scenario = fixture();
	await scenario.service.saveReason("actor", {
		mode: "create",
		name: " 无效线索 ",
	});
	expect(scenario.writes).toEqual([
		{ model: "reason", input: { data: { name: "无效线索", position: 13 } } },
	]);
	expect(scenario.audits).toEqual([
		{
			data: {
				actorId: "actor",
				action: "customer.pool.reason.create",
				targetId: "reason",
				before: undefined,
				after: { id: "reason", name: "无效线索", position: 13 },
			},
		},
	]);
});

test("revocation, read-only or suspension prevents configuration writes and audit records", async () => {
	for (const options of [
		{ revoked: true },
		{ readOnly: true },
		{ disabled: true },
	]) {
		const scenario = fixture(options);
		await expect(
			scenario.service.saveReason("actor", { mode: "create", name: "原因" }),
		).rejects.toThrow();
		expect(scenario.writes).toHaveLength(0);
		expect(scenario.audits).toHaveLength(0);
	}
});

test("stale settings, reasons and limits reject before any write", async () => {
	const scenario = fixture({ existingVersion: 2 });
	await expect(
		scenario.service.saveSettings("actor", { ...settings, version: 1 }),
	).rejects.toThrow();
	await expect(
		scenario.service.saveReason("actor", {
			mode: "update",
			id: "reason",
			version: 1,
			name: "新原因",
		}),
	).rejects.toThrow();
	await expect(
		scenario.service.deleteReason("actor", { id: "reason", version: 1 }),
	).rejects.toThrow();
	await expect(
		scenario.service.saveClaimLimit("actor", {
			mode: "update",
			id: "limit",
			version: 1,
			quantity: 2,
			period: "MONTH",
		}),
	).rejects.toThrow();
	await expect(
		scenario.service.deleteClaimLimit("actor", { id: "limit", version: 1 }),
	).rejects.toThrow();
	expect(scenario.writes).toHaveLength(0);
	expect(scenario.audits).toHaveLength(0);
});

test("member limit creation checks all members and existing limits before writing", async () => {
	for (const options of [{ invalidTarget: true }, { duplicateLimit: true }]) {
		const scenario = fixture(options);
		await expect(
			scenario.service.saveClaimLimit("actor", {
				mode: "create",
				userIds: ["a", "b"],
				quantity: 3,
				period: "WEEK",
			}),
		).rejects.toThrow();
		expect(scenario.writes).toHaveLength(0);
		expect(scenario.audits).toHaveLength(0);
	}
	const accepted = fixture();
	await accepted.service.saveClaimLimit("actor", {
		mode: "create",
		userIds: ["a", "b"],
		quantity: 3,
		period: "WEEK",
	});
	expect(accepted.writes.map((row) => row.input)).toEqual([
		{ data: { userId: "a", quantity: 3, period: "WEEK" } },
		{ data: { userId: "b", quantity: 3, period: "WEEK" } },
	]);
	expect(accepted.audits).toHaveLength(2);
});

test("audit failure rejects the write operation instead of reporting successful configuration", async () => {
	const scenario = fixture({ auditFailure: true });
	await expect(
		scenario.service.saveReason("actor", { mode: "create", name: "原因" }),
	).rejects.toThrow("audit unavailable");
	expect(scenario.audits).toHaveLength(0);
});

test("whitelist addition validates all members and removal remains available for inactive targets", async () => {
	const invalid = fixture({ invalidTarget: true });
	await expect(
		invalid.service.changeWhitelist("actor", {
			mode: "add",
			userIds: ["a", "b"],
		}),
	).rejects.toThrow();
	expect(invalid.writes).toHaveLength(0);
	expect(invalid.audits).toHaveLength(0);
	const valid = fixture();
	expect(
		await valid.service.changeWhitelist("actor", {
			mode: "add",
			userIds: ["a", "b"],
		}),
	).toEqual({ changed: 2 });
	expect(valid.writes).toEqual([
		{
			model: "whitelist.add",
			input: { data: [{ userId: "a" }, { userId: "b" }], skipDuplicates: true },
		},
	]);
	expect(valid.audits).toHaveLength(1);
	const removing = fixture({ invalidTarget: true });
	expect(
		await removing.service.changeWhitelist("actor", {
			mode: "remove",
			userIds: ["a"],
		}),
	).toEqual({ changed: 1 });
	expect(removing.memberReads).toHaveLength(0);
	expect(removing.writes).toEqual([
		{ model: "whitelist.remove", input: { where: { userId: { in: ["a"] } } } },
	]);
	for (const options of [
		{ revoked: true },
		{ readOnly: true },
		{ disabled: true },
	]) {
		const denied = fixture(options);
		await expect(
			denied.service.changeWhitelist("actor", {
				mode: "remove",
				userIds: ["a"],
			}),
		).rejects.toThrow();
		expect(denied.writes).toHaveLength(0);
		expect(denied.audits).toHaveLength(0);
	}
});

test("pool rule writes reject revoked permissions, stale versions and missing targets", async () => {
	const input = {
		mode: "create" as const,
		name: "规则",
		enabled: false,
		target: { kind: "GROUP" as const, groupId: "group" },
		condition: { kind: "NO_CONTACT" as const, days: 20 },
		startsAt: "2026-10-09T08:00:00+08:00",
	};
	for (const options of [
		{ revoked: true },
		{ readOnly: true },
		{ disabled: true },
		{ invalidTarget: true },
	]) {
		const scenario = fixture(options);
		await expect(scenario.service.saveRule("actor", input)).rejects.toThrow();
		expect(scenario.writes).toHaveLength(0);
		expect(scenario.audits).toHaveLength(0);
	}
	const stale = fixture({ existingVersion: 2 });
	await expect(
		stale.service.saveRule("actor", {
			...input,
			mode: "update",
			id: "rule",
			version: 1,
		}),
	).rejects.toThrow();
	await expect(
		stale.service.toggleRule("actor", {
			id: "rule",
			version: 1,
			enabled: true,
		}),
	).rejects.toThrow();
	await expect(
		stale.service.deleteRule("actor", { id: "rule", version: 1 }),
	).rejects.toThrow();
	expect(stale.writes).toHaveLength(0);
	const missing = fixture({ invalidTarget: true });
	await expect(
		missing.service.toggleRule("actor", {
			id: "rule",
			version: 1,
			enabled: true,
		}),
	).rejects.toThrow();
	expect(missing.writes).toHaveLength(0);
});

test("pool rule private segment targets are resolved for the current actor and record an audit", async () => {
	const scenario = fixture();
	await scenario.service.saveRule("actor", {
		mode: "create",
		name: "规则",
		enabled: false,
		target: { kind: "SEGMENT", segmentId: "segment" },
		condition: { kind: "NO_CONTACT", days: 20 },
		startsAt: "2026-10-09T08:00:00+08:00",
	});
	expect(scenario.memberReads).toEqual([
		{ where: { id: "segment", userId: "actor" }, select: { filters: true } },
	]);
	expect(scenario.writes).toEqual([
		{
			model: "rule",
			input: {
				data: {
					name: "规则",
					enabled: false,
					target: { kind: "SEGMENT", segmentId: "segment" },
					condition: "NO_CONTACT",
					days: 20,
					startsAt: new Date("2026-10-09T00:00:00Z"),
					createdById: "actor",
					configuredById: "actor",
				},
			},
		},
	]);
	expect(scenario.audits).toHaveLength(1);
});

test("invalid persisted private segment filters prevent rule storage", async () => {
	const scenario = fixture({ invalidSegmentFilters: true });
	await expect(
		scenario.service.saveRule("actor", {
			mode: "create",
			name: "规则",
			enabled: true,
			target: { kind: "SEGMENT", segmentId: "segment" },
			condition: { kind: "NO_CONTACT", days: 20 },
			startsAt: "2026-10-09T08:00:00+08:00",
		}),
	).rejects.toThrow();
	expect(scenario.writes).toHaveLength(0);
	expect(scenario.audits).toHaveLength(0);
});
