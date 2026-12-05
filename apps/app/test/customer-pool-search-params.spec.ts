import { expect, test } from "bun:test";
import { createLoader, createSerializer } from "nuqs/server";
import { customerPoolSearchParams } from "../app/(app)/[slug]/companies/public/customer-pool-search-params";

const load = createLoader(customerPoolSearchParams);
const serialize = createSerializer(customerPoolSearchParams);

test("public pool links restore combined filters and distinguish unset stage", () => {
	const state = {
		contactWindow: "all" as const,
		entryMethod: "all" as const,
		scope: "all" as const,
		q: "测试客户",
		page: 3,
		pageSize: 20 as const,
		country: "CN",
		stage: "__none__",
		sort: "name" as const,
		direction: "asc" as const,
	};
	expect(load(serialize(state))).toEqual(state);
	expect(load("").stage).toBe("__all__");
	expect(load(serialize({ stage: "stage-id" })).stage).toBe("stage-id");
});

test("invalid public pool URL values fall back before reaching the API", () => {
	for (const page of ["0", "-1", "1.5", "2junk", "100001", "Infinity"]) {
		expect(load(`?page=${page}`).page).toBe(1);
	}
	expect(load("?country=china&sort=password&direction=up&stage=%20")).toEqual(
		load(""),
	);
	expect(load(`?q=${"x".repeat(51)}&stage=${"x".repeat(101)}`)).toEqual(
		load(""),
	);
	expect(load("?page=100000").page).toBe(100000);
	for (const size of [10, 20, 30, 40, 50, 100] as const)
		expect(load(serialize({ pageSize: size })).pageSize).toBe(size);
	for (const size of [0, 15, 200])
		expect(load(`?pageSize=${size}`).pageSize).toBe(20);
	for (const entryMethod of [
		"all",
		"none",
		"MANUAL",
		"RULE",
		"WORKFLOW",
		"CUSTOMER_CONNECT",
	] as const)
		expect(load(serialize({ entryMethod })).entryMethod).toBe(entryMethod);
	expect(load("?entryMethod=AUTO_RELEASE").entryMethod).toBe("all");
	expect(load("?scope=other-user").scope).toBe("all");
	for (const contactWindow of ["all", "last7days", "inquiries7days"] as const)
		expect(load(serialize({ contactWindow })).contactWindow).toBe(
			contactWindow,
		);
	expect(load("?contactWindow=all-mail").contactWindow).toBe("all");
});
