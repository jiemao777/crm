import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

export async function verifyCustomerScheduleConstraints(connectionString) {
	const database = new URL(connectionString);
	if (
		database.hostname !== "127.0.0.1" ||
		database.port !== "55441" ||
		database.pathname !== "/crm_access_control_20261006"
	)
		throw new Error("Dedicated schedule database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { Client } = createRequire(require.resolve("@prisma/adapter-pg"))("pg");
	const client = new Client({ connectionString });
	const actor = `schedule-constraint-${randomUUID()}`;
	await client.connect();
	try {
		await client.query(
			'INSERT INTO "user" (id,name,email,"updatedAt") VALUES ($1,$1,$2,NOW())',
			[actor, `${actor}@example.invalid`],
		);
		await client.query(
			'INSERT INTO company (id,name,"updatedAt") VALUES ($1,$1,NOW())',
			[actor],
		);
		await client.query(
			'INSERT INTO "customerSchedule" (id,"companyId","createdById","requestId","inputHash",title,"startsAt","endsAt",timezone,"updatedAt") VALUES ($1,$1,$1,$1,$1,$1,$2,$3,$4,NOW())',
			[actor, "2030-01-01T00:00:00Z", "2030-01-02T00:00:00Z", "UTC"],
		);
		await client.query(
			'INSERT INTO "customerScheduleParticipant" ("scheduleId","userId") VALUES ($1,$1)',
			[actor],
		);
		await assert.rejects(
			client.query(
				'INSERT INTO "customerScheduleParticipant" ("scheduleId","userId") VALUES ($1,$1)',
				[actor],
			),
			{ code: "23505" },
		);
		await assert.rejects(
			client.query(
				'UPDATE "customerSchedule" SET "endsAt"="startsAt" WHERE id=$1',
				[actor],
			),
			{ code: "23514", constraint: "customerSchedule_interval_check" },
		);
		await assert.rejects(
			client.query('UPDATE "customerSchedule" SET "startsAt"=$2 WHERE id=$1', [
				actor,
				"2030-01-01T01:00:00Z",
			]),
			{ code: "23514", constraint: "customerSchedule_all_day_check" },
		);
		const unchanged = await client.query(
			'SELECT "startsAt"::text AS "startsAt" FROM "customerSchedule" WHERE id=$1',
			[actor],
		);
		assert.equal(unchanged.rows[0].startsAt, "2030-01-01 00:00:00");
		for (const recurrence of [
			{ unit: "YEAR", interval: 1 },
			{ unit: "DAY", interval: 1.5 },
		]) {
			await assert.rejects(
				client.query(
					'UPDATE "customerSchedule" SET recurrence=$2::jsonb WHERE id=$1',
					[actor, JSON.stringify(recurrence)],
				),
				{ code: "23514", constraint: "customerSchedule_recurrence_check" },
			);
		}
		const recurrence = { unit: "WEEK", interval: 2, until: "2030-03-01" };
		await client.query(
			'UPDATE "customerSchedule" SET recurrence=$2::jsonb WHERE id=$1',
			[actor, JSON.stringify(recurrence)],
		);
		const stored = await client.query(
			'SELECT recurrence FROM "customerSchedule" WHERE id=$1',
			[actor],
		);
		assert.deepEqual(stored.rows[0].recurrence, recurrence);
		for (const reminders of [
			{ kind: "ALL_DAY" },
			Array.from({ length: 101 }, () => ({})),
		]) {
			await assert.rejects(
				client.query(
					'UPDATE "customerSchedule" SET reminders=$2::jsonb WHERE id=$1',
					[actor, JSON.stringify(reminders)],
				),
				{ code: "23514", constraint: "customerSchedule_reminders_check" },
			);
		}
		const reminders = [{ kind: "ALL_DAY", daysBefore: 1, time: "09:00" }];
		await client.query(
			'UPDATE "customerSchedule" SET reminders=$2::jsonb WHERE id=$1',
			[actor, JSON.stringify(reminders)],
		);
		const storedReminders = await client.query(
			'SELECT reminders FROM "customerSchedule" WHERE id=$1',
			[actor],
		);
		assert.deepEqual(storedReminders.rows[0].reminders, reminders);
	} finally {
		await client.query("DELETE FROM company WHERE id=$1", [actor]);
		await client.query('DELETE FROM "user" WHERE id=$1', [actor]);
		const remaining = await client.query(
			'SELECT COUNT(*)::int AS count FROM "customerScheduleParticipant" WHERE "scheduleId"=$1',
			[actor],
		);
		await client.end();
		assert.equal(remaining.rows[0].count, 0);
	}
}
