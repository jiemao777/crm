import { expect, test } from "bun:test";
import {
	customerCapacityLimitSaveInput,
	customerCapacitySettingsSaveInput,
} from "../src/companies/customer-capacity.contracts";

test("holding capacity supports zero and unlimited while rejecting ambiguous owner policies and stale batch shapes", () => {
	expect(
		customerCapacityLimitSaveInput.parse({
			members: [{ userId: "actor", version: null }],
			quantity: 0,
		}).quantity,
	).toBe(0);
	expect(
		customerCapacityLimitSaveInput.parse({
			members: [{ userId: "actor", version: 1 }],
			quantity: null,
		}).quantity,
	).toBeNull();
	for (const quantity of [-1, 1.5, "2", 2147483648])
		expect(
			customerCapacityLimitSaveInput.safeParse({
				members: [{ userId: "actor", version: null }],
				quantity,
			}).success,
		).toBe(false);
	expect(
		customerCapacityLimitSaveInput.safeParse({
			members: [
				{ userId: "actor", version: null },
				{ userId: "actor", version: 1 },
			],
			quantity: 1,
		}).success,
	).toBe(false);
	expect(
		customerCapacityLimitSaveInput.safeParse({
			members: [{ userId: "actor" }],
			quantity: 1,
		}).success,
	).toBe(false);
	expect(
		customerCapacitySettingsSaveInput.safeParse({
			version: null,
			overflow: "ASSIGN_USER",
			fallbackUserId: null,
		}).success,
	).toBe(false);
	expect(
		customerCapacitySettingsSaveInput.safeParse({
			version: 1,
			overflow: "KEEP_OWNER",
			fallbackUserId: "actor",
		}).success,
	).toBe(false);
	expect(
		customerCapacitySettingsSaveInput.parse({
			version: 1,
			overflow: "ASSIGN_USER",
			fallbackUserId: " actor ",
		}).fallbackUserId,
	).toBe("actor");
});
