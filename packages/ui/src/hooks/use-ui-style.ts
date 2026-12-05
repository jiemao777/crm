"use client";

import {
	CUSTOM_ACCENT_STORAGE_KEY,
	DEFAULT_UI_STYLE,
	isUiStyle,
	isValidHexColor,
	UI_STYLE_STORAGE_KEY,
	type UiStyle,
} from "@crm/ui/lib/ui-style";
import { useSyncExternalStore } from "react";

const STYLE_EVENT = "crm-ui-style-change";
const ACCENT_EVENT = "crm-custom-accent-change";

function readStyle(): UiStyle {
	const value = document.documentElement.getAttribute("data-ui-style");
	return isUiStyle(value) ? value : DEFAULT_UI_STYLE;
}

function readAccent(): string | null {
	const value = document.documentElement.style
		.getPropertyValue("--custom-accent")
		.trim();
	return isValidHexColor(value) ? value.toLowerCase() : null;
}

function subscribeStyle(onChange: () => void) {
	if (!isUiStyle(document.documentElement.getAttribute("data-ui-style"))) {
		let value: UiStyle = DEFAULT_UI_STYLE;
		try {
			const stored = localStorage.getItem(UI_STYLE_STORAGE_KEY);
			if (isUiStyle(stored)) value = stored;
		} catch {}
		document.documentElement.setAttribute("data-ui-style", value);
		onChange();
	}
	function onStorage(event: StorageEvent) {
		if (event.key !== UI_STYLE_STORAGE_KEY && event.key !== null) return;
		document.documentElement.setAttribute(
			"data-ui-style",
			isUiStyle(event.newValue) ? event.newValue : DEFAULT_UI_STYLE,
		);
		onChange();
	}
	window.addEventListener(STYLE_EVENT, onChange);
	window.addEventListener("storage", onStorage);
	return () => {
		window.removeEventListener(STYLE_EVENT, onChange);
		window.removeEventListener("storage", onStorage);
	};
}

function subscribeAccent(onChange: () => void) {
	function onStorage(event: StorageEvent) {
		if (event.key !== CUSTOM_ACCENT_STORAGE_KEY && event.key !== null) return;
		if (isValidHexColor(event.newValue)) {
			document.documentElement.style.setProperty(
				"--custom-accent",
				event.newValue.toLowerCase(),
			);
		} else {
			document.documentElement.style.removeProperty("--custom-accent");
		}
		onChange();
	}
	window.addEventListener(ACCENT_EVENT, onChange);
	window.addEventListener("storage", onStorage);
	return () => {
		window.removeEventListener(ACCENT_EVENT, onChange);
		window.removeEventListener("storage", onStorage);
	};
}

export function setUiStyle(value: UiStyle) {
	if (!isUiStyle(value)) return;
	document.documentElement.setAttribute("data-ui-style", value);
	try {
		localStorage.setItem(UI_STYLE_STORAGE_KEY, value);
	} catch {}
	window.dispatchEvent(new Event(STYLE_EVENT));
}

export function setCustomAccent(hex: string) {
	if (!isValidHexColor(hex)) return;
	const normalized = hex.toLowerCase();
	document.documentElement.style.setProperty("--custom-accent", normalized);
	try {
		localStorage.setItem(CUSTOM_ACCENT_STORAGE_KEY, normalized);
	} catch {}
	window.dispatchEvent(new Event(ACCENT_EVENT));
}

export function clearCustomAccent() {
	document.documentElement.style.removeProperty("--custom-accent");
	try {
		localStorage.removeItem(CUSTOM_ACCENT_STORAGE_KEY);
	} catch {}
	window.dispatchEvent(new Event(ACCENT_EVENT));
}

export function useUiStyle() {
	const uiStyle = useSyncExternalStore(
		subscribeStyle,
		readStyle,
		() => DEFAULT_UI_STYLE,
	);
	return { uiStyle, setUiStyle };
}

export function useCustomAccent() {
	const accent = useSyncExternalStore(subscribeAccent, readAccent, () => null);
	return { accent, setCustomAccent, clearCustomAccent };
}
