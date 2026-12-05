import { db } from "@crm/db";
import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { assertAgentWrite } from "../lib/access";

const SEGMENT_FILTER_DEFAULTS = {
	q: "",
	scope: "all",
	owner: "all",
	industry: "all",
	country: "all",
	continent: "all",
	contactWindow: "all",
	customerType: "all",
	businessType: "all",
	customerStage: "all",
	enrichment: "all",
	source: "all",
	leadSource: "all",
	group: "all",
	tag: "all",
} as const;

const filterValue = z.string().trim().max(100);

export default defineTool({
	description:
		"Save a customer segment (客群) for the rep, marked as an AI segment with the reason it exists. Use it after you have worked out which saved customer filters express what the rep asked for, for example customers with no contact in 30 days, or customers grouped by one industry. The rep must confirm before it runs; it only writes the segment, never customers. Never invent filters the rep did not ask for, and leave a filter as its default when the rep did not mention it.",
	approval: always(),
	inputSchema: z.object({
		name: z
			.string()
			.trim()
			.min(1)
			.max(32)
			.describe("Segment name the rep will see in My segments."),
		note: z
			.string()
			.trim()
			.min(1)
			.max(300)
			.describe(
				"One sentence on why this segment exists, in the rep's language. Shown under the name.",
			),
		filters: z
			.object({
				q: filterValue.optional(),
				scope: filterValue.optional(),
				owner: filterValue.optional(),
				industry: filterValue.optional(),
				country: filterValue.optional(),
				continent: filterValue.optional(),
				contactWindow: filterValue.optional(),
				customerType: filterValue.optional(),
				businessType: filterValue.optional(),
				customerStage: filterValue.optional(),
				enrichment: filterValue.optional(),
				source: filterValue.optional(),
				leadSource: filterValue.optional(),
				group: filterValue.optional(),
				tag: filterValue.optional(),
			})
			.strict()
			.optional()
			.describe(
				"Only the filters the rep asked for. Unset filters stay at their default (all).",
			),
	}),
	async execute(input, ctx) {
		const userId =
			typeof ctx.session?.auth?.current?.principalId === "string"
				? ctx.session.auth.current.principalId
				: null;
		if (!userId)
			return {
				created: false as const,
				reason: "The current rep is unknown, so no segment was saved.",
			};
		const name = input.name.trim();
		const normalizedName = name.normalize("NFKC").toLocaleLowerCase("en-US");
		const filters = { ...SEGMENT_FILTER_DEFAULTS, ...(input.filters ?? {}) };
		const saved = await db.$transaction(async (tx) => {
			await assertAgentWrite(ctx.session, {}, tx);
			const existing = await tx.customerSegment.findUnique({
				where: { userId_normalizedName: { userId, normalizedName } },
				select: { id: true, version: true },
			});
			if (existing)
				return tx.customerSegment.update({
					where: { id: existing.id },
					data: {
						name,
						kind: "AI",
						note: input.note.trim(),
						filters,
						version: { increment: 1 },
					},
					select: { id: true, name: true, kind: true, note: true },
				});
			return tx.customerSegment.create({
				data: {
					userId,
					name,
					normalizedName,
					kind: "AI",
					note: input.note.trim(),
					filters,
				},
				select: { id: true, name: true, kind: true, note: true },
			});
		});
		return {
			created: true as const,
			segment: {
				id: saved.id,
				name: saved.name,
				kind: saved.kind,
				note: saved.note,
				filters,
			},
		};
	},
});
