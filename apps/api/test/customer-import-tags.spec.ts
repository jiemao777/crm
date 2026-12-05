import { expect, test } from "bun:test";
import {
	type CustomerImportTagSelection,
	customerImportTagResolver,
} from "../src/companies/customer-import-tags";

test("semicolon tag imports preserve visible identities, deduplicate and reject missing or ambiguous labels", () => {
	const tags: CustomerImportTagSelection[] = [
		{ id: "team", name: "Team", version: 1, scope: "COMPANY", ownerId: null },
		{
			id: "private",
			name: "Personal",
			version: 2,
			scope: "PRIVATE",
			ownerId: "fixture",
		},
	];
	const resolve = customerImportTagResolver(tags);
	expect(resolve(" team ; Personal；TEAM ").map((tag) => tag.id)).toEqual([
		"team",
		"private",
	]);
	expect(resolve(" ;； ")).toEqual([]);
	expect(() => resolve("Missing")).toThrow("不可访问");
	expect(() => resolve(Array(101).fill("Team").join(";"))).toThrow("100");
	expect(() => resolve("x".repeat(101))).toThrow("100");
	expect(() =>
		customerImportTagResolver([
			...tags,
			{
				...tags[0]!,
				id: "ambiguous",
				name: "TEAM",
				scope: "PRIVATE",
				ownerId: "fixture",
			},
		])("Team"),
	).toThrow("歧义");
});
