"use client";

import { useSyncExternalStore } from "react";

const key = "crm.customerDrawerSummary";
const changed = "crm:customerDrawerSummary";
type SummaryMode = "compact" | "expanded" | "collapsed";
let mode: SummaryMode = "compact";

function snapshot() {
	try {
		const stored = window.localStorage.getItem(key);
		mode = stored === "expanded" || stored === "collapsed" ? stored : "compact";
	} catch {}
	return mode;
}

function subscribe(notify: () => void) {
	window.addEventListener("storage", notify);
	window.addEventListener(changed, notify);
	return () => {
		window.removeEventListener("storage", notify);
		window.removeEventListener(changed, notify);
	};
}

export function useCustomerDrawerSummary() {
	const current = useSyncExternalStore(
		subscribe,
		snapshot,
		() => "compact" as const,
	);
	const toggle = () => {
		mode = current === "expanded" ? "collapsed" : "expanded";
		try {
			window.localStorage.setItem(key, mode);
		} catch {}
		window.dispatchEvent(new Event(changed));
	};
	return {
		expanded: current !== "collapsed",
		compact: current === "compact",
		toggle,
	};
}
