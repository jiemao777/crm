import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	type CustomerOwnerPending,
	clearCustomerOwnerPending,
	readCustomerOwnerPending,
	saveCustomerOwnerPending,
} from "../lib/customer-owner-pending";

test("pending ownership requests survive restoration, isolate accounts and reject replacement", () => {
	const data = new Map<string, string>();
	const storage = {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => {
			data.set(key, value);
		},
		removeItem: (key: string) => {
			data.delete(key);
		},
	};
	const pending: CustomerOwnerPending = {
		userId: "actor",
		targetName: "Target",
		request: {
			requestId: randomUUID(),
			mode: "TRANSFER",
			targetUserId: "target",
			companies: [
				{
					id: "company",
					ownerId: "actor",
					updatedAt: new Date().toISOString(),
				},
			],
			sharing: { orders: true, mail: false, calendar: false },
		},
	};
	saveCustomerOwnerPending(storage, pending);
	expect(readCustomerOwnerPending(storage, "actor")).toEqual(pending);
	expect(readCustomerOwnerPending(storage, "other")).toBeNull();
	expect(() =>
		saveCustomerOwnerPending(storage, {
			...pending,
			request: { ...pending.request, requestId: randomUUID() },
		}),
	).toThrow("先恢复");
	clearCustomerOwnerPending(storage, "actor", randomUUID());
	expect(readCustomerOwnerPending(storage, "actor")).toEqual(pending);
	clearCustomerOwnerPending(storage, "actor", pending.request.requestId);
	expect(readCustomerOwnerPending(storage, "actor")).toBeNull();
});
