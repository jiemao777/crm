import { isWorkspaceEmail } from "@crm/auth/workspace";
import type { Db, EmailDirection, Prisma } from "@crm/db";
import { fieldAllowed } from "@crm/db/customer-field-access";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import { isMachineAddress, recipientsOf } from "../google/participants";

type Envelope = {
	id: string;
	direction: EmailDirection;
	fromEmail: string;
	recipients: unknown;
};

type CustomerAction =
	| { kind: "create" }
	| { kind: "company" | "contact"; id: string };
type CustomerActions = Record<string, Record<string, CustomerAction>>;
const emailAddress = z.email();

async function internalCandidateEmails(
	db: Prisma.TransactionClient,
	emails: string[],
) {
	if (!emails.length) return new Set<string>();
	const email = { in: emails, mode: "insensitive" as const };
	const records = await withAccess(null, () =>
		Promise.all([
			db.user.findMany({ where: { email }, select: { email: true } }),
			db.zohoMailbox.findMany({ where: { email }, select: { email: true } }),
			db.mailboxAccount.findMany({ where: { email }, select: { email: true } }),
			db.mailboxAlias.findMany({
				where: { email, verifiedAt: { not: null } },
				select: { email: true },
			}),
		]),
	);
	return new Set(
		records.flat().map((record) => record.email.trim().toLowerCase()),
	);
}

export async function customerTimelineSenderEmails(
	db: Prisma.TransactionClient,
	companyId: string,
	userId: string,
) {
	const access = new AccessService(db as Db);
	const policy = currentAccess()?.fieldAccess;
	const canRead = (field: string) =>
		!policy?.workspaceHidden?.includes(field) &&
		fieldAllowed(policy, "company", field, "read");
	const company = await db.company.findFirst({
		where: {
			id: companyId,
			poolState: "PRIVATE",
			AND: [activeCustomerScope(), await access.scope(userId, "company")],
		},
		select: { id: true, email: canRead("email") },
	});
	if (!company) return [];
	const contacts = canRead("contact.email")
		? await db.contact.findMany({
				where: {
					companyId,
					email: { not: null },
					AND: [await access.scope(userId, "contact")],
				},
				select: { email: true },
			})
		: [];
	const addresses = [
		...new Set(
			[company.email, ...contacts.map((contact) => contact.email)]
				.map((address) => address?.trim().toLowerCase())
				.filter(
					(address): address is string =>
						!!address &&
						emailAddress.safeParse(address).success &&
						!isWorkspaceEmail(address) &&
						!isMachineAddress(address),
				),
		),
	];
	if (!addresses.length) return [];
	const email = { in: addresses, mode: "insensitive" as const };
	const [internal, otherCompanies, otherContacts] = await Promise.all([
		internalCandidateEmails(db, addresses),
		withAccess(null, () =>
			db.company.findMany({
				where: { id: { not: companyId }, email },
				select: { email: true },
			}),
		),
		withAccess(null, () =>
			db.contact.findMany({
				where: {
					email,
					OR: [{ companyId: null }, { companyId: { not: companyId } }],
				},
				select: { email: true },
			}),
		),
	]);
	const ambiguous = new Set(
		[...otherCompanies, ...otherContacts].map((row) =>
			row.email?.trim().toLowerCase(),
		),
	);
	return addresses.filter(
		(address) => !internal.has(address) && !ambiguous.has(address),
	);
}

async function mailReadingAddresses(
	db: Prisma.TransactionClient,
	messages: Envelope[],
	mailboxAddresses: ReadonlySet<string>,
	includeAllRecipients = false,
) {
	const envelopes = messages.map((message) => ({
		id: message.id,
		direction: message.direction,
		from: message.fromEmail.trim().toLowerCase(),
		recipients: recipientsOf(message.recipients)
			.filter((recipient) => includeAllRecipients || recipient.kind === "to")
			.map(({ email, kind }) => ({ email: email.trim().toLowerCase(), kind })),
	}));
	const addresses = [
		...new Set(
			envelopes.flatMap(({ from, recipients }) => [
				from,
				...recipients.map(({ email }) => email),
			]),
		),
	];
	const knownInternal = (email: string) =>
		mailboxAddresses.has(email) || isWorkspaceEmail(email);
	const internal = await internalCandidateEmails(
		db,
		addresses.filter((email) => !knownInternal(email)),
	);
	const isInternal = (email: string) =>
		knownInternal(email) || internal.has(email);
	const isExternal = (email: string) =>
		!isInternal(email) &&
		emailAddress.safeParse(email).success &&
		!isMachineAddress(email);
	const candidates = envelopes.map(({ id, direction, from, recipients }) => {
		const outgoing = direction === "OUTBOUND" || isInternal(from);
		const emails = outgoing
			? recipients
					.filter(({ email, kind }) => kind === "to" && email !== from)
					.map(({ email }) => email)
			: [from];
		return [id, [...new Set(emails)].filter(isExternal)] as const;
	});
	return { candidates, allExternal: addresses.filter(isExternal) };
}

export async function mailReadingSourceMatches(
	db: Prisma.TransactionClient,
	message: Envelope,
	email: string,
	mailboxAddresses: ReadonlySet<string>,
) {
	const { candidates } = await mailReadingAddresses(
		db,
		[message],
		mailboxAddresses,
	);
	return candidates.some(([, addresses]) => addresses.includes(email));
}

export async function hasMultipleMailReadingAddresses(
	db: Prisma.TransactionClient,
	messages: (Envelope & { syncs: { mailboxAddress: string | null }[] })[],
) {
	const mailboxAddresses = new Set(
		messages.flatMap((message) =>
			message.syncs.flatMap((copy) =>
				copy.mailboxAddress ? [copy.mailboxAddress.trim().toLowerCase()] : [],
			),
		),
	);
	const { candidates } = await mailReadingAddresses(
		db,
		messages,
		mailboxAddresses,
	);
	return new Set(candidates.flatMap(([, addresses]) => addresses)).size > 1;
}

export async function mailReadingProfileEmails(
	db: Prisma.TransactionClient,
	emails: string[],
) {
	if (!emails.length) return new Set<string>();
	const email = { in: emails, mode: "insensitive" as const };
	const records = await withAccess(null, () =>
		Promise.all([
			db.company.findMany({
				where: { email },
				select: { email: true },
				distinct: ["email"],
			}),
			db.contact.findMany({
				where: { email },
				select: { email: true },
				distinct: ["email"],
			}),
		]),
	);
	return new Set(
		records
			.flat()
			.flatMap((record) =>
				record.email ? [record.email.trim().toLowerCase()] : [],
			),
	);
}

export async function mailReadingCustomerActions(
	db: Db,
	userId: string,
	thread: {
		companyId: string | null;
		contactId: string | null;
		messageCount: number;
	},
	messages: Envelope[],
	mailboxAddresses: ReadonlySet<string>,
	canManage: boolean,
	singleInboundSender = false,
): Promise<CustomerActions> {
	const linked = Boolean(thread.companyId || thread.contactId);
	const canUseBinding =
		linked && (thread.messageCount === messages.length || singleInboundSender);
	const { candidates, allExternal } = await mailReadingAddresses(
		db,
		messages,
		mailboxAddresses,
		canUseBinding,
	);
	const external = [
		...new Set(candidates.flatMap(([, addresses]) => addresses)),
	];
	if (!external.length) return {};

	const access = new AccessService(db);
	const context =
		currentAccess() ??
		(await access.requestContext(userId, "google.thread", false));
	const policy = context?.fieldAccess;
	const can = (key: string) =>
		!policy?.workspaceHidden?.includes(key) &&
		fieldAllowed(policy, "company", key, "read");
	const [companyScope, contactScope] = await Promise.all([
		access.scope(userId, "company"),
		access.scope(userId, "contact"),
	]);
	const emailFilter = { in: external, mode: "insensitive" as const };
	const companyEmail = can("email");
	const contactEmail = can("contact.email");
	const companyWhere = { AND: [companyScope, activeCustomerScope()] };
	const singleAddress =
		canUseBinding && external.length === 1 && allExternal.length === 1
			? external[0]
			: undefined;
	const matches = new Map<string, CustomerAction | null>();
	function addMatch(
		email: string | null | undefined,
		action: CustomerAction,
		preferred = false,
	) {
		const address = email?.trim().toLowerCase();
		if (!address || !external.includes(address)) return;
		const previous = matches.get(address);
		matches.set(address, preferred || previous === undefined ? action : null);
	}
	const contacts = { AND: [contactScope, { email: emailFilter }] };
	const fallbackCompanyId = singleAddress ? thread.companyId : null;
	const [companies, independentContacts, linkedContact] = await Promise.all([
		db.company.findMany({
			where: {
				...companyWhere,
				OR: [
					...(companyEmail ? [{ email: emailFilter }] : []),
					...(contactEmail ? [{ contacts: { some: contacts } }] : []),
					...(fallbackCompanyId ? [{ id: fallbackCompanyId }] : []),
				],
			},
			select: {
				id: true,
				email: companyEmail,
				contacts: contactEmail
					? { where: contacts, select: { email: true } }
					: false,
			},
		}),
		contactEmail
			? db.contact.findMany({
					where: { companyId: null, ...contacts },
					select: { id: true, email: true },
				})
			: [],
		!thread.companyId && thread.contactId
			? db.contact.findFirst({
					where: { id: thread.contactId, AND: [contactScope] },
					select: {
						id: true,
						email: contactEmail,
						companyId: true,
						company: { where: companyWhere, select: { id: true } },
					},
				})
			: null,
	]);
	for (const contact of independentContacts)
		addMatch(contact.email, { kind: "contact", id: contact.id });
	for (const company of companies.filter(
		(company) => company.id !== thread.companyId,
	)) {
		const addresses = new Set(
			[
				company.email,
				...(company.contacts?.map((contact) => contact.email) ?? []),
			].map((email) => email?.trim().toLowerCase()),
		);
		for (const email of addresses)
			addMatch(email, { kind: "company", id: company.id });
	}
	if (singleAddress) matches.set(singleAddress, null);
	const linkedCompany = companies.find(
		(company) => company.id === thread.companyId,
	);
	if (linkedCompany) {
		const action = { kind: "company", id: linkedCompany.id } as const;
		for (const email of [
			linkedCompany.email,
			...(linkedCompany.contacts?.map((contact) => contact.email) ?? []),
			singleAddress,
		])
			addMatch(email, action, true);
	}
	if (linkedContact) {
		const email = singleAddress ?? linkedContact.email;
		if (linkedContact.company)
			addMatch(email, { kind: "company", id: linkedContact.company.id }, true);
		else if (!linkedContact.companyId)
			addMatch(email, { kind: "contact", id: linkedContact.id }, true);
	}

	if (canManage && (!linked || external.length > 1)) {
		const unmatched = external.filter((email) => !matches.has(email));
		const existing = await mailReadingProfileEmails(db, unmatched);
		for (const email of unmatched)
			if (!existing.has(email)) matches.set(email, { kind: "create" });
	}
	return Object.fromEntries(
		candidates.map(([id, values]) => {
			const entries = values.flatMap((email) => {
				const action = matches.get(email);
				return action ? [[email, action] as const] : [];
			});
			return [id, Object.fromEntries(entries)];
		}),
	);
}
