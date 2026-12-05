export const UI_STYLES = ["classic", "lark"] as const;

export type UiStyle = (typeof UI_STYLES)[number];

export const UI_STYLE_STORAGE_KEY = "crm-ui-style";
export const DEFAULT_UI_STYLE: UiStyle = "lark";

export const CUSTOM_ACCENT_STORAGE_KEY = "crm-custom-accent";
export const DEFAULT_LARK_ACCENT = "#3370ff";

export const LARK_ACCENT_PRESETS = [
	{ id: "lark-blue", label: "飞书蓝", hex: "#3370ff" },
	{ id: "indigo", label: "极客靛", hex: "#4e5cf6" },
	{ id: "emerald", label: "翡翠绿", hex: "#00b42a" },
	{ id: "amber", label: "琥珀橙", hex: "#ff7d00" },
	{ id: "rose", label: "玫瑰红", hex: "#f53f3f" },
	{ id: "slate", label: "石墨灰", hex: "#334155" },
] as const;

export function isUiStyle(value: unknown): value is UiStyle {
	return UI_STYLES.some((style) => style === value);
}

export function isValidHexColor(value: unknown): value is string {
	return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

export const UI_STYLE_SCRIPT = `(()=>{const root=document.documentElement;try{const style=localStorage.getItem(${JSON.stringify(UI_STYLE_STORAGE_KEY)});root.setAttribute("data-ui-style",${JSON.stringify(UI_STYLES)}.includes(style)?style:${JSON.stringify(DEFAULT_UI_STYLE)});const accent=localStorage.getItem(${JSON.stringify(CUSTOM_ACCENT_STORAGE_KEY)});if(accent&&/^#[0-9a-fA-F]{6}$/.test(accent))root.style.setProperty("--custom-accent",accent)}catch{root.setAttribute("data-ui-style",${JSON.stringify(DEFAULT_UI_STYLE)})}})()`;
