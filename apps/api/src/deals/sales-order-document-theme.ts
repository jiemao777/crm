import type ExcelJS from "exceljs";
import { SaxesParser } from "saxes";
import { z } from "zod";

const colorInput = z.object({
	argb: z.string().optional(),
	theme: z.number().int().min(0).max(11).optional(),
	tint: z.number().min(-1).max(1).optional(),
});
const themeSlots = [
	"lt1",
	"dk1",
	"lt2",
	"dk2",
	"accent1",
	"accent2",
	"accent3",
	"accent4",
	"accent5",
	"accent6",
	"hlink",
	"folHlink",
];

function tinted(hex: string, tint: number) {
	if (!tint) return `#${hex}`;
	const channels = [0, 2, 4].map(
		(offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
	);
	const [r = 0, g = 0, b = 0] = channels;
	const maximum = Math.max(r, g, b);
	const minimum = Math.min(r, g, b);
	const difference = maximum - minimum;
	const lightness = (maximum + minimum) / 2;
	const saturation =
		difference === 0 ? 0 : difference / (1 - Math.abs(2 * lightness - 1));
	const hue =
		difference === 0
			? 0
			: maximum === r
				? ((g - b) / difference + 6) % 6
				: maximum === g
					? (b - r) / difference + 2
					: (r - g) / difference + 4;
	const luminance =
		tint < 0 ? lightness * (1 + tint) : lightness * (1 - tint) + tint;
	const chroma = (1 - Math.abs(2 * luminance - 1)) * saturation;
	const secondary = chroma * (1 - Math.abs((hue % 2) - 1));
	const sector = Math.floor(hue);
	const rgb = [
		[chroma, secondary, 0],
		[secondary, chroma, 0],
		[0, chroma, secondary],
		[0, secondary, chroma],
		[secondary, 0, chroma],
		[chroma, 0, secondary],
	][sector] ?? [0, 0, 0];
	const offset = luminance - chroma / 2;
	return `#${rgb
		.map((channel) =>
			Math.round((channel + offset) * 255)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
}

export function salesOrderDocumentTheme(workbook: ExcelJS.Workbook) {
	const themes = z
		.record(z.string(), z.string())
		.safeParse(workbook.model.themes);
	const xml = themes.success ? themes.data.theme1 : undefined;
	const palette = new Map<string, string>();
	if (xml && xml.length <= 1048576) {
		try {
			const parser = new SaxesParser({ xmlns: false });
			const path: string[] = [];
			parser.on("doctype", () => {
				throw new Error("Unsupported theme declaration");
			});
			parser.on("opentag", (tag) => {
				const name = tag.name.split(":").at(-1) ?? "";
				if (
					path.at(-2) === "clrScheme" &&
					(name === "srgbClr" || name === "sysClr")
				) {
					const value =
						name === "srgbClr" ? tag.attributes.val : tag.attributes.lastClr;
					const slot = path.at(-1);
					if (slot && typeof value === "string" && /^[\da-f]{6}$/i.test(value))
						palette.set(slot, value);
				}
				path.push(name);
			});
			parser.on("closetag", () => {
				path.pop();
			});
			parser.write(xml).close();
		} catch {
			palette.clear();
		}
	}
	return (color: Partial<ExcelJS.Color> | undefined) => {
		const parsed = colorInput.safeParse(color);
		if (!parsed.success) return null;
		const { argb, theme, tint = 0 } = parsed.data;
		const slot = theme === undefined ? undefined : themeSlots[theme];
		const hex =
			argb && /^(?:[\da-f]{6}|[\da-f]{8})$/i.test(argb)
				? argb.slice(-6)
				: slot
					? palette.get(slot)
					: undefined;
		return hex ? tinted(hex, tint) : null;
	};
}
