import ExcelJS from "exceljs";

function rgb(color: Partial<ExcelJS.Color> | undefined) {
	const argb = color?.argb;
	return argb && /^(?:[\da-f]{6}|[\da-f]{8})$/i.test(argb)
		? `#${argb.slice(-6)}`
		: null;
}

function border(
	value: Partial<ExcelJS.Border> | undefined,
	resolveColor: typeof rgb,
) {
	if (!value?.style) return null;
	const style =
		value.style === "double"
			? "double"
			: value.style.includes("Dot") ||
					value.style === "dotted" ||
					value.style === "hair"
				? "dotted"
				: value.style.includes("Dash") || value.style === "dashed"
					? "dashed"
					: "solid";
	const width =
		value.style === "thick" || value.style === "double"
			? 3
			: value.style.startsWith("medium")
				? 2
				: 1;
	return { style, width, color: resolveColor(value.color) ?? "#000000" };
}

export function salesOrderDocumentFontStyle(
	font: Partial<ExcelJS.Font> | undefined,
	resolveColor: typeof rgb = rgb,
) {
	return {
		bold: font?.bold === true,
		italic: font?.italic === true,
		underline: !!font?.underline && font.underline !== "none",
		strike: font?.strike === true,
		fontSize: Number.isFinite(font?.size)
			? Math.max(1, Math.min(409, font?.size ?? 11))
			: 11,
		fontFamily: (font?.name ?? "Calibri").slice(0, 100),
		textColor: resolveColor(font?.color),
	};
}

export function salesOrderDocumentCellStyle(
	cell: ExcelJS.Cell,
	resolveColor: typeof rgb = rgb,
) {
	const horizontal =
		cell.alignment?.horizontal ??
		(cell.effectiveType === ExcelJS.ValueType.Number ||
		cell.effectiveType === ExcelJS.ValueType.Date
			? "right"
			: "left");
	const vertical = cell.alignment?.vertical;
	return {
		...salesOrderDocumentFontStyle(cell.font, resolveColor),
		fillColor:
			cell.fill?.type === "pattern" && cell.fill.pattern === "solid"
				? resolveColor(cell.fill.fgColor)
				: null,
		horizontal:
			horizontal === "center" || horizontal === "centerContinuous"
				? "center"
				: horizontal === "right"
					? "right"
					: horizontal === "justify" || horizontal === "distributed"
						? "justify"
						: "left",
		vertical:
			vertical === "top" ? "top" : vertical === "middle" ? "middle" : "bottom",
		wrapText: cell.alignment?.wrapText === true,
		borders: {
			top: border(cell.border?.top, resolveColor),
			right: border(cell.border?.right, resolveColor),
			bottom: border(cell.border?.bottom, resolveColor),
			left: border(cell.border?.left, resolveColor),
		},
	};
}
