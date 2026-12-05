import { z } from "zod";

const document = z.object({
	id: z
		.string()
		.min(1)
		.max(100)
		.refine((value) => value.trim() === value),
	name: z.string().min(1).max(255),
	version: z.number().int().positive(),
});

export function customerDocumentUploadReceipt(
	raw: unknown,
	names: string[],
	folder: boolean,
): { id: string; name: string }[] | null {
	if (!names.length || new Set(names).size !== names.length) return null;
	if (!folder) {
		const parsed = document.safeParse(raw);
		return parsed.success &&
			names.length === 1 &&
			parsed.data.name === names[0]?.trim()
			? [{ id: parsed.data.id, name: parsed.data.name }]
			: null;
	}
	const parsed = z
		.object({
			documents: z.array(document.extend({ relativePath: z.string().min(1) })),
		})
		.safeParse(raw);
	if (!parsed.success || parsed.data.documents.length !== names.length)
		return null;
	const rows = parsed.data.documents;
	if (
		new Set(rows.map((row) => row.id)).size !== rows.length ||
		new Set(rows.map((row) => row.relativePath)).size !== rows.length
	)
		return null;
	const expected = new Set(names);
	if (
		rows.some(
			(row) =>
				!expected.has(row.relativePath) ||
				row.name !== row.relativePath.split("/").at(-1),
		)
	)
		return null;
	return rows.map(({ id, name }) => ({ id, name }));
}
