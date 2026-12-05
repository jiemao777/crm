"use client";

import {
	COLOR_THEME_STORAGE_KEY,
	type ColorTheme,
	DEFAULT_COLOR_THEME,
	isColorTheme,
} from "@crm/ui/lib/color-theme";
import { useSyncExternalStore } from "react";

const CHANGE_EVENT = "crm-color-theme-change";

function getSnapshot(): ColorTheme {
	const value = document.documentElement.getAttribute("data-color-theme");
	return isColorTheme(value) ? value : DEFAULT_COLOR_THEME;
}

function getServerSnapshot(): ColorTheme {
	return DEFAULT_COLOR_THEME;
}

function subscribe(onChange: () => void) {
	if (
		!isColorTheme(document.documentElement.getAttribute("data-color-theme"))
	) {
		let value: ColorTheme = DEFAULT_COLOR_THEME;
		try {
			const stored = localStorage.getItem(COLOR_THEME_STORAGE_KEY);
			if (isColorTheme(stored)) value = stored;
		} catch {}
		document.documentElement.setAttribute("data-color-theme", value);
		onChange();
	}
	function onStorage(event: StorageEvent) {
		if (event.key !== COLOR_THEME_STORAGE_KEY && event.key !== null) return;
		const value = isColorTheme(event.newValue)
			? event.newValue
			: DEFAULT_COLOR_THEME;
		document.documentElement.setAttribute("data-color-theme", value);
		onChange();
	}

	window.addEventListener(CHANGE_EVENT, onChange);
	window.addEventListener("storage", onStorage);
	return () => {
		window.removeEventListener(CHANGE_EVENT, onChange);
		window.removeEventListener("storage", onStorage);
	};
}

export function setColorTheme(value: string) {
	if (!isColorTheme(value)) return;
	document.documentElement.setAttribute("data-color-theme", value);
	try {
		localStorage.setItem(COLOR_THEME_STORAGE_KEY, value);
	} catch {
		window.dispatchEvent(new Event(CHANGE_EVENT));
		return;
	}
	window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useColorTheme() {
	const colorTheme = useSyncExternalStore(
		subscribe,
		getSnapshot,
		getServerSnapshot,
	);
	return { colorTheme, setColorTheme };
}
