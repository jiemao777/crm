import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerMailReplyTaskCompletionService } from "../src/companies/customer-mail-reply-task-completion.service";

test("failed recovery tasks advance the page and cannot starve the next task", async () => {
	const tasks = Array.from({ length: 26 }, (_, index) => ({
		id: `owned-${String(index).padStart(2, "0")}`,
		executorId: String(index),
		sourceMessageId: `source-${index}`,
	}));
	const warnings: unknown[] = [];
	const service = new CustomerMailReplyTaskCompletionService({
		customerMailReplyTask: {
			findMany: async (input: {
				where: { id?: { gt: string } };
				take: number;
			}) =>
				tasks
					.filter((task) => !input.where.id || task.id > input.where.id.gt)
					.slice(0, input.take),
		},
		emailSendAttempt: {
			findMany: async (input: { where: { userId: string } }) => {
				if (input.where.userId !== "25")
					throw Error("Owned query failure with private details");
				return [{ id: "owned-good-attempt" }];
			},
		},
	} as unknown as Db);
	Reflect.get(service, "logger").warn = (value: unknown) =>
		warnings.push(value);
	Reflect.set(service, "complete", async () => ({ completed: 1 }));
	const first = await service.reconcilePage();
	expect(first.completed).toBe(0);
	expect(first.nextCursor).toBe(tasks[24]?.id);
	const second = await service.reconcilePage(first.nextCursor);
	expect(second.completed).toBe(1);
	expect(second.nextCursor).toBeUndefined();
	expect(warnings).toHaveLength(25);
	expect(
		warnings.every(
			(value) =>
				JSON.stringify(value) ===
				JSON.stringify({
					operation: "customer.mail_reply.recover_task",
					result: "deferred",
				}),
		),
	).toBe(true);
});

test("failed attempts cannot block a valid reply on the next attempt page", async () => {
	const attempts = Array.from({ length: 51 }, (_, index) => ({
		id: `owned-${String(index).padStart(2, "0")}`,
	}));
	const visited: string[] = [];
	const service = new CustomerMailReplyTaskCompletionService({
		customerMailReplyTask: {
			findMany: async () => [
				{
					id: "owned-task",
					executorId: "owned-user",
					sourceMessageId: "owned-source",
				},
			],
		},
		emailSendAttempt: {
			findMany: async (input: {
				where: { id?: { gt: string } };
				take: number;
			}) =>
				attempts
					.filter(
						(attempt) => !input.where.id || attempt.id > input.where.id.gt,
					)
					.slice(0, input.take),
		},
	} as unknown as Db);
	Reflect.get(service, "logger").warn = () => undefined;
	Reflect.set(service, "complete", async (id: string) => {
		visited.push(id);
		if (id !== attempts[50]?.id) throw Error("Owned attempt failure");
		return { completed: 1 };
	});
	expect((await service.reconcilePage()).completed).toBe(1);
	expect(visited).toHaveLength(51);
	expect(visited.at(-1)).toBe(attempts[50]?.id);
});
