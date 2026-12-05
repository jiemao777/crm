import { expect, test } from "bun:test";
import {
	customerSelectionIds,
	customerSelectionKey,
} from "../lib/customer-selection";

test("keeps selection across pagination and sorting but clears on scope, search or segment changes", () => {
	const input = {
		q: "steel",
		scope: "mine",
		segment: "all",
		country: "US",
		page: 1,
		pageSize: 25,
		sort: "name",
		dir: "asc",
	};
	const key = customerSelectionKey(input);
	const selection = { key, ids: ["off-page", "on-page"] };
	const nextPage = customerSelectionKey({
		...input,
		page: 2,
		pageSize: 50,
		sort: "createdAt",
		dir: "desc",
	});
	expect(customerSelectionIds(selection, nextPage)).toEqual(selection.ids);
	for (const changes of [
		{ q: "copper" },
		{ scope: "all" },
		{ segment: "private-segment" },
		{ country: "CN" },
		{ continent: "ASIA" },
		{ permission: { version: 2, grants: [] } },
	]) {
		expect(
			customerSelectionIds(
				selection,
				customerSelectionKey({ ...input, ...changes }),
			),
		).toEqual([]);
	}
	expect(customerSelectionKey({ scope: "mine", q: "steel" })).toBe(
		customerSelectionKey({ q: "steel", scope: "mine" }),
	);
});
