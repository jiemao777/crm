import { type Db, type Prisma } from "@crm/db";
import type { CustomerFollowUpEvent } from "@crm/db/customer-follow-rules";
import { readableMailMessages } from "@crm/db/mail-access";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { customerFollowRulesSaveInput } from "./customer-follow-rules.contracts";
import { customerConfiguredFollowUpFacts } from "./customer-follow-up-facts";
import { customerLatestFollowUpFact } from "./customer-follow-up-latest-fact";

export async function customerTaskFollowUpSummary(
	tx: Prisma.TransactionClient,
	userId: string,
	companyIds: string[],
	companyScope: Prisma.CompanyWhereInput,
	now: Date,
) {
	const settings = await tx.customerFollowRuleSettings.findUnique({
		where: { section: "FOLLOW_UP" },
	});
	const selection = settings
		? customerFollowRulesSaveInput.safeParse({
				section: "FOLLOW_UP",
				version: settings.version,
				events: settings.events,
			})
		: null;
	const events =
		selection?.success && selection.data.section === "FOLLOW_UP"
			? selection.data.events
			: null;
	const status = !settings
		? ("UNCONFIGURED" as const)
		: !events
			? ("INVALID" as const)
			: customerConfiguredFollowUpFacts(events, now, now).unsupported.length
				? ("UNAVAILABLE" as const)
				: ("AVAILABLE" as const);
	const facts = new Map<
		string,
		{ source: CustomerFollowUpEvent; at: Date } | null
	>();
	if (events && status === "AVAILABLE" && companyIds.length) {
		const inherited = currentAccess();
		const activityScope = await new AccessService(tx as Db).scope(
			userId,
			"followup",
			"read",
		);
		const visibility = {
			mail: {
				AND: [
					readableMailMessages(userId),
					{ deletedAt: null },
					...(inherited?.scopes.EmailMessage
						? [inherited.scopes.EmailMessage]
						: []),
				],
			} satisfies Prisma.EmailMessageWhereInput,
			activity: {
				AND: [
					activityScope,
					...(inherited?.scopes.Activity ? [inherited.scopes.Activity] : []),
				],
			} satisfies Prisma.ActivityWhereInput,
		};
		const unique = [...new Set(companyIds)];
		for (let offset = 0; offset < unique.length; offset += 10) {
			await Promise.all(
				unique.slice(offset, offset + 10).map(async (companyId) => {
					const fact = await customerLatestFollowUpFact(
						tx,
						companyId,
						companyScope,
						events,
						now,
						visibility,
					);
					facts.set(
						companyId,
						fact ? { source: fact.source, at: fact.at } : null,
					);
				}),
			);
		}
	}
	return { facts, status };
}
