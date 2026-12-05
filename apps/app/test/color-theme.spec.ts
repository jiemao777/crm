import { describe, expect, test } from "bun:test";
import { runInNewContext } from "node:vm";
import {
	COLOR_THEME_SCRIPT,
	COLOR_THEME_STORAGE_KEY,
	COLOR_THEMES,
	DEFAULT_COLOR_THEME,
} from "@crm/ui/lib/color-theme";

function restoreTheme(value: string | null, storageBlocked = false) {
	const attributes = new Map<string, string>();
	runInNewContext(COLOR_THEME_SCRIPT, {
		localStorage: {
			getItem(key: string) {
				if (storageBlocked) throw new Error("Storage blocked");
				expect(key).toBe(COLOR_THEME_STORAGE_KEY);
				return value;
			},
		},
		document: {
			documentElement: {
				setAttribute(key: string, next: string) {
					attributes.set(key, next);
				},
			},
		},
	});
	return attributes.get("data-color-theme");
}

describe("color theme restoration before hydration", () => {
	for (const theme of COLOR_THEMES) {
		test(`restores ${theme}`, () => {
			expect(restoreTheme(theme)).toBe(theme);
		});
	}

	test("uses the default for missing or unsupported preferences", () => {
		for (const value of [null, "", "removed-theme", "dark", "<script>"]) {
			expect(restoreTheme(value)).toBe(DEFAULT_COLOR_THEME);
		}
	});

	test("renders with the default when browser storage is blocked", () => {
		expect(restoreTheme("blue", true)).toBe(DEFAULT_COLOR_THEME);
	});
});
