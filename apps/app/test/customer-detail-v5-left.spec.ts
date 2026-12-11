import { afterEach, describe, expect, test } from "bun:test";
import {
	CUSTOMER_DETAIL_VERSION_STORAGE_KEY,
	classifyCustomerWorkingHours,
	DEFAULT_CUSTOMER_DETAIL_VERSION,
	isCustomerDetailVersion,
	readCustomerDetailVersion,
	setCustomerDetailVersion,
	type CustomerDetailVersion,
} from "../lib/customer-detail-version";

function installBrowser(stored?: string) {
	const values = new Map<string, string>();
	if (stored !== undefined)
		values.set(CUSTOMER_DETAIL_VERSION_STORAGE_KEY, stored);
	const events: string[] = [];
	let blocked = false;
	const storage: Storage = {
		get length() {
			return values.size;
		},
		clear() {
			values.clear();
		},
		getItem(key) {
			if (blocked) throw new Error("Storage blocked");
			return values.get(key) ?? null;
		},
		key(index) {
			return [...values.keys()][index] ?? null;
		},
		removeItem(key) {
			values.delete(key);
		},
		setItem(key, value) {
			if (blocked) throw new Error("Storage blocked");
			values.set(key, value);
		},
	};
	const frame = {
		localStorage: storage,
		addEventListener() {},
		removeEventListener() {},
		dispatchEvent(event: Event) {
			events.push(event.type);
			return true;
		},
	};
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: frame,
	});
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: storage,
	});
	return {
		values,
		events,
		block: () => {
			blocked = true;
		},
	};
}

afterEach(() => {
	Reflect.deleteProperty(globalThis, "window");
	Reflect.deleteProperty(globalThis, "localStorage");
});

describe("classifyCustomerWorkingHours", () => {
	test("marks local 9:00-16:59 as suitable for contact", () => {
		for (const iso of [
			"2026-01-05T09:00:00.000Z",
			"2026-01-05T16:59:00.000Z",
		]) {
			expect(classifyCustomerWorkingHours("UTC", new Date(iso))).toEqual({
				status: "working",
				label: "适宜联系",
			});
		}
	});

	test("marks local 17:00-18:59 as near the end of the workday", () => {
		for (const iso of [
			"2026-01-05T17:00:00.000Z",
			"2026-01-05T18:59:00.000Z",
		]) {
			expect(classifyCustomerWorkingHours("UTC", new Date(iso))).toEqual({
				status: "ending",
				label: "临近下班",
			});
		}
	});

	test("marks every other hour as outside working hours", () => {
		for (const iso of [
			"2026-01-05T08:59:00.000Z",
			"2026-01-05T19:00:00.000Z",
			"2026-01-05T00:30:00.000Z",
		]) {
			expect(classifyCustomerWorkingHours("UTC", new Date(iso))).toEqual({
				status: "off",
				label: "非工作时段",
			});
		}
	});

	test("uses the customer time zone instead of the runtime zone", () => {
		expect(
			classifyCustomerWorkingHours(
				"Asia/Shanghai",
				new Date("2026-01-05T02:00:00.000Z"),
			),
		).toEqual({ status: "working", label: "适宜联系" });
		expect(
			classifyCustomerWorkingHours(
				"Asia/Shanghai",
				new Date("2026-01-05T09:30:00.000Z"),
			),
		).toEqual({ status: "ending", label: "临近下班" });
		expect(
			classifyCustomerWorkingHours(
				"Asia/Shanghai",
				new Date("2026-01-05T12:00:00.000Z"),
			),
		).toEqual({ status: "off", label: "非工作时段" });
	});

	test("falls back to outside working hours for an unknown time zone", () => {
		expect(
			classifyCustomerWorkingHours(
				"Not/AZone",
				new Date("2026-01-05T10:00:00.000Z"),
			),
		).toEqual({ status: "off", label: "非工作时段" });
	});
});

describe("customer detail version preference", () => {
	test("defaults to the classic layout without a stored preference", () => {
		installBrowser();
		expect(DEFAULT_CUSTOMER_DETAIL_VERSION).toBe("classic");
		expect(readCustomerDetailVersion()).toBe(DEFAULT_CUSTOMER_DETAIL_VERSION);
	});

	test("persists v5 and notifies subscribers", () => {
		const harness = installBrowser();
		setCustomerDetailVersion("v5");
		expect(harness.values.get(CUSTOMER_DETAIL_VERSION_STORAGE_KEY)).toBe("v5");
		expect(readCustomerDetailVersion()).toBe("v5");
		expect(harness.events).toHaveLength(1);
	});

	test("ignores unsupported stored and written values", () => {
		const harness = installBrowser("unexpected");
		expect(readCustomerDetailVersion()).toBe(DEFAULT_CUSTOMER_DETAIL_VERSION);
		setCustomerDetailVersion("v5");
		setCustomerDetailVersion("unexpected" as unknown as CustomerDetailVersion);
		expect(harness.values.get(CUSTOMER_DETAIL_VERSION_STORAGE_KEY)).toBe("v5");
		expect(isCustomerDetailVersion("v5")).toBe(true);
		expect(isCustomerDetailVersion("unexpected")).toBe(false);
	});

	test("keeps working when storage is unavailable", () => {
		const harness = installBrowser("v5");
		harness.block();
		expect(readCustomerDetailVersion()).toBe(DEFAULT_CUSTOMER_DETAIL_VERSION);
		expect(() => setCustomerDetailVersion("v5")).not.toThrow();
	});
});
