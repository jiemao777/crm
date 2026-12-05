import { afterEach, expect, mock, spyOn, test } from "bun:test";
import type { Db } from "@crm/db";
import { AccessService } from "../src/access/access.service";
import {
	hasMultipleMailReadingAddresses,
	mailReadingCustomerActions,
	mailReadingSourceMatches,
} from "../src/mail/mail-reading-customer";

const internal = "sender@internal-mail.example";
const colleague = "colleague@internal-mail.example";
const customer = "original@customer-mail.example";
const other = "second@customer-mail.example";
const mailboxes = new Set([internal]);
const recipient = (email: string, kind = "to") => ({ email, kind });
const outbound = (id: string, recipients: ReturnType<typeof recipient>[]) => ({
	id,
	direction: "OUTBOUND" as const,
	fromEmail: internal,
	recipients,
});
const inbound = {
	id: "incoming",
	direction: "INBOUND" as const,
	fromEmail: other,
	recipients: [recipient(internal)],
};

function setup() {
	spyOn(AccessService.prototype, "requestContext").mockResolvedValue(
		undefined as never,
	);
	spyOn(AccessService.prototype, "scope").mockResolvedValue({});
	const empty = async () => [];
	const companies = mock(
		async (): Promise<{ id: string; email?: string }[]> => [],
	);
	const hiddenProfiles = mock(async (): Promise<{ email: string }[]> => []);
	const contacts = mock(
		async (): Promise<{
			id: string;
			email: string;
			companyId: string | null;
			company: { id: string } | null;
		} | null> => null,
	);
	const db = {
		user: { findMany: async () => [{ email: colleague }] },
		zohoMailbox: { findMany: empty },
		mailboxAccount: { findMany: empty },
		mailboxAlias: { findMany: empty },
		contact: {
			findFirst: contacts,
			findMany: (input: { distinct?: string[] }) =>
				input.distinct ? hiddenProfiles() : empty(),
		},
		company: { findMany: companies },
	} as unknown as Db;
	return { db, companies, contacts, hiddenProfiles };
}

afterEach(() => mock.restore());

test("eligibility follows each message and each direct external recipient", async () => {
	const { db } = setup();
	const sent = outbound("outgoing", [
		recipient(colleague),
		recipient(customer),
		recipient(other),
		recipient("cc@customer-mail.example", "cc"),
	]);
	const result = await mailReadingCustomerActions(
		db,
		"user",
		{ companyId: null, contactId: null, messageCount: 2 },
		[sent, inbound],
		mailboxes,
		true,
	);
	expect(result).toEqual({
		outgoing: { [customer]: { kind: "create" }, [other]: { kind: "create" } },
		incoming: { [other]: { kind: "create" } },
	});
	expect(await mailReadingSourceMatches(db, sent, other, mailboxes)).toBe(true);
	expect(await mailReadingSourceMatches(db, sent, colleague, mailboxes)).toBe(
		false,
	);
	expect(await mailReadingSourceMatches(db, inbound, customer, mailboxes)).toBe(
		false,
	);
});

test("a readable explicit company association covers a unique historic address", async () => {
	const { db, companies } = setup();
	companies.mockResolvedValue([
		{ id: "linked", email: "updated@customer-mail.example" },
	]);
	const sent = outbound("outgoing", [recipient(customer)]);
	const thread = { companyId: "linked", contactId: null, messageCount: 1 };
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[sent],
			mailboxes,
			true,
		),
	).toEqual({
		outgoing: { [customer]: { kind: "company", id: "linked" } },
	});
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			{ ...thread, messageCount: 2 },
			[sent],
			mailboxes,
			true,
		),
	).toEqual({ outgoing: {} });
	const copied = outbound("outgoing", [
		recipient(customer),
		recipient(other, "cc"),
	]);
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[copied],
			mailboxes,
			true,
		),
	).toEqual({ outgoing: {} });
	companies.mockResolvedValue([]);
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[sent],
			mailboxes,
			true,
		),
	).toEqual({ outgoing: {} });
});

test("an explicit contact association opens a readable company or an independent contact", async () => {
	const { db, contacts } = setup();
	const sent = outbound("outgoing", [recipient(customer)]);
	const thread = { companyId: null, contactId: "contact", messageCount: 1 };
	const contact = {
		id: "contact",
		email: other,
		companyId: "linked",
		company: { id: "linked" },
	};
	contacts.mockResolvedValue(contact);
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[sent],
			mailboxes,
			true,
		),
	).toEqual({
		outgoing: { [customer]: { kind: "company", id: "linked" } },
	});
	contacts.mockResolvedValue({ ...contact, company: null });
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[sent],
			mailboxes,
			true,
		),
	).toEqual({ outgoing: {} });
	contacts.mockResolvedValue({ ...contact, companyId: null, company: null });
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[sent],
			mailboxes,
			true,
		),
	).toEqual({
		outgoing: { [customer]: { kind: "contact", id: "contact" } },
	});
});

test("a linked conversation keeps independent actions for another direct recipient", async () => {
	const { db, companies, hiddenProfiles } = setup();
	const message = outbound("outgoing", [recipient(customer), recipient(other)]);
	const thread = {
		companyId: "primary",
		contactId: "primary-contact",
		messageCount: 1,
	};
	const primary = { id: "primary", email: customer };
	companies.mockResolvedValue([primary]);
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[message],
			mailboxes,
			true,
		),
	).toEqual({
		outgoing: {
			[customer]: { kind: "company", id: "primary" },
			[other]: { kind: "create" },
		},
	});
	companies.mockResolvedValue([primary, { id: "secondary", email: other }]);
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[message],
			mailboxes,
			true,
		),
	).toEqual({
		outgoing: {
			[customer]: { kind: "company", id: "primary" },
			[other]: { kind: "company", id: "secondary" },
		},
	});
	companies.mockResolvedValue([primary]);
	hiddenProfiles.mockResolvedValue([{ email: other }]);
	expect(
		await mailReadingCustomerActions(
			db,
			"user",
			thread,
			[message],
			mailboxes,
			true,
		),
	).toEqual({
		outgoing: { [customer]: { kind: "company", id: "primary" } },
	});
});

test("a colleague's inbound mailbox copy targets only the external direct recipients", async () => {
	const { db } = setup();
	const cc = "copy@customer-mail.example";
	const colleagueCopy = {
		id: "colleague-copy",
		direction: "INBOUND" as const,
		fromEmail: colleague,
		recipients: [
			recipient(customer),
			recipient(other),
			recipient(internal),
			recipient(cc, "cc"),
		],
	};
	const externalCopy = { ...colleagueCopy, id: "external-copy", fromEmail: cc };
	const result = await mailReadingCustomerActions(
		db,
		"user",
		{ companyId: null, contactId: null, messageCount: 2 },
		[colleagueCopy, externalCopy],
		mailboxes,
		true,
	);
	expect(result).toEqual({
		"colleague-copy": {
			[customer]: { kind: "create" },
			[other]: { kind: "create" },
		},
		"external-copy": { [cc]: { kind: "create" } },
	});
	expect(
		await mailReadingSourceMatches(db, colleagueCopy, other, mailboxes),
	).toBe(true);
	expect(await mailReadingSourceMatches(db, colleagueCopy, cc, mailboxes)).toBe(
		false,
	);
	expect(
		await mailReadingSourceMatches(db, externalCopy, other, mailboxes),
	).toBe(false);
	expect(
		await hasMultipleMailReadingAddresses(db, [
			{ ...colleagueCopy, syncs: [{ mailboxAddress: internal }] },
		]),
	).toBe(true);
});
