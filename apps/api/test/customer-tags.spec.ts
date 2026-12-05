import { describe, expect, it } from "bun:test";
import { customerTagSaveInput } from "../src/companies/customer-tags.contracts";
import {
	customerTagOwner,
	customerTagReadScope,
} from "../src/companies/customer-tags.logic";

describe("customer tag contracts and ownership", () => {
	it("keeps company definitions public and personal definitions owned by the actor", () => {
		expect(customerTagOwner("COMPANY", "actor")).toBeNull();
		expect(customerTagOwner("PRIVATE", "actor")).toBe("actor");
		expect(customerTagReadScope()).toEqual({
			OR: [{ scope: "COMPANY", ownerId: null }],
		});
		expect(customerTagReadScope("actor")).toEqual({
			OR: [
				{ scope: "COMPANY", ownerId: null },
				{ scope: "PRIVATE", ownerId: "actor" },
			],
		});
	});
	it("normalizes color and rejects invalid definitions without accepting owner overrides", () => {
		const value = customerTagSaveInput.parse({
			scope: "PRIVATE",
			name: "  Trade fair  ",
			color: "#aabbcc",
			ownerId: "other",
		});
		expect(value.name).toBe("Trade fair");
		expect(value.color).toBe("#AABBCC");
		expect("ownerId" in value).toBe(false);
		for (const color of ["red", "#fff", "url(test)", "#12345G"])
			expect(
				customerTagSaveInput.safeParse({ scope: "COMPANY", name: "Tag", color })
					.success,
			).toBe(false);
		expect(
			customerTagSaveInput.safeParse({
				scope: "COMPANY",
				name: " ",
				color: "#123456",
			}).success,
		).toBe(false);
	});
});
