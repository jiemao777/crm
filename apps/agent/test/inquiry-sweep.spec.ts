import { expect, spyOn, test } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import * as lifecycle from "@crm/db/customer-task-lifecycle";
import { scheduleInquirySweep } from "../agent/lib/tasks";

test("the nightly sweep skips a recycled customer and continues across page boundaries", async () => {
	const deals = Array.from({ length: 201 }, (_, i) => ({
		id: String(i).padStart(3, "0"),
	}));
	const pages: number[] = [];
	const queued: string[] = [];
	const database = {
		deal: {
			findMany: async ({ where, take }: Prisma.DealFindManyArgs) => {
				const after = typeof where?.id === "object" ? where.id.gt : undefined;
				if (pages.length && after !== "199") throw new Error("Invalid cursor");
				const page = deals
					.filter(({ id }) => typeof after !== "string" || id > after)
					.slice(0, take);
				pages.push(page.length);
				return page;
			},
		},
		$transaction: async (work: (tx: Db) => Promise<unknown>) => work(database),
		$executeRaw: async () => 0,
		agentTask: {
			findFirst: async () => null,
			create: async ({ data }: { data: { dealId: string } }) => {
				queued.push(data.dealId);
				return { id: data.dealId };
			},
		},
	} as unknown as Db;
	const active = spyOn(lifecycle, "customerTaskIsActive").mockImplementation(
		async (_tx, subject, lock) => lock === true && subject.dealId !== "000",
	);
	try {
		await scheduleInquirySweep(database);
		expect(pages).toEqual([200, 1]);
		expect(queued).toEqual(deals.slice(1).map(({ id }) => id));
		pages.length = 0;
		active.mockRejectedValueOnce(new Error("database unavailable"));
		await expect(scheduleInquirySweep(database)).rejects.toThrow(
			"database unavailable",
		);
	} finally {
		active.mockRestore();
	}
});
