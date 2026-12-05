import type { MailPreferences } from "@crm/db/mail-preferences";
import {
	emptyMailSearch,
	type MailSearchFields,
	mailSearchFilterInput,
} from "./mail-search";

export function mailListInput(
	preferences: MailPreferences,
	{
		folder = "inbox",
		mailboxAccountId,
		scope = "mine",
		search = "",
		filters = emptyMailSearch,
		view = "all",
		link = "all",
		correspondence = "all",
		category = "all",
	}: {
		folder?: string;
		mailboxAccountId?: string;
		scope?: "mine" | "shared";
		search?: string;
		filters?: MailSearchFields;
		view?: "all" | "unread" | "starred";
		link?: "all" | "linked" | "unlinked";
		correspondence?:
			| "all"
			| "CUSTOMER"
			| "COLLEAGUE"
			| "ADDRESS_BOOK"
			| "OTHER";
		category?: string;
	} = {},
) {
	return {
		folder: folder === "crm-trash" || folder === "bulk" ? "all" : folder,
		mailboxAccountId,
		limit: preferences.pageSize,
		aggregate: preferences.aggregateMail,
		scope,
		q: search.trim() || undefined,
		...mailSearchFilterInput(filters, preferences.timeZone),
		unreadOnly: view === "unread" || undefined,
		starredOnly: view === "starred" || undefined,
		state: folder === "crm-trash" ? ("trash" as const) : ("active" as const),
		link,
		correspondence: correspondence === "all" ? undefined : correspondence,
		bulkOnly: folder === "bulk" || undefined,
		excludeBulk:
			(folder === "sent" && preferences.bulkMailPlacement === "separate") ||
			undefined,
		category:
			category !== "all"
				? (category as "INQUIRY" | "PROMOTION" | "NOTIFICATION" | "OTHER")
				: undefined,
	};
}
