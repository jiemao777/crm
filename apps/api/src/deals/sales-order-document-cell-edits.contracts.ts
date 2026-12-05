import { z } from "zod";

const border = z
	.object({
		style: z.enum([
			"thin",
			"medium",
			"thick",
			"double",
			"dotted",
			"dashed",
			"hair",
			"dashDot",
			"dashDotDot",
			"mediumDashed",
			"mediumDashDot",
			"mediumDashDotDot",
			"slantDashDot",
		]),
		color: z.string().regex(/^#[0-9a-f]{6}$/i),
	})
	.strict()
	.nullable();
const borders = z
	.object({
		top: border.optional(),
		right: border.optional(),
		bottom: border.optional(),
		left: border.optional(),
	})
	.strict()
	.refine((value) => Object.values(value).some((side) => side !== undefined));

const cellStyle = z
	.object({
		bold: z.boolean().optional(),
		italic: z.boolean().optional(),
		underline: z.boolean().optional(),
		strike: z.boolean().optional(),
		fontSize: z.number().min(1).max(409).optional(),
		rowHeight: z.number().min(1).max(409.5).optional(),
		columnWidth: z.number().min(1).max(255).optional(),
		numberFormat: z.string().min(1).max(255).optional(),
		fontFamily: z.string().trim().min(1).max(100).optional(),
		textColor: z
			.string()
			.regex(/^#[0-9a-f]{6}$/i)
			.nullable()
			.optional(),
		fillColor: z
			.string()
			.regex(/^#[0-9a-f]{6}$/i)
			.nullable()
			.optional(),
		horizontal: z.enum(["left", "center", "right", "justify"]).optional(),
		vertical: z.enum(["top", "middle", "bottom"]).optional(),
		wrapText: z.boolean().optional(),
		borders: borders.optional(),
	})
	.strict()
	.refine(
		(style) => Object.values(style).some((value) => value !== undefined),
		"Empty style edit",
	);

export const salesOrderDocumentCellEdits = z
	.array(
		z
			.object({
				sheet: z.string().min(1).max(31),
				address: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/),
				value: z
					.union([
						z.string().max(32767),
						z.number().min(-999999999999999).max(999999999999999),
						z.boolean(),
						z.null(),
						z
							.object({
								formula: z
									.string()
									.trim()
									.min(1)
									.max(8192)
									.refine(
										(value) => !value.startsWith("="),
										"Formula must omit the leading equals sign",
									),
							})
							.strict(),
					])
					.optional(),
				style: cellStyle.optional(),
				freeze: z.boolean().optional(),
				merge: z
					.object({
						endAddress: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/),
						discardOtherValues: z.boolean().default(false),
					})
					.strict()
					.nullable()
					.optional(),
			})
			.strict()
			.refine(
				(edit) =>
					edit.value !== undefined ||
					edit.style !== undefined ||
					edit.freeze !== undefined ||
					edit.merge !== undefined,
				"Empty cell edit",
			),
	)
	.min(1)
	.max(200)
	.refine((edits) => {
		const sheets = edits
			.filter((edit) => edit.freeze !== undefined)
			.map((edit) => edit.sheet);
		return new Set(sheets).size === sheets.length;
	}, "Conflicting freeze edits")
	.refine(
		(edits) =>
			new Set(edits.map((edit) => JSON.stringify([edit.sheet, edit.address])))
				.size === edits.length,
		"Duplicate cell edits",
	)
	.refine((edits) => {
		const dimensions = new Map<string, number>();
		for (const edit of edits) {
			for (const kind of ["rowHeight", "columnWidth"] as const) {
				const value = edit.style?.[kind];
				if (value === undefined) continue;
				const position =
					kind === "rowHeight"
						? edit.address.replace(/^[A-Z]+/, "")
						: edit.address.replace(/[0-9]+$/, "");
				const key = JSON.stringify([edit.sheet, kind, position]);
				if (dimensions.has(key) && dimensions.get(key) !== value) return false;
				dimensions.set(key, value);
			}
		}
		return true;
	}, "Conflicting row height or column width edits");
