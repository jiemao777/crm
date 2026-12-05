import { expect, test } from "bun:test";
import { customerExportGroupPath } from "../src/companies/customer-export-group-path";

test("export paths preserve all supported ancestors and reject incomplete or cyclic trees", () => {
	const root = { id: "root", name: "Europe", parentId: null };
	const parent = {
		id: "parent",
		name: "France",
		parentId: root.id,
		parent: root,
	};
	const child = { id: "child", name: "Buyers", parentId: parent.id, parent };
	expect(customerExportGroupPath(root)).toBe("Europe");
	expect(customerExportGroupPath(child)).toBe("Europe / France / Buyers");
	expect(() =>
		customerExportGroupPath({
			id: "missing",
			name: "Buyers",
			parentId: "absent",
		}),
	).toThrow();
	expect(() =>
		customerExportGroupPath({ ...child, parent: { ...parent, id: "wrong" } }),
	).toThrow();
	expect(() =>
		customerExportGroupPath({ ...root, parentId: root.id, parent: root }),
	).toThrow();
	expect(() =>
		customerExportGroupPath({
			id: "deep",
			name: "Too deep",
			parentId: child.id,
			parent: child,
		}),
	).toThrow();
});
