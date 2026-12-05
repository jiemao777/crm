export function contactDisplayName(contact: {
	firstName: string;
	lastName?: string | null;
	nickname?: string | null;
}) {
	if (contact.nickname !== undefined && contact.nickname !== null)
		return contact.nickname.trim();
	return [contact.firstName, contact.lastName]
		.map((value) => value?.trim())
		.filter(Boolean)
		.join(" ");
}
