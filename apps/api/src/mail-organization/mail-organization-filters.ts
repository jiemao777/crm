import { Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { BadRequestException } from "@nestjs/common";
import { personalMailWhere } from "../mail/mail-personal-state";
import type {
	MailCondition,
	OrganizationSearch,
} from "./mail-organization.contracts";

export function mailConditionWhere(
	condition: MailCondition,
): Prisma.EmailMessageWhereInput {
	const text = {
		[condition.operator === "exact" ? "equals" : "contains"]: condition.value,
		mode: "insensitive" as const,
	};
	if (condition.field === "from") return { fromEmail: text };
	if (condition.field === "subject") return { subject: text };
	if (condition.field === "body") return { body: text };
	if (condition.field === "attachment")
		return { attachments: { some: { filename: text } } };
	if (condition.field === "direction")
		return {
			direction: {
				in: (["INBOUND", "OUTBOUND"] as const).filter((value) =>
					condition.operator === "exact"
						? value === condition.value.toUpperCase()
						: value.includes(condition.value.toUpperCase()),
				),
			},
		};
	throw new BadRequestException(
		"Recipient matching requires the organization search endpoint.",
	);
}
export function organizationScopeWhere(
	userId: string,
	input: OrganizationSearch,
	folderIds: string[] = [],
): Prisma.EmailMessageWhereInput {
	const filters: Prisma.EmailMessageWhereInput[] = [
		readableMailMessages(userId),
		personalMailWhere(userId, input.state),
	];
	if (input.folderId)
		filters.push({
			personalStates: { some: { userId, folderId: { in: folderIds } } },
		});
	if (input.labelIds.length) {
		const labels = input.labelIds.map((labelId) => ({
			personalLabels: { some: { userId, labelId } },
		}));
		filters.push(input.labelMatch === "ANY" ? { OR: labels } : { AND: labels });
	}
	if (input.mailboxAccountId)
		filters.push({
			syncs: { some: { userId, mailboxAccountId: input.mailboxAccountId } },
		});
	return { AND: filters };
}
const compare = (expression: Prisma.Sql, condition: MailCondition) =>
	condition.operator === "exact"
		? Prisma.sql`lower(coalesce(${expression}, '')) = lower(${condition.value})`
		: Prisma.sql`strpos(lower(coalesce(${expression}, '')), lower(${condition.value})) > 0`;
export function mailConditionSql(condition: MailCondition): Prisma.Sql {
	if (condition.field === "to")
		return Prisma.sql`EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m."recipients") = 'array' THEN m."recipients" ELSE '[]'::jsonb END) r WHERE ${compare(Prisma.sql`r->>'email'`, condition)})`;
	if (condition.field === "attachment")
		return Prisma.sql`EXISTS (SELECT 1 FROM "emailAttachment" a WHERE a."messageId" = m.id AND ${compare(Prisma.sql`a.filename`, condition)})`;
	const expression =
		condition.field === "from"
			? Prisma.sql`m."fromEmail"`
			: condition.field === "subject"
				? Prisma.sql`m.subject`
				: condition.field === "body"
					? Prisma.sql`m.body`
					: Prisma.sql`m.direction::text`;
	return compare(expression, condition);
}
export function organizationSearchSql(
	input: OrganizationSearch,
	visibleMessageIds: string[],
): Prisma.Sql {
	const filters = [
		visibleMessageIds.length
			? Prisma.sql`m.id IN (${Prisma.join(visibleMessageIds)})`
			: Prisma.sql`false`,
	];
	if (input.conditions.length)
		filters.push(
			Prisma.sql`(${Prisma.join(input.conditions.map(mailConditionSql), input.match === "ANY" ? " OR " : " AND ")})`,
		);
	return Prisma.sql`SELECT m.id, m."sentAt" FROM "emailMessage" m WHERE ${Prisma.join(filters, " AND ")} ORDER BY m."sentAt" DESC, m.id DESC LIMIT ${visibleMessageIds.length}`;
}
