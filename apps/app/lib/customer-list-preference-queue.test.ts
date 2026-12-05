import { expect, test } from "bun:test";
import {
	type CustomerListPreference,
	CustomerListPreferenceQueue,
} from "./customer-list-preference-queue";

const initial: CustomerListPreference = {
	view: "scope:mine",
	hiddenColumns: [],
	columnOrder: [],
	sort: "name",
	dir: "asc",
	version: 1,
};
test("rapid changes are saved in order with the preceding server version", async () => {
	let cache = { ...initial };
	const calls: CustomerListPreference[] = [];
	const responses = [
		Promise.withResolvers<CustomerListPreference>(),
		Promise.withResolvers<CustomerListPreference>(),
	];
	const queue = new CustomerListPreferenceQueue({
		read: () => cache,
		write: (value) => {
			cache = value;
		},
		allowed: () => true,
		failed: () => {
			throw Error("Unexpected failure");
		},
		save: async (value) => {
			const index = calls.push(value) - 1;
			const response = responses[index];
			if (!response) throw Error("Unexpected call");
			return response.promise;
		},
	});
	expect(
		queue.enqueue((current) => ({
			hiddenColumns: [...(current.hiddenColumns ?? []), "tags"],
		})),
	).toBe(true);
	expect(
		queue.enqueue((current) => ({
			columnOrder: ["country", "name"],
			hiddenColumns: [...(current.hiddenColumns ?? []), "domain"],
			dir: "desc",
		})),
	).toBe(true);
	expect(calls).toHaveLength(1);
	expect(cache.columnOrder).toEqual(["country", "name"]);
	if (!calls[0]) throw Error("First queued call missing");
	responses[0]?.resolve({ ...calls[0], version: 2 });
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(calls).toHaveLength(2);
	expect(calls[1]?.version).toBe(2);
	expect(calls[1]?.hiddenColumns).toEqual(["tags", "domain"]);
	expect(calls[1]?.dir).toBe("desc");
	if (!calls[1]) throw Error("Second queued call missing");
	responses[1]?.resolve({ ...calls[1], version: 3 });
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(cache.version).toBe(3);
	expect(cache.columnOrder).toEqual(["country", "name"]);
});
test("failed saves drop queued changes and require a fresh read", async () => {
	let cache = { ...initial };
	let failed = 0,
		calls = 0;
	const response = Promise.withResolvers<CustomerListPreference>();
	const queue = new CustomerListPreferenceQueue({
		read: () => cache,
		write: (value) => {
			cache = value;
		},
		allowed: () => true,
		failed: () => {
			failed++;
			cache = initial;
		},
		save: async () => {
			calls++;
			return response.promise;
		},
	});
	queue.enqueue({ hiddenColumns: ["tags"] });
	queue.enqueue({ dir: "desc" });
	response.reject(Error("CONFLICT"));
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(calls).toBe(1);
	expect(failed).toBe(1);
	expect(cache).toEqual(initial);
});
test("revocation prevents queued requests and ignores the stale response", async () => {
	let allowed = true,
		cache = { ...initial },
		failed = 0,
		calls = 0;
	const response = Promise.withResolvers<CustomerListPreference>();
	const queue = new CustomerListPreferenceQueue({
		read: () => cache,
		write: (value) => {
			if (allowed) cache = value;
		},
		allowed: () => allowed,
		failed: () => {
			failed++;
		},
		save: async () => {
			calls++;
			return response.promise;
		},
	});
	queue.enqueue({ hiddenColumns: ["tags"] });
	queue.enqueue({ dir: "desc" });
	allowed = false;
	expect(queue.enqueue({ sort: "country" })).toBe(false);
	response.resolve({ ...initial, version: 2 });
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(calls).toBe(1);
	expect(failed).toBe(1);
	expect(cache.version).toBe(1);
});
