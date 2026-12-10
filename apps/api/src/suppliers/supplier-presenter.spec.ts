import { expect, test } from "bun:test";
import {
	presentSupplierCreator,
	supplierCreateData,
	supplierCreatorLabel,
} from "./supplier-presenter";

test("an active recorder resolves to the linked system account", () => {
	const creator = presentSupplierCreator({
		createdBy: { name: "Anna", email: "anna@pangoogroup.com" },
		createdByName: "赵桂萍",
		legacyCreatorName: null,
	});
	expect(creator).toEqual({
		kind: "user",
		name: "赵桂萍",
		email: "anna@pangoogroup.com",
		departed: false,
	});
	expect(supplierCreatorLabel(creator)).toBe("赵桂萍 <anna@pangoogroup.com>");
});

test("a newly created supplier falls back to the account name", () => {
	const creator = presentSupplierCreator({
		createdBy: { name: "Anna", email: "anna@pangoogroup.com" },
		createdByName: null,
		legacyCreatorName: null,
	});
	expect(creator?.name).toBe("Anna");
});

test("a departed recorder keeps a Chinese name and an explicit departed flag", () => {
	const creator = presentSupplierCreator({
		createdBy: null,
		createdByName: null,
		legacyCreatorName: "鲁红霞",
	});
	expect(creator).toEqual({
		kind: "legacy",
		name: "鲁红霞",
		email: null,
		departed: true,
	});
	expect(supplierCreatorLabel(creator)).toBe("鲁红霞（已离职）");
});

test("a supplier without a recorder has no fabricated fallback", () => {
	expect(
		presentSupplierCreator({
			createdBy: null,
			createdByName: null,
			legacyCreatorName: null,
		}),
	).toBeNull();
	expect(supplierCreatorLabel(null)).toBe("");
});

test("creating a supplier records the signed-in user without mutating input", () => {
	const data = { code: "SU0001", name: "测试供应商", normalizedCode: "SU0001" };
	const created = supplierCreateData("user-1", data);
	expect(created).toEqual({ ...data, createdById: "user-1" });
	expect(data).not.toHaveProperty("createdById");
});
