import { expect, test } from "bun:test";
import { companyListInput } from "../src/companies/companies.contracts";
import { companyListScope } from "../src/companies/company-list-scope";

test("personal customer scope uses the current actor and rejects absent identity", () => {
	expect(companyListScope("mine", "actor")).toEqual({
		poolState: "PRIVATE",
		OR: [
			{ ownerId: { in: ["actor"] } },
			{ followingMembers: { some: { userId: { in: ["actor"] } } } },
		],
	});
	expect(() => companyListScope("mine")).toThrow();
});

test("followed scope selects only the current actor's relationships and rejects absent identity", () => {
	expect(companyListScope("followed", "actor")).toEqual({
		poolState: "PRIVATE",
		customerFollows: { some: { userId: "actor" } },
	});
	expect(() => companyListScope("followed")).toThrow();
	expect(companyListInput.parse({ scope: "followed" }).scope).toBe("followed");
});

test("team scope adds no ownership predicate and unsupported scope values are rejected", () => {
	expect(companyListScope("all", "actor")).toEqual({ poolState: "PRIVATE" });
	expect(companyListInput.parse({}).scope).toBe("all");
	expect(companyListInput.safeParse({ scope: "arbitrary" }).success).toBe(
		false,
	);
});
