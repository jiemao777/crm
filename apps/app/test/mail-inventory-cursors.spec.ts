import { describe, expect, it } from "bun:test";
import {
	type InventoryCursorHistories,
	inventoryQueryCursors,
	nextInventoryPage,
	previousInventoryPage,
	resetInventoryMemberCursors,
} from "../app/(app)/[slug]/settings/access-hierarchy/mail-inventory-cursors";

describe("mail inventory member selection and pagination", () => {
	it("selects a member on the first member page without an undefined cursor", () => {
		const selected = resetInventoryMemberCursors({});
		expect(selected).toEqual({});
		expect(inventoryQueryCursors(selected)).toEqual({});
		expect(
			inventoryQueryCursors(resetInventoryMemberCursors(selected)),
		).toEqual({});
	});

	it("accepts absent, empty and old explicit undefined history entries", () => {
		const old: InventoryCursorHistories = {
			cursor: undefined,
			accountCursor: [],
			googleCursor: undefined,
		};
		expect(inventoryQueryCursors(old)).toEqual({});
		expect(resetInventoryMemberCursors(old)).toEqual({});
		expect(inventoryQueryCursors(previousInventoryPage(old, "cursor"))).toEqual(
			{},
		);
	});

	it("keeps the member page while clearing all previous member detail cursors", () => {
		const history: InventoryCursorHistories = {
			cursor: ["member-page-2", "member-page-3"],
			accountCursor: ["old-member-account"],
			legacyGrantCursor: ["old-member-legacy-grant"],
			accountGrantCursor: ["old-member-account-grant"],
			legacyShareCursor: ["old-member-legacy-share"],
			googleCursor: ["old-member-google"],
		};
		const original = structuredClone(history);
		const selected = resetInventoryMemberCursors(history);
		expect(inventoryQueryCursors(selected)).toEqual({
			cursor: "member-page-3",
		});
		expect(Object.keys(selected)).toEqual(["cursor"]);
		expect(selected.cursor).not.toBe(history.cursor);
		expect(history).toEqual(original);
		expect(
			inventoryQueryCursors(previousInventoryPage(selected, "cursor")),
		).toEqual({ cursor: "member-page-2" });
	});

	it("returns from next member pages to the first page and can select again", () => {
		let history = nextInventoryPage({}, "cursor", "member-page-2");
		history = nextInventoryPage(history, "cursor", "member-page-3");
		expect(inventoryQueryCursors(history)).toEqual({ cursor: "member-page-3" });
		history = previousInventoryPage(history, "cursor");
		expect(inventoryQueryCursors(history)).toEqual({ cursor: "member-page-2" });
		history = previousInventoryPage(history, "cursor");
		expect(inventoryQueryCursors(history)).toEqual({});
		expect(inventoryQueryCursors(resetInventoryMemberCursors(history))).toEqual(
			{},
		);
	});

	it("paginates each detail independently and clears it on member switch", () => {
		const details = [
			"accountCursor",
			"legacyGrantCursor",
			"accountGrantCursor",
			"legacyShareCursor",
			"googleCursor",
		] as const;
		for (const key of details) {
			const original = { cursor: ["member-page-2"] };
			let history = nextInventoryPage(original, key, `${key}-page-2`);
			history = nextInventoryPage(history, key, `${key}-page-3`);
			expect(inventoryQueryCursors(history)).toEqual({
				cursor: "member-page-2",
				[key]: `${key}-page-3`,
			});
			history = previousInventoryPage(history, key);
			expect(inventoryQueryCursors(history)).toEqual({
				cursor: "member-page-2",
				[key]: `${key}-page-2`,
			});
			history = previousInventoryPage(history, key);
			expect(inventoryQueryCursors(history)).toEqual({
				cursor: "member-page-2",
			});
			expect(
				inventoryQueryCursors(resetInventoryMemberCursors(history)),
			).toEqual({ cursor: "member-page-2" });
			expect(original).toEqual({ cursor: ["member-page-2"] });
		}
	});

	it("does not advance a terminal page or alter unrelated section history", () => {
		const original: InventoryCursorHistories = {
			accountCursor: ["account-page-2"],
			googleCursor: ["google-page-2"],
		};
		expect(nextInventoryPage(original, "accountCursor", null)).toBe(original);
		expect(
			inventoryQueryCursors(previousInventoryPage(original, "accountCursor")),
		).toEqual({ googleCursor: "google-page-2" });
		expect(original.accountCursor).toEqual(["account-page-2"]);
	});
});
