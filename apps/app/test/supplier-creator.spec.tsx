import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
	SupplierCreator,
	supplierCreatorText,
} from "../app/(app)/[slug]/suppliers/supplier-creator";

test("an active recorder shows the account name and email", () => {
	const creator = {
		kind: "user" as const,
		name: "Anna",
		email: "anna@pangoogroup.com",
		departed: false as const,
	};
	const html = renderToStaticMarkup(<SupplierCreator creator={creator} />);
	expect(html).toContain("Anna");
	expect(html).toContain("anna@pangoogroup.com");
	expect(html).not.toContain("已离职");
});

test("a departed recorder is labelled with text, not colour alone", () => {
	const creator = {
		kind: "legacy" as const,
		name: "鲁红霞",
		email: null,
		departed: true as const,
	};
	const html = renderToStaticMarkup(<SupplierCreator creator={creator} />);
	expect(html).toContain("鲁红霞");
	expect(html).toContain("已离职");
	expect(supplierCreatorText(creator)).toBe("鲁红霞（已离职）");
});

test("a supplier without a recorder renders an explicit dash", () => {
	const html = renderToStaticMarkup(<SupplierCreator creator={null} />);
	expect(html).toContain("—");
	expect(supplierCreatorText(null)).toBe("—");
});
