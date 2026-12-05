import { z } from "zod";

export const customerTimelineCursor = z
	.object({
		createdAt: z.iso.datetime(),
		source: z.enum(["CUSTOMER", "POOL"]),
		id: z.string().min(1).max(100),
	})
	.strict();
export type CustomerTimelineCursor = z.infer<typeof customerTimelineCursor>;
type Entry = {
	id: string;
	createdAt: Date;
	source: CustomerTimelineCursor["source"];
};

export function customerTimelineBoundary(
	source: Entry["source"],
	cursor?: CustomerTimelineCursor | null,
) {
	if (!cursor) return {};
	const createdAt = new Date(cursor.createdAt);
	return {
		OR: [
			{ createdAt: { lt: createdAt } },
			...(source < cursor.source ? [{ createdAt }] : []),
			...(source === cursor.source
				? [{ createdAt, id: { lt: cursor.id } }]
				: []),
		],
	};
}

export function customerTimelinePage<S extends readonly (readonly Entry[])[]>(
	streams: S,
	pageSize: number,
) {
	if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 200)
		throw new Error("Invalid timeline page size");
	const entries = (streams.flat() as S[number][number][]).sort(
		(left, right) =>
			right.createdAt.getTime() - left.createdAt.getTime() ||
			(left.source === right.source
				? 0
				: left.source < right.source
					? 1
					: -1) ||
			(left.id === right.id ? 0 : left.id < right.id ? 1 : -1),
	);
	const rows = entries.slice(0, pageSize);
	const last = rows.at(-1);
	return {
		rows,
		nextCursor:
			entries.length > pageSize && last
				? {
						createdAt: last.createdAt.toISOString(),
						source: last.source,
						id: last.id,
					}
				: null,
	};
}
