import { expect, test } from "bun:test";
import { orderDisplayName } from "../components/crm/order-name";

test("order display name prefers the order's own name", () => {
	expect(orderDisplayName("SO-9", "Deal name")).toEqual({
		text: "SO-9",
		fromDeal: false,
	});
});

test("order display name falls back to the deal name", () => {
	expect(orderDisplayName(null, "Deal name")).toEqual({
		text: "Deal name",
		fromDeal: true,
	});
	expect(orderDisplayName("   ", "Deal name")).toEqual({
		text: "Deal name",
		fromDeal: true,
	});
});

test("order display name falls back to a dash", () => {
	expect(orderDisplayName(null, null)).toEqual({ text: "—", fromDeal: false });
	expect(orderDisplayName("  ", "  ")).toEqual({ text: "—", fromDeal: false });
});
