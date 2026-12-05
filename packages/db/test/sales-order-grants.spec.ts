import { expect, test } from "bun:test";
import { validGrant } from "../src/access-policy";

test("sales order read accepts own scope for shipment operators", () => {
	expect(
		validGrant({ resource: "sales_order", action: "read", scope: "own" }),
	).toBe(true);
	expect(
		validGrant({ resource: "sales_order", action: "read", scope: "all" }),
	).toBe(true);
	expect(
		validGrant({ resource: "sales_order", action: "approve", scope: "own" }),
	).toBe(false);
	expect(
		validGrant({ resource: "sales_order", action: "export", scope: "all" }),
	).toBe(false);
	expect(
		validGrant({ resource: "sales_order", action: "export", scope: "own" }),
	).toBe(true);
});
