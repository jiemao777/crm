type Rgb = { r: number; g: number; b: number };

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHexColor(value: string | null | undefined) {
	if (!value) return null;
	const match = HEX.exec(value.trim());
	if (!match) return null;
	const raw = match[1] ?? "";
	const full =
		raw.length === 3
			? raw
					.split("")
					.map((part) => part + part)
					.join("")
			: raw;
	return `#${full.toLowerCase()}`;
}

function parse(value: string): Rgb | null {
	const normalized = normalizeHexColor(value);
	if (!normalized) return null;
	return {
		r: Number.parseInt(normalized.slice(1, 3), 16),
		g: Number.parseInt(normalized.slice(3, 5), 16),
		b: Number.parseInt(normalized.slice(5, 7), 16),
	};
}

function toHex({ r, g, b }: Rgb) {
	const channel = (value: number) =>
		Math.max(0, Math.min(255, Math.round(value)))
			.toString(16)
			.padStart(2, "0");
	return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function linear(channel: number) {
	const value = channel / 255;
	return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color: string) {
	const rgb = parse(color);
	if (!rgb) return 0;
	return (
		0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b)
	);
}

export function contrastRatio(first: string, second: string) {
	const a = relativeLuminance(first);
	const b = relativeLuminance(second);
	const lighter = Math.max(a, b);
	const darker = Math.min(a, b);
	return (lighter + 0.05) / (darker + 0.05);
}

export function stageTextColor(background: string) {
	return relativeLuminance(background) > 0.38 ? "#1f1f1f" : "#ffffff";
}

export function tintColor(color: string, background: string, ratio: number) {
	const foreground = parse(color);
	const base = parse(background);
	if (!foreground || !base) return background;
	return toHex({
		r: foreground.r * ratio + base.r * (1 - ratio),
		g: foreground.g * ratio + base.g * (1 - ratio),
		b: foreground.b * ratio + base.b * (1 - ratio),
	});
}

export function readableTagText(color: string, background: string) {
	const rgb = parse(color);
	if (!rgb) return color;
	const lighten = relativeLuminance(background) < 0.5;
	let current = rgb;
	for (let step = 0; step < 24; step += 1) {
		const candidate = toHex(current);
		if (contrastRatio(candidate, background) >= 4.5) return candidate;
		current = lighten
			? {
					r: current.r + (255 - current.r) * 0.12,
					g: current.g + (255 - current.g) * 0.12,
					b: current.b + (255 - current.b) * 0.12,
				}
			: {
					r: current.r * 0.9,
					g: current.g * 0.9,
					b: current.b * 0.9,
				};
	}
	return lighten ? "#ffffff" : "#000000";
}
