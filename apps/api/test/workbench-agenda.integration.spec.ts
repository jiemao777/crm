import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CustomerScheduleNoticesService } from "../src/companies/customer-schedule-notices.service";
import { CustomerScheduleReminderGenerationService } from "../src/companies/customer-schedule-reminder-generation.service";
import { CustomerSchedulesService } from "../src/companies/customer-schedules.service";
import { WorkbenchSchedulesService } from "../src/dashboard/workbench-schedules.service";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(target.hostname !== "127.0.0.1" ||
		!/^\/crm_workbench_agenda_test_[a-z0-9_]+$/.test(target.pathname))
)
	throw Error("Use an isolated local workbench agenda test database");
const owner = randomUUID(),
	guest = randomUUID(),
	outsider = randomUUID(),
	companyId = randomUUID();
const users = [owner, guest, outsider];
const scoped = accessDatabase(db);
const access = new AccessService(scoped);
const calendar = new WorkbenchSchedulesService(scoped);
const schedules = new CustomerSchedulesService(scoped);
const notices = new CustomerScheduleNoticesService(scoped);
async function request<T>(
	user: string,
	path: string,
	write: boolean,
	fn: () => Promise<T>,
) {
	const ctx = await access.requestContext(user, path, write);
	return withAccess(ctx, fn);
}
beforeAll(async () => {
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		update: {},
		create: {
			id: WORKSPACE_ID,
			name: "Calendar test",
			slug: "calendar-test",
			createdAt: new Date(),
		},
	});
	for (const id of users) {
		await db.user.create({
			data: { id, email: `${id}@example.test`, name: id },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "admin",
				createdAt: new Date(),
			},
		});
	}
	await db.company.create({
		data: {
			id: companyId,
			name: "Calendar test customer",
			ownerId: owner,
			poolState: "PRIVATE",
		},
	});
});
afterAll(async () => {
	await db.customerSchedule.deleteMany({ where: { createdById: owner } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.company.deleteMany({ where: { id: companyId } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.$disconnect();
});
test("workbench reminder display persists per account and rejects stale saves", async () => {
	const values = { hidden: ["dueMail" as const], version: 0 };
	const save = () =>
		request(owner, "dashboard.saveReminderPreferences", true, () =>
			calendar.savePreferences(owner, values),
		);
	expect(await save()).toEqual({ ...values, version: 1 });
	expect(
		await request(owner, "dashboard.reminderPreferences", false, () =>
			calendar.preferences(owner),
		),
	).toEqual({ ...values, version: 1 });
	expect(await calendar.preferences(outsider)).toEqual({
		hidden: [],
		version: 0,
	});
	await expect(save()).rejects.toThrow();
	expect(
		await calendar.savePreferences(owner, { hidden: [], version: 1 }),
	).toEqual({ hidden: [], version: 2 });
});
test("personal and customer-linked schedules, recurrence and participant reminders", async () => {
	const now = Date.now(),
		start = new Date(now + 300000),
		end = new Date(now + 3600000);
	const from = new Date(now - 86400000).toISOString().slice(0, 10);
	const to = new Date(now + 4 * 86400000).toISOString().slice(0, 10);
	const base = {
		requestId: randomUUID(),
		title: "Personal test",
		startsAt: start.toISOString(),
		endsAt: end.toISOString(),
		description: null,
		isAllDay: false,
		timezone: "UTC",
		participantIds: [owner, guest],
		reminders: [{ kind: "BEFORE_START" as const, minutes: 0 }],
	};
	const create = () =>
		request(owner, "companies.createSchedule", true, () =>
			schedules.create(owner, base),
		);
	const event = await create();
	expect(await create()).toEqual(event);
	const linked = await schedules.create(owner, {
		...base,
		requestId: randomUUID(),
		companyId,
		title: "Customer test",
		participantIds: [owner],
		reminders: [],
	});
	const daily = await schedules.create(owner, {
		...base,
		requestId: randomUUID(),
		title: "All day",
		startsAt: `${from}T00:00:00Z`,
		endsAt: new Date(Date.parse(from) + 86400000).toISOString(),
		isAllDay: true,
		recurrence: { unit: "DAY", interval: 1, until: null },
		reminders: [],
	});
	await db.customerSchedule.update({
		where: { id: daily.id },
		data: { excludedOccurrences: [1] },
	});
	const agenda = (id: string) =>
		request(id, "dashboard.agenda", false, () =>
			calendar.agenda(id, { from, to, timeZone: "America/Los_Angeles" }),
		);
	const mine = await agenda(owner);
	expect(mine.find((row) => row.id === event.id)?.company).toBeNull();
	expect(mine.find((row) => row.id === linked.id)?.company?.id).toBe(companyId);
	expect(mine.filter((row) => row.id === daily.id)).toHaveLength(4);
	const guests = await agenda(guest);
	expect(guests.some((row) => row.id === event.id)).toBe(true);
	expect(guests.some((row) => row.id === linked.id)).toBe(false);
	expect(await agenda(outsider)).toHaveLength(0);
	const due = new Date(start.getTime() + 1000);
	const generator = new CustomerScheduleReminderGenerationService(scoped);
	expect((await generator.generate(event.id, due)).created).toBe(2);
	expect((await notices.list(outsider, {}, due)).rows).toHaveLength(0);
	const inbox = await notices.list(owner, {}, due);
	expect(inbox.rows[0]?.company).toBeNull();
	expect(inbox.rows[0]?.scheduleId).toBe(event.id);
	await notices.markRead(owner, { id: inbox.rows[0]!.id }, due);
	expect((await notices.list(owner, {}, due)).rows).toHaveLength(0);
	expect((await notices.list(guest, {}, due)).rows).toHaveLength(1);
});
