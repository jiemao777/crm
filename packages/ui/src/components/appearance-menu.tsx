"use client";

import ColorPalette from "@carbon/icons-react/es/ColorPalette";
import { Button } from "@crm/ui/components/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { useColorTheme } from "@crm/ui/hooks/use-color-theme";
import { useCustomAccent, useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { COLOR_THEME_PRIMARY } from "@crm/ui/lib/color-theme";
import {
	DEFAULT_LARK_ACCENT,
	isValidHexColor,
	LARK_ACCENT_PRESETS,
	UI_STYLES,
	type UiStyle,
} from "@crm/ui/lib/ui-style";
import { cn } from "@crm/ui/lib/utils";
import { Check } from "lucide-react";
import { useTheme } from "next-themes";
import { useState } from "react";

export type AppearanceLabels = {
	appearance: string;
	mode: string;
	light: string;
	dark: string;
	system: string;
	uiStyleLabel?: string;
	larkLabel?: string;
	classicLabel?: string;
	accentLabel?: string;
	resetLabel?: string;
};

const DEFAULT_STYLE_LABELS: Record<UiStyle, string> = {
	lark: "效率新版",
	classic: "经典原版",
};

function normalizeHex(value: string) {
	const trimmed = value.trim();
	return trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
}

function Segmented<T extends string>({
	value,
	options,
	onChange,
	label,
}: {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
	label: string;
}) {
	return (
		<div
			role="radiogroup"
			aria-label={label}
			className="flex gap-1 rounded-lg bg-muted p-1"
		>
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					role="radio"
					aria-checked={value === option.value}
					onClick={() => onChange(option.value)}
					className={cn(
						"h-7 flex-1 rounded-md px-2 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
						value === option.value
							? "bg-card font-medium text-foreground shadow-2xs"
							: "text-muted-foreground hover:text-foreground",
					)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

export function AppearanceMenu({ labels }: { labels: AppearanceLabels }) {
	const { theme, setTheme } = useTheme();
	const { uiStyle, setUiStyle } = useUiStyle();
	const { accent, setCustomAccent, clearCustomAccent } = useCustomAccent();
	const [draft, setDraft] = useState<string | null>(null);
	const { colorTheme } = useColorTheme();
	const current =
		accent ??
		(uiStyle === "classic" ? COLOR_THEME_PRIMARY[colorTheme] : DEFAULT_LARK_ACCENT);
	const styleTitle = labels.uiStyleLabel ?? "界面风格";
	const styleLabels: Record<UiStyle, string> = {
		lark: labels.larkLabel ?? DEFAULT_STYLE_LABELS.lark,
		classic: labels.classicLabel ?? DEFAULT_STYLE_LABELS.classic,
	};

	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button variant="ghost" size="icon" aria-label={labels.appearance}>
					<ColorPalette />
				</Button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-72 gap-4 p-4">
				<div className="flex flex-col gap-2">
					<span className="font-medium text-xs">{styleTitle}</span>
					<Segmented
						label={styleTitle}
						value={uiStyle}
						options={UI_STYLES.map((style) => ({
							value: style,
							label: styleLabels[style],
						}))}
						onChange={setUiStyle}
					/>
				</div>
				<div className="flex flex-col gap-2">
					<span className="font-medium text-xs">
						{labels.accentLabel ?? "主题主色"}
					</span>
					<div className="grid grid-cols-6 gap-2">
						{LARK_ACCENT_PRESETS.map((preset) => {
							const active = current.toLowerCase() === preset.hex;
							return (
								<button
									key={preset.id}
									type="button"
									title={preset.label}
									aria-label={preset.label}
									aria-pressed={active}
									onClick={() => {
										setDraft(null);
										setCustomAccent(preset.hex);
									}}
									className={cn(
										"flex size-8 items-center justify-center rounded-full text-white outline-none ring-offset-2 ring-offset-popover transition-shadow focus-visible:ring-2 focus-visible:ring-ring",
										active && "ring-2 ring-foreground/60",
									)}
									style={{ backgroundColor: preset.hex }}
								>
									{active ? <Check className="size-4" /> : null}
								</button>
							);
						})}
					</div>
					<div className="flex items-center gap-2">
						<input
							type="color"
							aria-label="选择自定义主色"
							value={current}
							onChange={(event) => {
								setDraft(null);
								setCustomAccent(event.target.value);
							}}
							className="size-8 shrink-0 cursor-pointer rounded-md border border-control-border bg-transparent p-0.5"
						/>
						<input
							type="text"
							aria-label="主色色值"
							spellCheck={false}
							maxLength={7}
							placeholder="#3370ff"
							value={draft ?? current}
							onChange={(event) => {
								const next = normalizeHex(event.target.value);
								setDraft(event.target.value);
								if (isValidHexColor(next)) setCustomAccent(next);
							}}
							onBlur={() => setDraft(null)}
							className="h-8 min-w-0 flex-1 rounded-md border border-control-border bg-card px-2 font-mono text-xs uppercase outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
						/>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={accent === null}
							onClick={() => {
								setDraft(null);
								clearCustomAccent();
							}}
						>
							{labels.resetLabel ?? "重置"}
						</Button>
					</div>
				</div>
				<div className="flex flex-col gap-2">
					<span className="font-medium text-xs">{labels.mode}</span>
					<Segmented
						label={labels.mode}
						value={theme ?? "system"}
						options={[
							{ value: "light", label: labels.light },
							{ value: "dark", label: labels.dark },
							{ value: "system", label: labels.system },
						]}
						onChange={setTheme}
					/>
				</div>
			</PopoverContent>
		</Popover>
	);
}
