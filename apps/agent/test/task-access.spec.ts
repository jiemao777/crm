import { expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { taskAccessAllowed } from "../agent/lib/access";

const task = {
	id: "task",
	kind: "brand",
	userId: "owner",
	companyId: "company",
	contactId: null,
	dealId: null,
	emailThreadId: null,
	finishedAt: null,
};

function fixture() {
	const reads: string[] = [];
	const pending = { ...task, finishedAt: null as Date | null };
	const database = {
		agentTask: { findUnique: async () => pending },
		$queryRaw: async () => [{ available: true, recycled: false }],
		user: {
			findUnique: async ({ where }: { where: { id: string } }) =>
				where.id === "owner" ? { disabledAt: null } : null,
		},
		member: { findUnique: async () => ({ role: "member" }) },
		company: {
			findUnique: async ({ where }: { where: { id: string } }) => {
				reads.push(where.id);
				return where.id === "company" ? { ownerId: "owner" } : null;
			},
		},
		accessPolicy: { findUnique: async () => ({ enabled: false }) },
	} as unknown as Db;
	return { database, reads, pending };
}

test("identical task and target use one authorization pass, fresh on each call", async () => {
	const { database, reads, pending } = fixture();
	expect(await taskAccessAllowed(task, database)).toBe(true);
	expect(reads).toEqual(["company"]);
	pending.finishedAt = new Date();
	expect(await taskAccessAllowed(task, database)).toBe(false);
});

test("both the persisted and requested actor and target must pass", async () => {
	const { database, pending } = fixture();
	for (const change of [{ userId: "removed" }, { companyId: "missing" }]) {
		expect(await taskAccessAllowed({ ...task, ...change }, database)).toBe(
			false,
		);
		Object.assign(pending, task, change);
		expect(await taskAccessAllowed(task, database)).toBe(false);
		Object.assign(pending, task);
	}
});
