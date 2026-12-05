import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { db } from "@crm/db";
import { withTaskKindLock } from "@crm/db/agent-tasks";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";

const prefix = `task-dedup-${crypto.randomUUID()}`;
const firstContact = `${prefix}-a`;
const secondContact = `${prefix}-b`;

function service() {
	const trigger = new AgentTriggerService(db);
	spyOn(trigger as unknown as { poke(): void }, "poke").mockImplementation(
		() => {},
	);
	return trigger;
}

afterEach(async () => {
	await db.agentTask.deleteMany({
		where: { contactId: { startsWith: prefix } },
	});
});

describe("agent task deduplication", () => {
	it("deduplicates concurrent single-task requests across service instances", async () => {
		const first = service();
		const second = service();
		await Promise.all(
			Array.from({ length: 12 }, (_, index) =>
				(index % 2 === 0 ? first : second).contactCreated(
					firstContact,
					"new contact",
				),
			),
		);

		expect(
			await db.agentTask.count({
				where: { contactId: firstContact, kind: "identify" },
			}),
		).toBe(1);
	});

	it("deduplicates overlapping backfills and reports committed counts", async () => {
		const input = {
			kind: "identify",
			reason: "concurrent backfill",
			contactIds: [firstContact, secondContact, firstContact],
		};
		const results = await Promise.all([
			service().backfill(input),
			service().backfill(input),
		]);

		expect(results.reduce((total, result) => total + result.queued, 0)).toBe(2);
		expect(
			results.reduce((total, result) => total + result.alreadyQueued, 0),
		).toBe(2);
		expect(
			await db.agentTask.count({
				where: { contactId: { startsWith: prefix } },
			}),
		).toBe(2);
	});

	it("uses the same lock for a backfill and a single-task request", async () => {
		await Promise.all([
			service().contactCreated(firstContact, "new contact"),
			service().backfill({
				kind: "identify",
				reason: "backfill",
				contactIds: [firstContact],
			}),
		]);

		expect(
			await db.agentTask.count({
				where: { contactId: firstContact, kind: "identify" },
			}),
		).toBe(1);
	});

	it("allows another request after the outstanding task finishes", async () => {
		const trigger = service();
		await trigger.contactCreated(firstContact, "first request");
		await db.agentTask.updateMany({
			where: { contactId: firstContact },
			data: { finishedAt: new Date() },
		});
		await trigger.contactCreated(firstContact, "second request");

		expect(
			await db.agentTask.count({ where: { contactId: firstContact } }),
		).toBe(2);
		expect(
			await db.agentTask.count({
				where: { contactId: firstContact, finishedAt: null },
			}),
		).toBe(1);
	});

	it("rolls back failed writes and releases the transaction lock", async () => {
		await expect(
			withTaskKindLock(db, "identify", async (tx) => {
				await tx.agentTask.create({
					data: {
						kind: "identify",
						contactId: firstContact,
						reason: "rollback",
						dueAt: new Date(),
					},
				});
				throw new Error("abort booking");
			}),
		).rejects.toThrow("abort booking");
		expect(
			await db.agentTask.count({ where: { contactId: firstContact } }),
		).toBe(0);

		await service().contactCreated(firstContact, "after rollback");
		expect(
			await db.agentTask.count({ where: { contactId: firstContact } }),
		).toBe(1);
	});
});
