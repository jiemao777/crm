"use client";

import { useSyncExternalStore } from "react";

function status() {
	return typeof Notification === "undefined" || !window.isSecureContext
		? "unsupported"
		: Notification.permission;
}

const listeners = new Set<() => void>();

export function refreshNotificationPermission() {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	window.addEventListener("focus", listener);
	document.addEventListener("visibilitychange", listener);
	return () => {
		listeners.delete(listener);
		window.removeEventListener("focus", listener);
		document.removeEventListener("visibilitychange", listener);
	};
}

export function useNotificationPermission() {
	return useSyncExternalStore(subscribe, status, () => "unsupported");
}

export async function requestNotificationPermission() {
	try {
		await Notification.requestPermission();
	} finally {
		refreshNotificationPermission();
	}
}
