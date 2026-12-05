export const COLOR_THEMES = [
	"okki",
	"green",
	"blue",
	"violet",
	"orange",
	"rose",
	"graphite",
] as const;

export type ColorTheme = (typeof COLOR_THEMES)[number];

export const COLOR_THEME_PRIMARY: Record<ColorTheme, string> = {
	okki: "#0a6aff",
	green: "#006b4f",
	blue: "#1d4ed8",
	violet: "#6d28d9",
	orange: "#b45309",
	rose: "#be185d",
	graphite: "#525252",
};

export const COLOR_THEME_STORAGE_KEY = "crm-color-theme";
export const DEFAULT_COLOR_THEME: ColorTheme = "okki";

export function isColorTheme(value: unknown): value is ColorTheme {
	return COLOR_THEMES.some((theme) => theme === value);
}

export const COLOR_THEME_SCRIPT = `(()=>{try{const value=localStorage.getItem(${JSON.stringify(COLOR_THEME_STORAGE_KEY)});document.documentElement.setAttribute("data-color-theme",${JSON.stringify(COLOR_THEMES)}.includes(value)?value:${JSON.stringify(DEFAULT_COLOR_THEME)})}catch{document.documentElement.setAttribute("data-color-theme",${JSON.stringify(DEFAULT_COLOR_THEME)})}})()`;
