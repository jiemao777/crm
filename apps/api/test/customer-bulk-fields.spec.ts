import { expect, test } from "bun:test";
import { type Db, Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";
import type { AccessService } from "../src/access/access.service";
import { customerBulkFieldInput } from "../src/companies/customer-bulk-fields.contracts";
import { CustomerBulkFieldsService } from "../src/companies/customer-bulk-fields.service";

function fixture(
	options: {
		disabled?: boolean;
		revoked?: boolean;
		missing?: boolean;
		missingType?: boolean;
		missingStage?: boolean;
		history?: boolean;
		historyFailure?: boolean;
		updatedCount?: number;
		transactionError?: Error;
	} = {},
) {
	let writes = 0;
	let update: unknown;
	const history: unknown[] = [];
	let written: Record<string, unknown> = {};
	const tx = {
		$queryRaw: async (parts: TemplateStringsArray, ...values: unknown[]) => {
			const query = parts.join("?");
			if (query.includes("to_regclass")) return [{ available: true }];
			if (query.includes("subjects WHERE")) return [{ id: values[0] }];
			return [{ recycled: false }];
		},
		$executeRaw: async () => 1,
		customerStage: {
			findUnique: async () => (options.missingStage ? null : { id: "stage" }),
		},
		customerBusinessType: {
			findUnique: async () => (options.missingType ? null : { id: "type" }),
		},
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({
				name: "Actor snapshot",
				disabledAt: options.disabled ? new Date() : null,
			}),
		},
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
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						...(options.revoked
							? []
							: [{ resource: "company", action: "update", scope: "own" }]),
					],
				},
			],
		},
		company: {
			findMany: async () =>
				options.missing
					? [{ id: "a" }]
					: ["a", "b"].map((id) =>
							options.history
								? {
										id,
										purchaseIntent:
											written.purchaseIntent ?? (id === "a" ? "LOW" : "HIGH"),
										annualPurchaseBand: written.annualPurchaseBand ?? null,
										customerStarRating: written.customerStarRating ?? null,
										businessType: written.businessTypeId
											? {
													id: written.businessTypeId,
													name: "New type snapshot",
												}
											: { id: "old-type", name: "Old type snapshot" },
										customerStage: written.customerStageId
											? {
													id: written.customerStageId,
													name: "New stage snapshot",
												}
											: { id: "old-stage", name: "Old stage snapshot" },
									}
								: { id },
						),
			updateMany: async (input: unknown) => {
				writes++;
				update = input;
				written = (input as { data: Record<string, unknown> }).data;
				return { count: options.updatedCount ?? 2 };
			},
		},
		customerHistoryEvent: {
			create: async (args: unknown) => {
				history.push(args);
				if (options.historyFailure) throw new Error("history unavailable");
				return { id: "event" };
			},
		},
	};
	const db = {
		...tx,
		user: { findUnique: async () => ({ disabledAt: null }) },
		$transaction: async (
			operation: (database: typeof tx) => Promise<unknown>,
		) => {
			if (options.transactionError) throw options.transactionError;
			return operation(tx);
		},
	} as unknown as Db;
	const access = {
		requestContext: async () => null,
	} as unknown as AccessService;
	return {
		service: new CustomerBulkFieldsService(db, access),
		writes: () => writes,
		update: () => update,
		history: () => history,
	};
}

test("bulk transaction conflicts require a fresh user retry while other failures preserve their outcome", async () => {
	const error = new Prisma.PrismaClientKnownRequestError("write conflict", {
		code: "P2034",
		clientVersion: "7.9.1",
	});
	const scenario = fixture({ transactionError: error });
	const input = {
		companyIds: ["a", "b"],
		field: "customerStarRating" as const,
		value: 4,
	};
	try {
		await scenario.service.apply("actor", input);
		throw new Error("Expected conflict");
	} catch (failure) {
		expect(failure).toBeInstanceOf(ConflictException);
		if (!(failure instanceof ConflictException)) throw failure;
		expect(failure.getStatus()).toBe(409);
		expect(failure.message).toBe("客户已更新，请刷新后重试");
	}
	expect(scenario.writes()).toBe(0);
	expect(scenario.history()).toEqual([]);
	for (const other of [
		new Error("connection outcome unknown"),
		new Prisma.PrismaClientKnownRequestError("transaction expired", {
			code: "P2028",
			clientVersion: "7.9.1",
		}),
	])
		await expect(
			fixture({ transactionError: other }).service.apply("actor", input),
		).rejects.toBe(other);
});

test("bulk history records only changed customers and propagates a history failure", async () => {
	const scenario = fixture({ history: true });
	const input = {
		companyIds: ["a", "b"],
		field: "purchaseIntent" as const,
		value: "HIGH" as const,
	};
	await scenario.service.apply("actor", input);
	expect(scenario.history()).toEqual([
		{
			data: {
				companyId: "a",
				actorId: "actor",
				actorName: "Actor snapshot",
				kind: "COMPANY_EDIT",
				contactId: null,
				changes: [{ field: "purchaseIntent", before: "LOW", after: "HIGH" }],
			},
			select: { id: true },
		},
	]);
	await scenario.service.apply("actor", input);
	expect(scenario.history()).toHaveLength(1);
	await expect(
		fixture({ history: true, historyFailure: true }).service.apply(
			"actor",
			input,
		),
	).rejects.toThrow("history unavailable");
	const moved = fixture({ history: true, updatedCount: 1 });
	await expect(moved.service.apply("actor", input)).rejects.toThrow(
		"客户已更新",
	);
	expect(moved.history()).toHaveLength(0);
});

test("bulk stage, type, star and purchase-band histories use persisted snapshots for every changed customer", async () => {
	const cases = [
		{
			field: "customerStageId" as const,
			value: "stage",
			historyField: "stage",
			before: "Old stage snapshot",
			after: "New stage snapshot",
		},
		{
			field: "businessTypeId" as const,
			value: "type",
			historyField: "businessType",
			before: "Old type snapshot",
			after: "New type snapshot",
		},
		{
			field: "customerStarRating" as const,
			value: 4,
			historyField: "starRating",
			before: null,
			after: "4",
		},
		{
			field: "annualPurchaseBand" as const,
			value: "USD_1K_TO_5K" as const,
			historyField: "annualPurchaseBand",
			before: null,
			after: "USD_1K_TO_5K",
		},
	];
	for (const scenarioCase of cases) {
		const scenario = fixture({ history: true });
		await scenario.service.apply(
			"actor",
			customerBulkFieldInput.parse({
				companyIds: ["a", "b"],
				field: scenarioCase.field,
				value: scenarioCase.value,
			}),
		);
		expect(scenario.history()).toHaveLength(2);
		for (const event of scenario.history())
			expect(event).toHaveProperty("data.changes", [
				{
					field: scenarioCase.historyField,
					before: scenarioCase.before,
					after: scenarioCase.after,
				},
			]);
	}
});

test("bulk purchase intent writes only the explicit field on all selected customers", async () => {
	const scenario = fixture();
	expect(
		await scenario.service.apply("actor", {
			companyIds: ["a", "b"],
			field: "purchaseIntent",
			value: "HIGH",
		}),
	).toEqual({
		companyIds: ["a", "b"],
		field: "purchaseIntent",
		value: "HIGH",
		updated: 2,
	});
	expect(scenario.update()).toEqual({
		where: { id: { in: ["a", "b"] }, poolState: "PRIVATE" },
		data: { purchaseIntent: "HIGH" },
	});
});

test("bulk business type requires an existing type and writes only its association", async () => {
	const scenario = fixture();
	await scenario.service.apply("actor", {
		companyIds: ["a", "b"],
		field: "businessTypeId",
		value: "type",
	});
	expect(scenario.update()).toEqual({
		where: { id: { in: ["a", "b"] }, poolState: "PRIVATE" },
		data: { businessTypeId: "type" },
	});
	for (const options of [
		{ missingType: true },
		{ revoked: true },
		{ missing: true },
		{ disabled: true },
	]) {
		const rejected = fixture(options);
		await expect(
			rejected.service.apply("actor", {
				companyIds: ["a", "b"],
				field: "businessTypeId",
				value: "type",
			}),
		).rejects.toThrow();
		expect(rejected.writes()).toBe(0);
	}
	for (const value of [null, "", " ", 1])
		expect(
			customerBulkFieldInput.safeParse({
				companyIds: ["a"],
				field: "businessTypeId",
				value,
			}).success,
		).toBe(false);
});

test("bulk customer stage requires an existing stage and writes only its association", async () => {
	const scenario = fixture();
	await scenario.service.apply("actor", {
		companyIds: ["a", "b"],
		field: "customerStageId",
		value: "stage",
	});
	expect(scenario.update()).toEqual({
		where: { id: { in: ["a", "b"] }, poolState: "PRIVATE" },
		data: { customerStageId: "stage" },
	});
	for (const options of [
		{ missingStage: true },
		{ revoked: true },
		{ missing: true },
		{ disabled: true },
	]) {
		const rejected = fixture(options);
		await expect(
			rejected.service.apply("actor", {
				companyIds: ["a", "b"],
				field: "customerStageId",
				value: "stage",
			}),
		).rejects.toThrow();
		expect(rejected.writes()).toBe(0);
	}
	for (const value of [null, "", " ", 1])
		expect(
			customerBulkFieldInput.safeParse({
				companyIds: ["a"],
				field: "customerStageId",
				value,
			}).success,
		).toBe(false);
});

test("annual purchasing bands stay separate from purchase intent values", async () => {
	const scenario = fixture();
	await scenario.service.apply("actor", {
		companyIds: ["a", "b"],
		field: "annualPurchaseBand",
		value: "USD_OVER_5M",
	});
	expect(scenario.update()).toEqual({
		where: { id: { in: ["a", "b"] }, poolState: "PRIVATE" },
		data: { annualPurchaseBand: "USD_OVER_5M" },
	});
	expect(
		customerBulkFieldInput.safeParse({
			companyIds: ["a"],
			field: "annualPurchaseBand",
			value: "HIGH",
		}).success,
	).toBe(false);
	expect(
		customerBulkFieldInput.safeParse({
			companyIds: ["a"],
			field: "purchaseIntent",
			value: "USD_OVER_5M",
		}).success,
	).toBe(false);
	expect(
		customerBulkFieldInput.safeParse({
			companyIds: ["a"],
			field: "annualPurchaseBand",
			value: 5000000,
		}).success,
	).toBe(false);
});

test("suspension, revoked update permission or one inaccessible customer prevents any write", async () => {
	for (const options of [
		{ disabled: true },
		{ revoked: true },
		{ missing: true },
	]) {
		const scenario = fixture(options);
		await expect(
			scenario.service.apply("actor", {
				companyIds: ["a", "b"],
				field: "purchaseIntent",
				value: "LOW",
			}),
		).rejects.toThrow();
		expect(scenario.writes()).toBe(0);
	}
});

test("rejects arbitrary fields, owner spoofing, implicit clearing and invalid selections", () => {
	const base = { companyIds: ["a"], field: "purchaseIntent", value: "LOW" };
	for (const input of [
		{ ...base, field: "ownerId" },
		{ ...base, value: null },
		{ ...base, value: "steel" },
		{ ...base, companyIds: [] },
		{ ...base, companyIds: ["a", " a "] },
		{ ...base, userId: "other" },
	])
		expect(customerBulkFieldInput.safeParse(input).success).toBe(false);
});

test("star rating writes only its own field and rejects invalid or coerced values", async () => {
	const scenario = fixture();
	await scenario.service.apply("actor", {
		companyIds: ["a", "b"],
		field: "customerStarRating",
		value: 5,
	});
	expect(scenario.update()).toEqual({
		where: { id: { in: ["a", "b"] }, poolState: "PRIVATE" },
		data: { customerStarRating: 5 },
	});
	for (const value of [0, 6, 1.5, "5", null, "HIGH"])
		expect(
			customerBulkFieldInput.safeParse({
				companyIds: ["a"],
				field: "customerStarRating",
				value,
			}).success,
		).toBe(false);
});
