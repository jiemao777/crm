import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { CustomerMailReplyTaskReconcileService } from "../src/companies/customer-mail-reply-task-reconcile.service";

test("failed reconciliation cannot starve tasks beyond a full page", async () => {
	const rows = Array.from({ length: 26 }, (_, index) => ({
		id: `owned-${String(index).padStart(2, "0")}`,
	}));
	const visited: string[] = [];
	const service = new CustomerMailReplyTaskReconcileService({
		customerMailReplyTask: {
			findMany: async (input: { where: { id?: { gt: string } } }) =>
				input.where.id ? rows.slice(25) : rows.slice(0, 25),
		},
	} as unknown as Db);
	Reflect.set(service, "reconcile", async (id: string) => {
		visited.push(id);
		if (id !== rows[25]?.id) throw Error("Owned failure");
		return { canceled: true };
	});
	const warnings: unknown[] = [];
	Reflect.get(service, "logger").warn = (value: unknown) =>
		warnings.push(value);
	const first = await service.reconcilePage();
	expect(first.canceled).toBe(0);
	expect(first.nextCursor).toBe(rows[24]?.id);
	const next = await service.reconcilePage(first.nextCursor);
	expect(next.canceled).toBe(1);
	expect(next.nextCursor).toBeUndefined();
	expect(visited).toHaveLength(26);
	expect(warnings).toHaveLength(25);
	expect(warnings[0]).toEqual({
		operation: "customer.mail_reply.reconcile",
		result: "deferred",
	});
});
