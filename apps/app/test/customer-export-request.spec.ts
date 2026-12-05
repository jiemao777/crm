import { expect, test } from "bun:test";
import {
	clearCustomerExportRequest,
	prepareCustomerExportRequest,
} from "../lib/customer-export-request";

test("unconfirmed export requests survive reloading and isolate accounts, content and stale acknowledgements", async () => {
	const records = new Map<string, string>();
	const storage = {
		getItem: (key: string) => records.get(key) ?? null,
		setItem: (key: string, value: string) => {
			records.set(key, value);
		},
		removeItem: (key: string) => {
			records.delete(key);
		},
	};
	const selection = {
		ids: ["private-customer-id"],
		columns: ["name"],
		language: "zh" as const,
	};
	const filtered = {
		filters: { q: "private-search" },
		expectedCount: 1001,
		columns: ["name"],
		language: "zh" as const,
	};
	const filteredRequest = await prepareCustomerExportRequest(
		"first-user",
		filtered,
		storage,
	);
	expect(
		await prepareCustomerExportRequest(
			"first-user",
			{ ...filtered, expectedCount: 1002 },
			storage,
		),
	).toEqual(filteredRequest);
	expect(filteredRequest.expectedCount).toBe(1001);
	expect(JSON.stringify([...records])).not.toContain("private-search");
	await clearCustomerExportRequest(
		"first-user",
		{ ...filtered, expectedCount: 1002 },
		filteredRequest.requestId,
		storage,
	);
	expect(
		(
			await prepareCustomerExportRequest(
				"first-user",
				{ ...filtered, expectedCount: 1002 },
				storage,
			)
		).expectedCount,
	).toBe(1002);
	const first = await prepareCustomerExportRequest(
		"first-user",
		selection,
		storage,
	);
	expect(
		await prepareCustomerExportRequest("first-user", selection, storage),
	).toEqual(first);
	expect(
		(await prepareCustomerExportRequest("second-user", selection, storage))
			.requestId,
	).not.toBe(first.requestId);
	expect(
		(
			await prepareCustomerExportRequest(
				"first-user",
				{ ...selection, columns: ["email"] },
				storage,
			)
		).requestId,
	).not.toBe(first.requestId);
	expect(JSON.stringify([...records])).not.toContain("private-customer-id");
	await clearCustomerExportRequest(
		"first-user",
		selection,
		"wrong-request",
		storage,
	);
	expect(
		await prepareCustomerExportRequest("first-user", selection, storage),
	).toEqual(first);
	await clearCustomerExportRequest(
		"first-user",
		selection,
		first.requestId,
		storage,
	);
	const second = await prepareCustomerExportRequest(
		"first-user",
		selection,
		storage,
	);
	expect(second.requestId).not.toBe(first.requestId);
	await clearCustomerExportRequest(
		"first-user",
		selection,
		first.requestId,
		storage,
	);
	expect(
		await prepareCustomerExportRequest("first-user", selection, storage),
	).toEqual(second);
});
