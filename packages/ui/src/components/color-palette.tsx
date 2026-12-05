"use client";

import { useRef } from "react";
import { Button } from "./button";

export function ColorPalette({
	colors,
	value,
	onValueChange,
	label,
	disabled = false,
}: {
	colors: readonly string[];
	value: string | null;
	onValueChange: (color: string) => void;
	label: string;
	disabled?: boolean;
}) {
	const buttons = useRef<(HTMLButtonElement | null)[]>([]);
	const selected = colors.indexOf(value ?? "");
	return (
		<div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
			{colors.map((color, index) => (
				<Button
					key={color}
					ref={(element) => { buttons.current[index] = element; }}
					type="button"
					variant="ghost"
					size="icon"
					role="radio"
					aria-label={color}
					aria-checked={value === color}
					tabIndex={index === Math.max(0, selected) ? 0 : -1}
					disabled={disabled}
					onClick={() => onValueChange(color)}
					onKeyDown={(event) => {
						let next: number;
						if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % colors.length;
						else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + colors.length) % colors.length;
						else if (event.key === "Home") next = 0;
						else if (event.key === "End") next = colors.length - 1;
						else return;
						event.preventDefault();
						const nextColor = colors[next];
						if (nextColor) { onValueChange(nextColor); buttons.current[next]?.focus(); }
					}}
				>
					<span className={`size-5 rounded-sm border ${value === color ? "ring-2 ring-ring ring-offset-2 ring-offset-background" : ""}`} style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(color) ? color : "transparent" }} />
				</Button>
			))}
		</div>
	);
}
