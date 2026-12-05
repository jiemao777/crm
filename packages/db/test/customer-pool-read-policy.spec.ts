import { expect, test } from "bun:test";
import { type AccessGrant, canReadAllCustomerPool } from "../src/access-policy";

test("pool read honors explicit all-read grants without enabling unrelated policy permissions", () => {
	const read: AccessGrant = {
		resource: "customer_pool",
		action: "read",
		scope: "all",
	};
	for (const enabled of [false, true]) {
		expect(
			canReadAllCustomerPool({ enabled, systemRole: "member", grants: [read] }),
		).toBe(true);
		expect(
			canReadAllCustomerPool({ enabled, systemRole: "member", grants: [] }),
		).toBe(false);
		expect(
			canReadAllCustomerPool({
				enabled,
				systemRole: "member",
				grants: [{ ...read, scope: "own" }],
			}),
		).toBe(false);
		expect(
			canReadAllCustomerPool({
				enabled,
				systemRole: "member",
				grants: [{ ...read, action: "update" }],
			}),
		).toBe(false);
	}
	expect(
		canReadAllCustomerPool({ enabled: false, systemRole: "owner", grants: [] }),
	).toBe(true);
	expect(
		canReadAllCustomerPool({ enabled: false, systemRole: "admin", grants: [] }),
	).toBe(true);
	expect(
		canReadAllCustomerPool({ enabled: true, systemRole: "admin", grants: [] }),
	).toBe(false);
	expect(canReadAllCustomerPool(null)).toBe(false);
	expect(canReadAllCustomerPool(undefined)).toBe(false);
});
