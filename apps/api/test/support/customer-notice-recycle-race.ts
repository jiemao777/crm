import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { type Db, type Prisma } from "@crm/db";
import { CustomerRecycleService } from "../../src/companies/customer-recycle.service";
import { CustomerScheduleNoticesService } from "../../src/companies/customer-schedule-notices.service";

export async function verifyCustomerNoticeRecycleRace(
	database: Db,
	client: Db,
	actorId: string,
	now: Date,
) {
	const before = await client.accessAudit.findMany({ select: { id: true } });
	for (const operation of ["read", "desktop"] as const) {
		const companyId = `notice-race-${randomUUID()}`;
		const noticeId = `notice-race-${randomUUID()}`;
		await client.company.create({
			data: { id: companyId, name: "Notice race", ownerId: actorId },
		});
		const schedule = await client.customerSchedule.create({
			data: {
				companyId,
				title: "Notice race",
				createdById: actorId,
				requestId: randomUUID(),
				inputHash: "fixture",
				timezone: "Asia/Shanghai",
				startsAt: now,
				endsAt: new Date(now.getTime() + 3600000),
				participants: { create: { userId: actorId } },
			},
		});
		await client.customerScheduleReminderNotice.create({
			data: {
				id: noticeId,
				scheduleId: schedule.id,
				scheduleVersion: schedule.version,
				recipientId: actorId,
				occurrenceStartsAt: now,
				reminderAt: now,
			},
		});
		const ready = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const recycleStarted = Promise.withResolvers<number>();
		const wrap = (
			intercept: (tx: Prisma.TransactionClient) => Prisma.TransactionClient,
		) =>
			({
				$transaction: (
					run: (tx: Prisma.TransactionClient) => Promise<unknown>,
					options: object,
				) => database.$transaction((tx) => run(intercept(tx)), options),
			}) as unknown as Db;
		const paused = wrap(
			(tx) =>
				new Proxy(tx, {
					get(target, property) {
						if (property !== "customerScheduleReminderNotice")
							return Reflect.get(target, property);
						return new Proxy(target.customerScheduleReminderNotice, {
							get(delegate, method) {
								if (method !== "updateMany")
									return Reflect.get(delegate, method);
								return async (
									...args: Parameters<typeof delegate.updateMany>
								) => {
									ready.resolve();
									await release.promise;
									return delegate.updateMany(...args);
								};
							},
						});
					},
				}),
		);
		const recycleDatabase = wrap(
			(tx) =>
				new Proxy(tx, {
					get(target, property) {
						if (property !== "$executeRaw")
							return Reflect.get(target, property);
						return async (...args: Parameters<typeof target.$executeRaw>) => {
							const [connection] = await target.$queryRaw<
								Array<{ pid: number }>
							>`SELECT pg_backend_pid() AS pid`;
							if (connection) recycleStarted.resolve(connection.pid);
							return target.$executeRaw(...args);
						};
					},
				}),
		);
		const notices = new CustomerScheduleNoticesService(paused);
		const writing =
			operation === "read"
				? notices.markRead(actorId, { id: noticeId }, now)
				: notices.acknowledgeDesktop(actorId, { ids: [noticeId] }, now);
		let recycling: Promise<unknown> | undefined;
		try {
			await ready.promise;
			recycling = new CustomerRecycleService(recycleDatabase).transition(
				actorId,
				"RECYCLE",
				{ companyId, requestId: randomUUID(), expectedVersion: 1 },
			);
			const pid = await recycleStarted.promise;
			let blocked = false;
			for (let attempt = 0; attempt < 100; attempt++) {
				const [row] = await client.$queryRaw<
					Array<{ blocked: boolean }>
				>`SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid=${pid} AND NOT granted) AS blocked`;
				if (row?.blocked) {
					blocked = true;
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 10));
			}
			expect(blocked).toBe(true);
		} finally {
			release.resolve();
			await writing;
			if (recycling) await recycling;
		}
		const saved = await client.customerScheduleReminderNotice.findUniqueOrThrow(
			{ where: { id: noticeId } },
		);
		expect(
			operation === "read" ? saved.readAt : saved.desktopDeliveredAt,
		).toEqual(now);
		expect(
			await client.customerRecycleEntry.findUnique({ where: { companyId } }),
		).not.toBeNull();
		const normal = new CustomerScheduleNoticesService(database);
		await expect(
			normal.markRead(actorId, { id: noticeId }, now),
		).rejects.toMatchObject({ status: 404 });
		expect(
			await normal.acknowledgeDesktop(actorId, { ids: [noticeId] }, now),
		).toEqual({ acknowledged: 0 });
		await client.customerScheduleReminderNotice.deleteMany({
			where: { scheduleId: schedule.id },
		});
		await client.customerScheduleParticipant.deleteMany({
			where: { scheduleId: schedule.id },
		});
		await client.customerSchedule.delete({ where: { id: schedule.id } });
		await client.customerRecycleEntry.deleteMany({ where: { companyId } });
		await client.customerRecycleState.deleteMany({ where: { companyId } });
		await client.customerRecycleReceipt.deleteMany({ where: { companyId } });
		await client.company.delete({ where: { id: companyId } });
	}
	await client.accessAudit.deleteMany({
		where: { id: { notIn: before.map((row) => row.id) } },
	});
}
