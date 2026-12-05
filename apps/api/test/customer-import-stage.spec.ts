import { expect, test } from "bun:test";
import { customerImportStageResolver } from "../src/companies/customer-import-stage";

test("import stage names resolve unique configured identities and reject unknown or ambiguous names", () => {
	const resolve = customerImportStageResolver([
		{ id: "one", name: "Negotiation", version: 2 },
		{ id: "two", name: "Duplicate", version: 1 },
		{ id: "three", name: "duplicate", version: 1 },
	]);
	expect(resolve(" Ｎｅｇｏｔｉａｔｉｏｎ ")).toEqual({
		id: "one",
		name: "Negotiation",
		version: 2,
	});
	expect(resolve(" ")).toBeNull();
	expect(() => resolve("unknown")).toThrow("不存在");
	expect(() => resolve("Duplicate")).toThrow("歧义");
});
