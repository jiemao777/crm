import { contactDisplayName } from "@crm/db/contact-display-name";

export function contactName(contact: {
	firstName: string;
	lastName: string | null;
	nickname?: string | null;
}): string {
	return contactDisplayName(contact);
}
