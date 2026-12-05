import { z } from "zod";

const columnId = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/);

export const customerListView = z
	.string()
	.regex(
		/^(scope:(mine|all|followed)|dimension:(group|contactWindow|customerStage|continent)|pool:(all|followed)|monitor:(poolSoon|FOLLOW_UP|QUOTE|NEGOTIATING|BLOCKED|PROFILE_CHANGED|DORMANT|HIGH|MEDIUM|LOW|NONE):(all|mine)|segment:[A-Za-z0-9_-]{1,64})$/,
	);

export const customerListPreferenceViewInput = z.object({
	view: customerListView,
});

export const customerListPreferenceInput = z.object({
	view: customerListView,
	hiddenColumns: z
		.array(columnId)
		.max(230)
		.transform((values) => [...new Set(values)]),
	sort: columnId.nullable(),
	columnOrder: z
		.array(columnId)
		.max(230)
		.transform((values) => [...new Set(values)])
		.optional(),
	dir: z.enum(["asc", "desc"]).nullable(),
	version: z.number().int().min(1).nullable(),
	applyToOtherViews: z.boolean().default(false),
});
