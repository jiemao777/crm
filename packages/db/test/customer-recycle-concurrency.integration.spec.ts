import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { PrismaPg } from "@prisma/adapter-pg";
import { db } from "../src/client";
import {
	assertCustomerCapacityAvailable,
	CustomerCapacityExceededError,
	customerCapacityUsage,
	lockCustomerCapacityOwners,
} from "../src/customer-capacity";
import {
	CustomerRecycleQualificationDenied,
	requireCustomerRecycleQualification,
} from "../src/customer-recycle-authorization";
import { assertCustomerRestoreCapacity } from "../src/customer-recycle-capacity";
import {
	applyCustomerRecycleTransition,
	CustomerRecycleTransitionConflict,
} from "../src/customer-recycle-transition";
import { customerTaskIsActive } from "../src/customer-task-lifecycle";
import { type Prisma, PrismaClient } from "../src/generated/prisma/client";

test("recycle concurrent requests and failed audit preserve one atomic outcome", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		!isOwnedTestDatabase() &&
		(address.hostname !== "127.0.0.1" ||
			address.port !== "55441" ||
			address.pathname !== "/crm_access_control_20261006")
	)
		throw new Error("Isolated recycle database required");
	const schema = `recycle_concurrency_${randomUUID().replaceAll("-", "")}`;
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
	});
	try {
		await client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			await tx.$executeRawUnsafe(
				"CREATE TABLE company (id TEXT PRIMARY KEY, name TEXT NOT NULL)",
			);
			await tx.$executeRawUnsafe(
				`CREATE TABLE "${schema}"."accessAudit" (LIKE public."accessAudit" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`,
			);
			for (const table of [
				"contact",
				"deal",
				"emailThread",
				"agentTask",
				"accessPolicy",
				"accessRole",
				"accessMember",
				"user",
				"member",
			])
				await tx.$executeRawUnsafe(
					`CREATE TABLE "${schema}"."${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`,
				);
			await tx.$executeRaw`INSERT INTO "accessPolicy" (id,enabled,version,"updatedAt") VALUES ('workspace',false,0,NOW())`;
			await tx.$executeRaw`INSERT INTO "user" (id,name,email,"updatedAt") VALUES ('fixture-actor','Fixture','fixture@example.invalid',NOW())`;
			await tx.$executeRaw`INSERT INTO member (id,"organizationId","userId",role,"createdAt") VALUES ('fixture-member','workspace','fixture-actor','member',NOW())`;
			await tx.$executeRaw`INSERT INTO "accessMember" ("userId","roleIds",version,"updatedAt") VALUES ('fixture-actor',ARRAY['fixture-role'],1,NOW())`;
			await tx.$executeRaw`INSERT INTO "accessRole" (id,name,grants,"updatedAt") VALUES ('fixture-role','Fixture',${JSON.stringify([{ resource: "settings", action: "manage_recycle_bin", scope: "all" }])}::jsonb,NOW())`;
			for (const name of [
				"20261012100000_customer_recycle_entries",
				"20261012110000_customer_recycle_transitions",
			]) {
				const sql = await readFile(
					new URL(
						`../prisma/migrations/${name}/migration.sql`,
						import.meta.url,
					),
					"utf8",
				);
				for (const statement of sql.split(";").filter((value) => value.trim()))
					await tx.$executeRawUnsafe(statement);
			}
			await tx.$executeRawUnsafe(
				"INSERT INTO company VALUES ('same','same'),('race','race'),('rollback','rollback')",
			);
		});
		const authorizeFixture = (tx: Prisma.TransactionClient) =>
			requireCustomerRecycleQualification(tx, "fixture-actor");
		await client.$executeRawUnsafe(
			`INSERT INTO "${schema}".company VALUES ('enqueue-race','enqueue-race')`,
		);
		let releaseQueue!: () => void;
		const queuePause = new Promise<void>((resolve) => {
			releaseQueue = resolve;
		});
		let queueReady!: () => void;
		const queueStarted = new Promise<void>((resolve) => {
			queueReady = resolve;
		});
		const queued = client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			expect(
				await customerTaskIsActive(tx, { companyId: "enqueue-race" }, true),
			).toBe(true);
			queueReady();
			await queuePause;
			return tx.agentTask.create({
				data: {
					id: "enqueue-race-task",
					companyId: "enqueue-race",
					kind: "fixture",
					reason: "fixture",
					dueAt: new Date(),
				},
			});
		});
		await queueStarted;
		let recyclePid = 0;
		let recycleReady!: () => void;
		const recycleStarted = new Promise<void>((resolve) => {
			recycleReady = resolve;
		});
		const recycling = client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			const [connection] = await tx.$queryRaw<
				Array<{ pid: number }>
			>`SELECT pg_backend_pid() AS pid`;
			if (!connection) throw new Error("Recycle connection required");
			recyclePid = connection.pid;
			recycleReady();
			return applyCustomerRecycleTransition(
				tx,
				{
					actorId: "fixture-actor",
					companyId: "enqueue-race",
					requestId: randomUUID(),
					operation: "RECYCLE",
					expectedVersion: 1,
				},
				async () => {},
			);
		});
		try {
			await recycleStarted;
			let blocked = false;
			for (let attempt = 0; attempt < 50; attempt++) {
				const [row] = await db.$queryRaw<
					Array<{ count: bigint }>
				>`SELECT count(*) FROM pg_locks WHERE pid=${recyclePid} AND NOT granted`;
				if ((row?.count ?? 0n) > 0n) {
					blocked = true;
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 10));
			}
			expect(blocked).toBe(true);
		} finally {
			releaseQueue();
			await queued;
			await recycling;
		}
		expect(
			await client.agentTask.findUnique({
				where: { id: "enqueue-race-task" },
				select: { outcome: true },
			}),
		).toEqual({ outcome: "Cancelled: customer recycled." });
		expect(
			await client.$transaction(async (tx) => {
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				return customerTaskIsActive(tx, { companyId: "enqueue-race" }, true);
			}),
		).toBe(false);
		expect(
			await client.$transaction(async (tx) => {
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				return authorizeFixture(tx);
			}),
		).toEqual({ policyVersion: 0, memberVersion: 1 });
		await client.$executeRawUnsafe(
			`INSERT INTO "${schema}".company VALUES ('revoked','revoked')`,
		);
		let releaseRevocation!: () => void;
		const revocationWait = new Promise<void>((resolve) => {
			releaseRevocation = resolve;
		});
		let revocationReady!: () => void;
		const ready = new Promise<void>((resolve) => {
			revocationReady = resolve;
		});
		const revocation = client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id='workspace' FOR UPDATE`;
			revocationReady();
			await revocationWait;
			await tx.accessRole.updateMany({
				where: { id: "fixture-role" },
				data: { grants: [] },
			});
			await tx.accessPolicy.updateMany({
				where: { id: "workspace" },
				data: { version: { increment: 1 } },
			});
		});
		await ready;
		let waitingPid!: number;
		let waitingReady!: () => void;
		const waiting = new Promise<void>((resolve) => {
			waitingReady = resolve;
		});
		const pending = Promise.allSettled([
			client.$transaction(async (tx) => {
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				const [connection] = await tx.$queryRaw<
					Array<{ pid: number }>
				>`SELECT pg_backend_pid() AS pid`;
				waitingPid = connection!.pid;
				waitingReady();
				return applyCustomerRecycleTransition(
					tx,
					{
						actorId: "fixture-actor",
						companyId: "revoked",
						requestId: randomUUID(),
						operation: "RECYCLE",
						expectedVersion: 1,
					},
					async (transaction) => {
						await authorizeFixture(transaction);
					},
				);
			}),
		]);
		try {
			await waiting;
			let blocked = false;
			for (let attempt = 0; attempt < 50; attempt++) {
				const [row] = await db.$queryRaw<
					Array<{ count: bigint }>
				>`SELECT count(*) FROM pg_locks WHERE pid=${waitingPid} AND NOT granted`;
				if (row!.count > 0n) {
					blocked = true;
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 10));
			}
			expect(blocked).toBe(true);
		} finally {
			releaseRevocation();
			await revocation;
		}
		const [revoked] = await pending;
		expect(
			revoked?.status === "rejected" ? revoked.reason : null,
		).toBeInstanceOf(CustomerRecycleQualificationDenied);
		expect(
			await client.customerRecycleEntry.count({
				where: { companyId: "revoked" },
			}),
		).toBe(0);
		expect(
			await client.customerRecycleState.count({
				where: { companyId: "revoked" },
			}),
		).toBe(0);
		expect(
			await client.customerRecycleReceipt.count({
				where: { companyId: "revoked" },
			}),
		).toBe(0);
		expect(
			await client.accessAudit.count({ where: { targetId: "revoked" } }),
		).toBe(0);
		const barrier = () => {
			let arrived = 0;
			let release!: () => void;
			const waiting = new Promise<void>((resolve) => {
				release = resolve;
			});
			return async () => {
				if (++arrived === 2) release();
				await waiting;
			};
		};
		const same = {
			actorId: "fixture-actor",
			companyId: "same",
			requestId: randomUUID(),
			operation: "RECYCLE" as const,
			expectedVersion: 1,
		};
		const waitSame = barrier();
		const connections: number[] = [];
		const authorizeSame = async (tx: Prisma.TransactionClient) => {
			const [connection] = await tx.$queryRaw<
				Array<{ pid: number }>
			>`SELECT pg_backend_pid() AS pid`;
			connections.push(connection!.pid);
			await waitSame();
		};
		const sameResults = await Promise.allSettled(
			[0, 1].map(() =>
				client.$transaction(async (tx) => {
					await authorizeSame(tx);
					return applyCustomerRecycleTransition(tx, same, async () => {});
				}),
			),
		);
		expect(
			sameResults.map((result) =>
				result.status === "rejected"
					? `${result.status}:${result.reason?.code ?? result.reason?.name}`
					: result.status,
			),
		).toEqual(["fulfilled", "fulfilled"]);
		if (
			sameResults[0]?.status === "fulfilled" &&
			sameResults[1]?.status === "fulfilled"
		)
			expect(sameResults[0].value).toEqual(sameResults[1].value);
		expect(new Set(connections).size).toBe(2);
		expect(
			await client.customerRecycleReceipt.count({
				where: { companyId: "same" },
			}),
		).toBe(1);
		expect(
			await client.accessAudit.count({ where: { targetId: "same" } }),
		).toBe(1);
		const authorizeRace = barrier();
		const raced = await Promise.allSettled(
			[0, 1].map(() =>
				client.$transaction((tx) =>
					applyCustomerRecycleTransition(
						tx,
						{ ...same, companyId: "race", requestId: randomUUID() },
						authorizeRace,
					),
				),
			),
		);
		expect(
			raced.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		const rejected = raced.find((result) => result.status === "rejected");
		expect(
			rejected?.status === "rejected" ? rejected.reason : null,
		).toBeInstanceOf(CustomerRecycleTransitionConflict);
		expect(
			await client.customerRecycleReceipt.count({
				where: { companyId: "race" },
			}),
		).toBe(1);
		expect(
			await client.accessAudit.count({ where: { targetId: "race" } }),
		).toBe(1);
		await client.$executeRawUnsafe(
			`INSERT INTO "${schema}".company VALUES ('intent-a','intent-a'),('intent-b','intent-b')`,
		);
		const sharedRequest = randomUUID();
		const intentBarrier = barrier();
		const reused = await Promise.allSettled(
			["intent-a", "intent-b"].map((companyId) =>
				client.$transaction(async (tx) => {
					await intentBarrier();
					return applyCustomerRecycleTransition(
						tx,
						{ ...same, requestId: sharedRequest, companyId },
						async () => {},
					);
				}),
			),
		);
		expect(
			reused.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		const conflictingIntent = reused.find(
			(result) => result.status === "rejected",
		);
		expect(
			conflictingIntent?.status === "rejected"
				? conflictingIntent.reason
				: null,
		).toBeInstanceOf(CustomerRecycleTransitionConflict);
		const intentFilter = { companyId: { in: ["intent-a", "intent-b"] } };
		expect(
			await client.customerRecycleEntry.count({ where: intentFilter }),
		).toBe(1);
		expect(
			await client.customerRecycleState.count({ where: intentFilter }),
		).toBe(1);
		expect(
			await client.customerRecycleReceipt.count({ where: intentFilter }),
		).toBe(1);
		expect(
			await client.accessAudit.count({
				where: { targetId: { in: ["intent-a", "intent-b"] } },
			}),
		).toBe(1);
		await client.$executeRawUnsafe(
			`ALTER TABLE "${schema}"."accessAudit" ADD CONSTRAINT reject_fixture_audit CHECK ("targetId" <> 'rollback')`,
		);
		let failure: unknown;
		await client.agentTask.create({
			data: {
				id: "rollback-task",
				companyId: "rollback",
				kind: "fixture",
				reason: "fixture",
				dueAt: new Date(),
			},
		});
		try {
			await client.$transaction((tx) =>
				applyCustomerRecycleTransition(
					tx,
					{ ...same, companyId: "rollback", requestId: randomUUID() },
					async () => {},
				),
			);
		} catch (error) {
			failure = error;
		}
		expect(String(failure)).toContain("reject_fixture_audit");
		expect(
			await client.agentTask.findUnique({
				where: { id: "rollback-task" },
				select: { finishedAt: true, outcome: true },
			}),
		).toEqual({ finishedAt: null, outcome: null });
		expect(
			await client.customerRecycleState.count({
				where: { companyId: "rollback" },
			}),
		).toBe(0);
		expect(
			await client.customerRecycleEntry.count({
				where: { companyId: "rollback" },
			}),
		).toBe(0);
		expect(
			await client.customerRecycleReceipt.count({
				where: { companyId: "rollback" },
			}),
		).toBe(0);
		expect(
			await client.accessAudit.count({ where: { targetId: "rollback" } }),
		).toBe(0);
		await client.$executeRawUnsafe(
			`INSERT INTO "${schema}".company VALUES ('receipt-failure','receipt-failure')`,
		);
		await client.$executeRawUnsafe(
			`ALTER TABLE "${schema}"."customerRecycleReceipt" ADD CONSTRAINT reject_fixture_receipt CHECK ("companyId" <> 'receipt-failure')`,
		);
		let receiptFailure: unknown;
		try {
			await client.$transaction((tx) =>
				applyCustomerRecycleTransition(
					tx,
					{ ...same, companyId: "receipt-failure", requestId: randomUUID() },
					async () => {},
				),
			);
		} catch (error) {
			receiptFailure = error;
		}
		expect(String(receiptFailure)).toContain("reject_fixture_receipt");
		expect(
			await client.customerRecycleState.count({
				where: { companyId: "receipt-failure" },
			}),
		).toBe(0);
		expect(
			await client.customerRecycleEntry.count({
				where: { companyId: "receipt-failure" },
			}),
		).toBe(0);
		expect(
			await client.customerRecycleReceipt.count({
				where: { companyId: "receipt-failure" },
			}),
		).toBe(0);
		expect(
			await client.accessAudit.count({
				where: { targetId: "receipt-failure" },
			}),
		).toBe(0);
		await client.$executeRawUnsafe(
			`ALTER TABLE "${schema}".company ADD COLUMN "ownerId" TEXT, ADD COLUMN "poolState" TEXT NOT NULL DEFAULT 'PRIVATE'`,
		);
		await client.$executeRawUnsafe(
			`CREATE TABLE "${schema}"."customerCapacityLimit" (LIKE public."customerCapacityLimit" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`,
		);
		await client.$executeRawUnsafe(
			`INSERT INTO "${schema}".company (id,name,"ownerId") VALUES ('holding','holding','fixture-holder'),('restore-a','restore-a','fixture-holder'),('restore-b','restore-b','fixture-holder')`,
		);
		await client.$executeRawUnsafe(
			`CREATE TABLE "${schema}"."customerFollower" (LIKE public."customerFollower" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`,
		);
		await client.customerCapacityLimit.create({
			data: { userId: "fixture-holder", quantity: 1 },
		});
		for (const companyId of ["restore-a", "restore-b"]) {
			await client.customerRecycleEntry.create({
				data: { companyId, deletedById: "fixture-actor", version: 2 },
			});
			await client.customerRecycleState.create({
				data: { companyId, version: 2 },
			});
		}
		await client.customerCapacityLimit.update({
			where: { userId: "fixture-holder" },
			data: { quantity: 2 },
		});
		await client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			await assertCustomerCapacityAvailable(tx, "fixture-holder");
			expect(await customerCapacityUsage(tx, ["fixture-holder"])).toEqual([
				{ ownerId: "fixture-holder", count: 1n },
			]);
			expect(await customerCapacityUsage(tx, [])).toEqual([]);
		});
		await expect(
			client.$transaction(async (tx) => {
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				await assertCustomerCapacityAvailable(tx, "fixture-holder", 1, {
					excludeRecycled: false,
				});
			}),
		).rejects.toBeInstanceOf(CustomerCapacityExceededError);
		await client.customerCapacityLimit.update({
			where: { userId: "fixture-holder" },
			data: { quantity: 1 },
		});
		await client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
			await tx.$executeRawUnsafe(
				`ALTER TABLE "${schema}"."customerRecycleEntry" RENAME TO "recycleLegacyFixture"`,
			);
			try {
				expect(await customerCapacityUsage(tx, ["fixture-holder"])).toEqual([
					{ ownerId: "fixture-holder", count: 3n },
				]);
				await expect(
					assertCustomerCapacityAvailable(tx, "fixture-holder"),
				).rejects.toBeInstanceOf(CustomerCapacityExceededError);
			} finally {
				await tx.$executeRawUnsafe(
					`ALTER TABLE "${schema}"."recycleLegacyFixture" RENAME TO "customerRecycleEntry"`,
				);
			}
		});
		const ownerLockBarrier = barrier();
		const ownerLockResults = await Promise.allSettled(
			[
				["fixture-holder", "fixture-second"],
				["fixture-second", "fixture-holder", "fixture-second"],
			].map((ownerIds) =>
				client.$transaction(async (tx) => {
					await ownerLockBarrier();
					await lockCustomerCapacityOwners(tx, ownerIds);
					return true;
				}),
			),
		);
		expect(
			ownerLockResults.filter((result) => result.status === "fulfilled"),
		).toHaveLength(2);
		const restoreInputs = ["restore-a", "restore-b"].map((companyId) => ({
			...same,
			companyId,
			requestId: randomUUID(),
			operation: "RESTORE" as const,
			expectedVersion: 2,
		}));
		const restoreAttempt = async (
			input: (typeof restoreInputs)[number],
			start: () => Promise<void> = async () => {},
		) =>
			client.$transaction(async (tx) => {
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				await start();
				return applyCustomerRecycleTransition(
					tx,
					input,
					async () => {},
					async (transaction, command) => {
						await assertCustomerRestoreCapacity(transaction, command.companyId);
					},
				);
			});
		let capacityError: unknown;
		try {
			await restoreAttempt(restoreInputs[0]!);
		} catch (error) {
			capacityError = error;
		}
		expect(capacityError).toBeInstanceOf(CustomerCapacityExceededError);
		expect(
			await client.customerRecycleState.findUnique({
				where: { companyId: "restore-a" },
				select: { version: true },
			}),
		).toEqual({ version: 2 });
		await client.$executeRawUnsafe(
			`UPDATE "${schema}".company SET "poolState"='PUBLIC' WHERE id='holding'`,
		);
		const createRestoreBarrier = barrier();
		const createRestoreRace = await Promise.allSettled([
			restoreAttempt(restoreInputs[0]!, createRestoreBarrier),
			client.$transaction(async (tx) => {
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				await createRestoreBarrier();
				await assertCustomerCapacityAvailable(tx, "fixture-holder");
				await tx.$executeRaw`INSERT INTO company (id,name,"ownerId","poolState") VALUES ('capacity-new','Capacity new','fixture-holder','PRIVATE')`;
			}),
		]);
		expect(
			createRestoreRace.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		const raceFailure = createRestoreRace.find(
			(result) => result.status === "rejected",
		);
		expect(
			raceFailure?.status === "rejected" ? raceFailure.reason : null,
		).toBeInstanceOf(CustomerCapacityExceededError);
		await client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			expect(await customerCapacityUsage(tx, ["fixture-holder"])).toEqual([
				{ ownerId: "fixture-holder", count: 1n },
			]);
		});
		if (createRestoreRace[0]?.status === "fulfilled") {
			await client.customerRecycleEntry.create({
				data: {
					companyId: "restore-a",
					deletedById: "fixture-actor",
					version: 4,
				},
			});
			await client.customerRecycleState.update({
				where: { companyId: "restore-a" },
				data: { version: 4 },
			});
			await client.customerRecycleReceipt.deleteMany({
				where: { companyId: "restore-a" },
			});
			await client.accessAudit.deleteMany({ where: { targetId: "restore-a" } });
			restoreInputs[0]!.expectedVersion = 4;
		} else {
			await client.$executeRawUnsafe(
				`UPDATE "${schema}".company SET "poolState"='PUBLIC' WHERE id='capacity-new'`,
			);
		}
		const restoreBarrier = barrier();
		const restorations = await Promise.allSettled(
			restoreInputs.map((input) => restoreAttempt(input, restoreBarrier)),
		);
		expect(
			restorations.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		const capacityRejected = restorations.find(
			(result) => result.status === "rejected",
		);
		expect(
			capacityRejected?.status === "rejected" ? capacityRejected.reason : null,
		).toBeInstanceOf(CustomerCapacityExceededError);
		expect(
			await client.customerRecycleEntry.count({
				where: { companyId: { in: ["restore-a", "restore-b"] } },
			}),
		).toBe(1);
		expect(
			await client.customerRecycleReceipt.count({
				where: { companyId: { in: ["restore-a", "restore-b"] } },
			}),
		).toBe(1);
		expect(
			await client.accessAudit.count({
				where: { targetId: { in: ["restore-a", "restore-b"] } },
			}),
		).toBe(1);
		const winning = restorations.findIndex(
			(result) => result.status === "fulfilled",
		);
		expect((await restoreAttempt(restoreInputs[winning]!)).resultVersion).toBe(
			restoreInputs[winning]!.expectedVersion + 1,
		);
	} finally {
		await client.$disconnect();
		await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
		expect(
			await db.$queryRaw<
				Array<{ count: bigint }>
			>`SELECT count(*) FROM pg_namespace WHERE nspname=${schema}`,
		).toEqual([{ count: 0n }]);
		await db.$disconnect();
	}
}, 15000);
