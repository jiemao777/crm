import { expect, test } from "bun:test";
import { scopedDatabase } from "../src/access-database";
import type { Db } from "../src/client";

test("schedule reminders preserve standalone schedules and scope the optional customer", async () => {
	let received: unknown;
	const database = {
		customerScheduleReminderNotice: {
			findMany: async (args: unknown) => {
				received = args;
				return [];
			},
		},
	} as unknown as Db;
	const scope = { recycleEntry: { is: null }, ownerId: "allowed-owner" };
	const guarded = scopedDatabase(database, () => ({
		scopes: { Company: scope },
	}));
	await guarded.customerScheduleReminderNotice.findMany({
		where: { recipientId: "recipient" },
		include: {
			schedule: {
				select: { id: true, company: { select: { id: true, name: true } } },
			},
		},
	});
	expect(received).toEqual({
		where: {
			recipientId: "recipient",
		},
		include: {
			schedule: {
				select: {
					id: true,
					company: {
						select: { id: true, name: true },
						where: { AND: [scope] },
					},
				},
			},
		},
	});
});

test("independent sales order reads keep the optional deal filter on the deal", async () => {
	let received: unknown;
	const database = {
		salesOrder: {
			findUnique: async (args: unknown) => {
				received = args;
				return { id: "independent-order", deal: null };
			},
		},
	} as unknown as Db;
	const company = { poolState: "PRIVATE" };
	const deal = { ownerId: "service-actor" };
	const guarded = scopedDatabase(database, () => ({
		scopes: { Company: company, Deal: deal },
	}));
	const order = await guarded.salesOrder.findUnique({
		where: { id: "independent-order" },
		select: {
			id: true,
			company: { select: { ownerId: true } },
			deal: { select: { ownerId: true } },
		},
	});
	expect(order?.id).toBe("independent-order");
	expect(received).toEqual({
		where: {
			id: "independent-order",
			AND: [{ company: { is: { AND: [company] } } }],
		},
		select: {
			id: true,
			company: { select: { ownerId: true } },
			deal: { select: { ownerId: true }, where: { AND: [deal] } },
		},
	});
});
