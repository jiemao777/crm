import { type Db, Prisma } from "@crm/db";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	AccessService,
	type RequestAuthorization,
} from "../access/access.service";
import { currentAccess } from "../access/access-context";

export type CorrespondenceIdentity =
	| "CUSTOMER"
	| "COLLEAGUE"
	| "ADDRESS_BOOK"
	| "OTHER";

export async function correspondenceQuery(
	db: Db,
	userId: string,
	source = Prisma.empty,
	where = Prisma.empty,
	authorization?: RequestAuthorization,
) {
	const active = currentAccess();
	const context =
		active?.userId === userId &&
		active.resource === "mail" &&
		active.action === "read"
			? active
			: await new AccessService(db).requestContext(
					userId,
					"google.threads",
					false,
					authorization,
				);
	const companyScope = context
		? (context.readScopes?.Company ??
			context.scopes.Company ?? { id: { in: [] } })
		: {};
	const contactScope = context
		? (context.readScopes?.Contact ??
			context.scopes.Contact ?? { id: { in: [] } })
		: {};
	const [companies, contacts, colleagues] = await Promise.all([
		db.company.findMany({
			where: {
				AND: [
					companyScope,
					activeCustomerScope(),
					{ customerType: { not: "LEAD" } },
				],
			},
			select: { id: true, email: true },
		}),
		db.contact.findMany({
			where: contactScope,
			select: {
				email: true,
				company: { select: { id: true } },
			},
		}),
		db.user.findMany({
			where: {
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			select: {
				email: true,
				mailboxAccounts: { where: { enabled: true }, select: { email: true } },
			},
		}),
	]);
	const readableCustomers = new Set(companies.map((row) => row.id));
	const priorities = new Map<string, number>();
	function register(email: string | null, priority: number) {
		if (!email) return;
		const key = email.trim().toLowerCase();
		priorities.set(key, Math.min(priority, priorities.get(key) ?? priority));
	}
	for (const company of companies) register(company.email, 1);
	for (const contact of contacts) {
		if (!contact.company) register(contact.email, 3);
		else if (readableCustomers.has(contact.company.id))
			register(contact.email, 1);
	}
	for (const colleague of colleagues) {
		register(colleague.email, 2);
		for (const account of colleague.mailboxAccounts) register(account.email, 2);
	}
	return Prisma.sql`
		WITH addresses AS MATERIALIZED (
			SELECT key AS email, value::integer AS priority
			FROM jsonb_each_text(${JSON.stringify(Object.fromEntries(priorities))}::jsonb)
		)
		SELECT m.id, CASE min(a.priority)
		WHEN 1 THEN 'CUSTOMER'
		WHEN 2 THEN 'COLLEAGUE'
		WHEN 3 THEN 'ADDRESS_BOOK'
		ELSE 'OTHER' END AS identity
		FROM "emailMessage" m
		${source}
		LEFT JOIN LATERAL unnest(CASE WHEN m.direction='OUTBOUND' THEN ARRAY(
			SELECT lower(trim(r->>'email'))
			FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m.recipients)='array' THEN m.recipients ELSE '[]'::jsonb END) r
			WHERE r->>'kind' IN ('to','cc','bcc')
		) ELSE ARRAY[lower(trim(m."fromEmail"))] END) p(email) ON true
		LEFT JOIN addresses a ON a.email = p.email
		${where}
		GROUP BY m.id
	`;
}

export async function correspondenceMessageIds(
	db: Db,
	userId: string,
	messageIds?: string[],
	authorization?: RequestAuthorization,
) {
	if (messageIds?.length === 0)
		return new Map<string, CorrespondenceIdentity>();
	const rows = await db.$queryRaw<
		{ id: string; identity: CorrespondenceIdentity }[]
	>(
		await correspondenceQuery(
			db,
			userId,
			Prisma.empty,
			messageIds
				? Prisma.sql`WHERE m.id IN (
					SELECT jsonb_array_elements_text(${JSON.stringify(messageIds)}::jsonb)
				)`
				: Prisma.empty,
			authorization,
		),
	);
	return new Map(rows.map((row) => [row.id, row.identity]));
}
