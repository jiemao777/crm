import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { assertAgentWrite, taskAccessAllowed } from "../agent/lib/access";
import { recordFact, writeBrief } from "../agent/lib/facts";
import { persistPortrait } from "../agent/lib/portrait";
import { requireIsolatedTaskDatabase } from "./support/isolated-task-database";

test("persisted task actors cannot be bypassed by omitted session identity", async () => {
	requireIsolatedTaskDatabase();
	const id = `task-actor-${randomUUID()}`;
	const userId = `task-user-${randomUUID()}`;
	try {
		await db.user.create({
			data: { id: userId, name: "Fixture", email: `${userId}@example.invalid` },
		});
		await db.agentTask.create({
			data: {
				id,
				userId,
				kind: "fixture-actor-access",
				reason: "isolated fixture",
				dueAt: new Date(),
			},
		});
		expect(await taskAccessAllowed({ id, userId: null })).toBe(false);
		await expect(
			assertAgentWrite(
				{
					auth: {
						current: { principalType: "service", attributes: { taskId: id } },
					},
				},
				{},
			),
		).rejects.toThrow("当前用户已失去此记录的操作权限");
	} finally {
		await db.agentTask.deleteMany({ where: { id } });
		await db.user.deleteMany({ where: { id: userId } });
		expect(await db.agentTask.count({ where: { id } })).toBe(0);
		expect(await db.user.count({ where: { id: userId } })).toBe(0);
	}
});

test("cancelled system tasks cannot bypass the terminal task check", async () => {
	requireIsolatedTaskDatabase();
	const id = `cancelled-task-${randomUUID()}`;
	const contactId = `cancelled-contact-${randomUUID()}`;
	try {
		await db.agentTask.create({
			data: {
				id,
				kind: "fixture-cancelled-access",
				reason: "isolated fixture",
				dueAt: new Date(),
				userId: null,
			},
		});
		expect(await taskAccessAllowed({ id, userId: null })).toBe(true);
		const session = {
			auth: {
				current: { principalType: "service", attributes: { taskId: id } },
			},
		};
		await assertAgentWrite(session, {});
		await db.contact.create({ data: { id: contactId, firstName: "Fixture" } });
		expect(
			await persistPortrait({
				contactId,
				imageUrl: "https://example.invalid/first.png",
				previousImageUrl: null,
				taskId: id,
			}),
		).toMatchObject({ stored: true });
		expect(
			await persistPortrait({
				contactId,
				imageUrl: "https://example.invalid/stale.png",
				previousImageUrl: null,
				taskId: id,
			}),
		).toMatchObject({
			stored: false,
			imageUrl: "https://example.invalid/first.png",
		});
		let release!: () => void;
		const pause = new Promise<void>((resolve) => {
			release = resolve;
		});
		let cancellationReady!: () => void;
		const cancellationStarted = new Promise<void>((resolve) => {
			cancellationReady = resolve;
		});
		const cancellation = db.$transaction(async (tx) => {
			await tx.agentTask.update({
				where: { id },
				data: {
					finishedAt: new Date(),
					outcome: "Cancelled: customer recycled.",
				},
			});
			cancellationReady();
			await pause;
		});
		await cancellationStarted;
		let writerPid!: number;
		let writerReady!: () => void;
		const writerStarted = new Promise<void>((resolve) => {
			writerReady = resolve;
		});
		const writing = Promise.allSettled([
			recordFact(
				{
					contactId,
					field: "title",
					value: "Fixture title",
					evidence: [
						{ kind: "profile.email-match", detail: "Isolated fixture" },
					],
					method: "fixture",
				},
				async (tx) => {
					const [connection] = await tx.$queryRaw<
						Array<{ pid: number }>
					>`SELECT pg_backend_pid() AS pid`;
					if (!connection) throw new Error("Writer connection required");
					writerPid = connection.pid;
					writerReady();
					await assertAgentWrite(session, { contactId }, tx);
				},
			),
		]);
		try {
			await writerStarted;
			let blocked = false;
			for (let attempt = 0; attempt < 50; attempt++) {
				const [row] = await db.$queryRaw<
					Array<{ count: bigint }>
				>`SELECT count(*) FROM pg_locks WHERE pid=${writerPid} AND NOT granted`;
				if ((row?.count ?? 0n) > 0n) {
					blocked = true;
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 10));
			}
			expect(blocked).toBe(true);
		} finally {
			release();
			await cancellation;
		}
		const [writeResult] = await writing;
		await expect(
			persistPortrait({
				contactId,
				imageUrl: "https://example.invalid/cancelled.png",
				previousImageUrl: "https://example.invalid/first.png",
				taskId: id,
			}),
		).rejects.toThrow("当前用户已失去此记录的操作权限");
		expect(
			await db.contact.findUnique({
				where: { id: contactId },
				select: { imageUrl: true },
			}),
		).toEqual({ imageUrl: "https://example.invalid/first.png" });
		expect(
			writeResult?.status === "rejected" ? String(writeResult.reason) : null,
		).toContain("当前用户已失去此记录的操作权限");
		expect(await db.contactFact.count({ where: { contactId } })).toBe(0);
		expect(
			await db.contact.findUnique({
				where: { id: contactId },
				select: { title: true },
			}),
		).toEqual({ title: null });
		expect(await taskAccessAllowed({ id, userId: null })).toBe(false);
		let briefError: unknown;
		try {
			await writeBrief(
				{
					contactId,
					narrative:
						"Isolated customer brief from a cancelled background task.",
					sections: { currentRole: "Fixture role" },
					evidence: [
						{ kind: "profile.email-match", detail: "Isolated fixture" },
					],
				},
				(tx) => assertAgentWrite(session, { contactId }, tx),
			);
		} catch (error) {
			briefError = error;
		}
		expect(String(briefError)).toContain("当前用户已失去此记录的操作权限");
		expect(await db.contactBrief.count({ where: { contactId } })).toBe(0);
		await expect(assertAgentWrite(session, {})).rejects.toThrow(
			"当前用户已失去此记录的操作权限",
		);
		await db.agentTask.delete({ where: { id } });
		expect(await taskAccessAllowed({ id, userId: null })).toBe(false);
		await expect(assertAgentWrite(session, {})).rejects.toThrow(
			"当前用户已失去此记录的操作权限",
		);
	} finally {
		await db.agentTask.deleteMany({ where: { id } });
		await db.contact.deleteMany({ where: { id: contactId } });
		expect(await db.contact.count({ where: { id: contactId } })).toBe(0);
		expect(await db.agentTask.count({ where: { id } })).toBe(0);
		await db.$disconnect();
	}
});

test("a fact write holding the task lock commits before cancellation", async () => {
	requireIsolatedTaskDatabase();
	const id = `write-first-task-${randomUUID()}`;
	const contactId = `write-first-contact-${randomUUID()}`;
	let release!: () => void;
	const pause = new Promise<void>((resolve) => {
		release = resolve;
	});
	try {
		await db.agentTask.create({
			data: {
				id,
				kind: "fixture-write-first",
				reason: "Isolated fixture",
				dueAt: new Date(),
			},
		});
		await db.contact.create({ data: { id: contactId, firstName: "Fixture" } });
		const session = {
			auth: {
				current: { principalType: "service", attributes: { taskId: id } },
			},
		};
		let writerReady!: () => void;
		const writerStarted = new Promise<void>((resolve) => {
			writerReady = resolve;
		});
		const writing = Promise.allSettled([
			recordFact(
				{
					contactId,
					field: "title",
					value: "Write first fixture",
					evidence: [
						{ kind: "profile.email-match", detail: "Isolated fixture" },
					],
					method: "fixture",
				},
				async (tx) => {
					await assertAgentWrite(session, { contactId }, tx);
					writerReady();
					await pause;
				},
			),
		]);
		await writerStarted;
		let cancellationPid!: number;
		let cancellationReady!: () => void;
		const cancellationStarted = new Promise<void>((resolve) => {
			cancellationReady = resolve;
		});
		const cancelling = Promise.allSettled([
			db.$transaction(async (tx) => {
				const [connection] = await tx.$queryRaw<
					Array<{ pid: number }>
				>`SELECT pg_backend_pid() AS pid`;
				if (!connection) throw new Error("Cancellation connection required");
				cancellationPid = connection.pid;
				cancellationReady();
				await tx.agentTask.update({
					where: { id },
					data: {
						finishedAt: new Date(),
						outcome: "Cancelled: customer recycled.",
					},
				});
			}),
		]);
		try {
			await cancellationStarted;
			let blocked = false;
			for (let attempt = 0; attempt < 50; attempt++) {
				const [row] = await db.$queryRaw<
					Array<{ count: bigint }>
				>`SELECT count(*) FROM pg_locks WHERE pid=${cancellationPid} AND NOT granted`;
				if ((row?.count ?? 0n) > 0n) {
					blocked = true;
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 10));
			}
			expect(blocked).toBe(true);
		} finally {
			release();
		}
		const [written] = await writing;
		const [cancelled] = await cancelling;
		expect(
			written?.status === "fulfilled" ? written.value.applied : false,
		).toBe(true);
		expect(cancelled?.status).toBe("fulfilled");
		expect(await db.contactFact.count({ where: { contactId } })).toBe(1);
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: contactId } })).title,
		).toBe("Write first fixture");
		expect(await taskAccessAllowed({ id, userId: null })).toBe(false);
		let lateWriteError: unknown;
		try {
			await recordFact(
				{
					contactId,
					field: "title",
					value: "Late fixture",
					evidence: [
						{ kind: "profile.email-match", detail: "Isolated fixture" },
					],
					method: "fixture",
				},
				(tx) => assertAgentWrite(session, { contactId }, tx),
			);
		} catch (error) {
			lateWriteError = error;
		}
		expect(String(lateWriteError)).toContain("当前用户已失去此记录的操作权限");
		expect(await db.contactFact.count({ where: { contactId } })).toBe(1);
	} finally {
		release();
		await db.agentTask.deleteMany({ where: { id } });
		await db.contact.deleteMany({ where: { id: contactId } });
		expect(await db.agentTask.count({ where: { id } })).toBe(0);
		expect(await db.contact.count({ where: { id: contactId } })).toBe(0);
		await db.$disconnect();
	}
});
