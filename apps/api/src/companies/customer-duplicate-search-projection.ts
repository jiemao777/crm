import type { z } from "zod";
import type { customerDuplicateSearchInput } from "./customer-duplicate-search.contracts";

type SearchField = z.infer<typeof customerDuplicateSearchInput>["field"];

type SearchContact = {
	id: string;
	firstName: string;
	lastName: string | null;
	nickname?: string | null;
	email: string | null;
	phone: string | null;
	linkedinUrl: string | null;
	twitterUrl: string | null;
	facebookUrl: string | null;
	githubUrl: string | null;
};

function matchesEmail(email: string | null, query: string) {
	if (!email) return false;
	const address = email.toLowerCase();
	return query.includes("@")
		? address.startsWith(query)
		: address.endsWith(`@${query}`);
}

function matchesContact(
	contact: SearchContact,
	field: SearchField,
	query: string,
): boolean {
	const contains = (value: string | null) =>
		value?.toLowerCase().includes(query) ?? false;
	switch (field) {
		case "EMAIL":
			return matchesEmail(contact.email, query);
		case "EMAIL_SUFFIX":
			return (
				contact.email?.toLowerCase().endsWith(`@${query.replace(/^@/, "")}`) ??
				false
			);
		case "CONTACT_NAME":
			if (contact.nickname !== undefined && contact.nickname !== null)
				return (
					contains(contact.nickname) ||
					query
						.split(/\s+/)
						.every((term) => contact.nickname?.toLowerCase().includes(term))
				);
			return (
				contains(contact.firstName) ||
				contains(contact.lastName) ||
				query
					.split(/\s+/)
					.every((term) =>
						`${contact.firstName} ${contact.lastName ?? ""}`
							.toLowerCase()
							.includes(term),
					)
			);
		case "PHONE":
			return contains(contact.phone);
		case "SOCIAL":
			return [
				contact.linkedinUrl,
				contact.twitterUrl,
				contact.facebookUrl,
				contact.githubUrl,
			].some(contains);
		case "ALL":
			return (
				["EMAIL", "EMAIL_SUFFIX", "CONTACT_NAME", "PHONE", "SOCIAL"] as const
			).some((field) => matchesContact(contact, field, query));
		default:
			return false;
	}
}

export function projectDuplicateSearchContacts(
	contacts: SearchContact[],
	primaryContactId: string | null,
	field: SearchField,
	rawQuery: string,
) {
	const query = rawQuery.toLowerCase();
	const matches = contacts.filter((contact) =>
		matchesContact(contact, field, query),
	);
	const candidates = matches.length ? matches : contacts;
	const selected =
		candidates.find((contact) => contact.id === primaryContactId) ??
		candidates[0];
	if (!selected) return [];
	let email = selected.email;
	if (email) {
		const at = email.lastIndexOf("@");
		const domain = email.slice(at + 1);
		const emailQuery =
			(field === "EMAIL" || field === "ALL") && matchesEmail(email, query);
		const domainQuery =
			(field === "EMAIL_SUFFIX" || field === "ALL") &&
			email.toLowerCase().endsWith(`@${query.replace(/^@/, "")}`);
		if (at < 1 || (!emailQuery && !domainQuery)) email = "***@***.***";
		else if (!query.includes("@") || field === "EMAIL_SUFFIX")
			email = `${"*".repeat(at)}@${domain}`;
		else if (query.endsWith("@")) {
			const dot = domain.lastIndexOf(".");
			email = `${email.slice(0, at + 1)}${"*".repeat(dot < 0 ? domain.length : dot)}${dot < 0 ? "" : domain.slice(dot)}`;
		}
	}
	return [{ ...selected, email }];
}
