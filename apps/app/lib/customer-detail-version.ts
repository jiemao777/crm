"use client";

import { useSyncExternalStore } from "react";

export type CustomerDetailVersion = "classic" | "v5";

export type CustomerWorkingHoursStatus = "working" | "ending" | "off";

export type CustomerWorkingHours = {
	status: CustomerWorkingHoursStatus;
	label: string;
};

export const DEFAULT_CUSTOMER_DETAIL_VERSION: CustomerDetailVersion = "classic";

export const CUSTOMER_DETAIL_VERSION_STORAGE_KEY = "crm-customer-detail-version";

const CUSTOMER_DETAIL_VERSION_EVENT = "crm-customer-detail-version-change";

export function isCustomerDetailVersion(
	value: unknown,
): value is CustomerDetailVersion {
	return value === "classic" || value === "v5";
}

export function readCustomerDetailVersion(): CustomerDetailVersion {
	if (typeof window === "undefined") return DEFAULT_CUSTOMER_DETAIL_VERSION;
	try {
		const stored = window.localStorage.getItem(
			CUSTOMER_DETAIL_VERSION_STORAGE_KEY,
		);
		return isCustomerDetailVersion(stored)
			? stored
			: DEFAULT_CUSTOMER_DETAIL_VERSION;
	} catch {
		return DEFAULT_CUSTOMER_DETAIL_VERSION;
	}
}

function localHour(timeZone: string, at: Date): number | null {
	try {
		const part = new Intl.DateTimeFormat("en-US", {
			timeZone,
			hour: "numeric",
			hourCycle: "h23",
		})
			.formatToParts(at)
			.find((entry) => entry.type === "hour")?.value;
		if (part === undefined) return null;
		const hour = Number(part);
		if (!Number.isFinite(hour)) return null;
		return hour === 24 ? 0 : hour;
	} catch {
		return null;
	}
}

export function classifyCustomerWorkingHours(
	timeZone: string,
	now: Date = new Date(),
): CustomerWorkingHours {
	const hour = localHour(timeZone, now);
	if (hour !== null && hour >= 9 && hour < 17) {
		return { status: "working", label: "适宜联系" };
	}
	if (hour !== null && hour >= 17 && hour < 19) {
		return { status: "ending", label: "临近下班" };
	}
	return { status: "off", label: "非工作时段" };
}

function subscribe(onStoreChange: () => void) {
	if (typeof window === "undefined") return () => {};
	function onStorage(event: StorageEvent) {
		if (
			event.key !== CUSTOMER_DETAIL_VERSION_STORAGE_KEY &&
			event.key !== null
		)
			return;
		onStoreChange();
	}
	function onChange() {
		onStoreChange();
	}
	window.addEventListener(CUSTOMER_DETAIL_VERSION_EVENT, onChange);
	window.addEventListener("storage", onStorage);
	return () => {
		window.removeEventListener(CUSTOMER_DETAIL_VERSION_EVENT, onChange);
		window.removeEventListener("storage", onStorage);
	};
}

export function setCustomerDetailVersion(value: CustomerDetailVersion) {
	if (!isCustomerDetailVersion(value)) return;
	if (typeof window === "undefined") return;
	try {
		window.localStorage.setItem(CUSTOMER_DETAIL_VERSION_STORAGE_KEY, value);
	} catch {}
	window.dispatchEvent(new Event(CUSTOMER_DETAIL_VERSION_EVENT));
}

export function useCustomerDetailVersion() {
	const version = useSyncExternalStore(
		subscribe,
		readCustomerDetailVersion,
		() => DEFAULT_CUSTOMER_DETAIL_VERSION,
	);
	return { version, setVersion: setCustomerDetailVersion };
}
