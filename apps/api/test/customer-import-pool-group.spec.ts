import { expect, test } from "bun:test";
import { customerImportHash } from "../src/companies/customer-import-hash";
import { customerImportPoolGroupResolver } from "../src/companies/customer-import-pool-group";
import { previewCustomerImport } from "../src/companies/customer-import-preview";

test("resolves unique configured pool groups and binds the import target", () => {
	const groups = [
		{ id: "one", name: "Group", parentId: null, version: 1 },
		{ id: "two", name: "Duplicate", parentId: null, version: 1 },
		{ id: "three", name: "duplicate", parentId: "one", version: 2 },
	];
	const resolve = customerImportPoolGroupResolver(groups);
	expect(resolve(" group ")).toEqual(groups[0] ?? null);
	expect(resolve("")).toBeNull();
	expect(() => resolve("missing")).toThrow("不存在");
	expect(() => resolve("duplicate")).toThrow("歧义");
	const input = {
		csv: "Name,Group\nFixture,Group",
		mapping: [
			{ field: "name" as const, column: 0 },
			{ field: "poolGroupName" as const, column: 1 },
		],
	};
	expect(previewCustomerImport(input).valid).toBe(0);
	expect(
		previewCustomerImport({ ...input, target: "PUBLIC" }).rows[0]?.data,
	).toMatchObject({ importTarget: "PUBLIC", poolGroupName: "Group" });
	expect(customerImportHash({ ...input, target: "PRIVATE" })).toBe(
		customerImportHash(input),
	);
	expect(customerImportHash({ ...input, target: "PUBLIC" })).not.toBe(
		customerImportHash(input),
	);
});
