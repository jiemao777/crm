import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const css = readFileSync(
	new URL(
		"../../../packages/ui/src/components/customer-approved.css",
		import.meta.url,
	),
	"utf8",
);

test("opening a customer drawer does not reserve space in the background workspace", () => {
	expect(css).not.toMatch(/body:has\([^}]*sheet-content[^}]*margin-right/);
	expect(css).not.toContain("margin-right: 600px");
});

test("customer drawer depth is scoped without raising shared overlay stacking", () => {
	expect(css).toContain(
		'[data-slot="sheet-content"][data-customer-design="approved"] {\n\tbox-shadow: -6px 0 16px -8px',
	);
	expect(css).not.toContain("z-index:");
});
