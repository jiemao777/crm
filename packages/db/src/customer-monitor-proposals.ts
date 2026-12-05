import { z } from "zod";

export const monitorProfileFields = [
	"name",
	"phone",
	"website",
	"customerType",
	"address",
	"industry",
	"country",
	"city",
	"description",
] as const;
export const monitorProposals = z
	.array(
		z.object({
			field: z.enum(monitorProfileFields),
			currentValue: z.string().nullable(),
			proposedValue: z.string().trim().min(1).max(2000),
			evidenceId: z.string().min(1),
			quote: z.string().min(1).max(2000),
		}),
	)
	.max(9);

export function validateMonitorProposals(
	value: unknown,
	facts: Array<{
		id: string;
		type: string;
		at: string;
		data: Record<string, unknown>;
	}>,
	checkedAt: Date,
) {
	const proposals = monitorProposals.parse(value);
	const company = facts.find((row) => row.type === "company");
	const fields = new Set<string>();
	for (const proposal of proposals) {
		const source = facts.find(
			(row) =>
				row.id === proposal.evidenceId &&
				["mail", "activity"].includes(row.type),
		);
		const content = source
			? [source.data.body, source.data.snippet]
					.filter((value) => typeof value === "string")
					.join("\n")
			: "";
		if (
			!company ||
			fields.has(proposal.field) ||
			(company.data[proposal.field] ?? null) !== proposal.currentValue ||
			proposal.currentValue === proposal.proposedValue ||
			!source ||
			Date.parse(source.at) < checkedAt.getTime() - 30 * 86_400_000 ||
			!content.includes(proposal.quote)
		)
			throw new Error("Profile proposal is not grounded in current records");
		if (
			facts.some(
				(row) =>
					row.type === "history" &&
					Date.parse(row.at) > Date.parse(source.at) &&
					Array.isArray(row.data.changes) &&
					row.data.changes.some(
						(change) =>
							change &&
							typeof change === "object" &&
							"field" in change &&
							change.field === proposal.field,
					),
			)
		)
			throw new Error("A newer field edit supersedes this communication");
		if (proposal.field === "customerType") {
			if (
				!{
					LEAD: /lead|线索/i,
					BUYER: /buyer|采购商|买家/i,
					DISTRIBUTOR: /distributor|分销商|经销商/i,
					AGENT: /agent|代理商/i,
					CUSTOMER: /customer|客户/i,
				}[proposal.proposedValue]?.test(proposal.quote)
			)
				throw new Error("Invalid customer type");
		} else if (!proposal.quote.includes(proposal.proposedValue))
			throw new Error("Proposed value is absent from its source quote");
		if (
			proposal.field === "website" &&
			!/^https?:\/\/[^\s]+$/i.test(proposal.proposedValue)
		)
			throw new Error("Invalid website");
		if (
			["industry", "country", "city"].includes(proposal.field) &&
			proposal.proposedValue.length > 100
		)
			throw new Error("Profile value is too long");
		fields.add(proposal.field);
	}
	return proposals;
}
