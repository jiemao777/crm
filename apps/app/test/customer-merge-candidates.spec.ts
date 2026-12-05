import { expect, test } from "bun:test";
import {
	CUSTOMER_MERGE_CANDIDATE_LIMIT,
	toggleCustomerMergeCandidate,
} from "../lib/customer-merge-candidates";

test("current customer cannot be selected as a merge source", () => {
	const rows: { id: string; name: string }[] = [];
	expect(
		toggleCustomerMergeCandidate("keep", rows, { id: "keep", name: "Keep" }),
	).toBe(rows);
});

test("candidate selection is immutable and toggles by id rather than name", () => {
	const a = { id: "a", name: "Same name" };
	const b = { id: "b", name: "Same name" };
	const initial = [a];
	const next = toggleCustomerMergeCandidate("keep", initial, b);
	expect(initial).toEqual([a]);
	expect(next).toEqual([a, b]);
	expect(
		toggleCustomerMergeCandidate("keep", next, { ...a, name: "Renamed" }),
	).toEqual([b]);
});

test("limit matches batch merge contract and still permits removal", () => {
	const full = Array.from(
		{ length: CUSTOMER_MERGE_CANDIDATE_LIMIT },
		(_, index) => ({ id: `c${index}`, name: String(index) }),
	);
	expect(CUSTOMER_MERGE_CANDIDATE_LIMIT).toBe(99);
	expect(
		toggleCustomerMergeCandidate("keep", full, {
			id: "overflow",
			name: "Overflow",
		}),
	).toBe(full);
	expect(toggleCustomerMergeCandidate("keep", full, full[0]!)).toHaveLength(98);
});
