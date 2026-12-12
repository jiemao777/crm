import {
	createSerializer,
	parseAsArrayOf,
	parseAsBoolean,
	parseAsString,
	parseAsStringLiteral,
} from "nuqs/server";
import { mailDayStart, shiftMailCalendarDay } from "./mail-time-zone";

export const MAIL_KEYWORD_FIELDS = [
	"all",
	"subject",
	"body",
	"attachment",
] as const;
export const MAIL_ATTACHMENT_FILTERS = ["all", "has", "none"] as const;
export type MailKeywordField = (typeof MAIL_KEYWORD_FIELDS)[number];
export type MailAttachmentFilter = (typeof MAIL_ATTACHMENT_FILTERS)[number];
export const MAIL_SEARCH_MATCHES = ["ALL", "ANY"] as const;
export type MailSearchMatch = (typeof MAIL_SEARCH_MATCHES)[number];
export const MAIL_READ_STATES = ["all", "unread", "read"] as const;
export const MAIL_STAR_STATES = ["all", "starred", "unstarred"] as const;
export const MAIL_DIRECTIONS = ["all", "received", "sent"] as const;
export const MAIL_SEND_STATES = ["all", "failed", "succeeded"] as const;
export const MAIL_REPLY_STATES = ["all", "replied", "unreplied"] as const;
export type MailSearchFields = {
	pinState: "all" | "pinned" | "unpinned";
	address: string;
	mailboxAccountIds: string[];
	replyState: (typeof MAIL_REPLY_STATES)[number];
	companySearch: string;
	systemTagIds: string[];
	systemTagMatch: MailSearchMatch;
	from: string;
	to: string;
	after: string;
	before: string;
	attachment: string;
	keywordField: MailKeywordField;
	attachmentFilter: MailAttachmentFilter;
	addressMatch: MailSearchMatch;
	labelIds: string[];
	labelMatch: MailSearchMatch;
	readState: (typeof MAIL_READ_STATES)[number];
	starState: (typeof MAIL_STAR_STATES)[number];
	mailDirection: (typeof MAIL_DIRECTIONS)[number];
	sendState: (typeof MAIL_SEND_STATES)[number];
	mailCompanyId: string;
	mailContactId: string;
};
export const emptyMailSearch: MailSearchFields = {
	pinState: "all",
	address: "",
	mailboxAccountIds: [],
	replyState: "all",
	companySearch: "",
	systemTagIds: [],
	systemTagMatch: "ANY",
	from: "",
	to: "",
	after: "",
	before: "",
	attachment: "",
	keywordField: "all",
	attachmentFilter: "all",
	addressMatch: "ALL",
	labelIds: [],
	labelMatch: "ALL",
	readState: "all",
	starState: "all",
	mailDirection: "all",
	sendState: "all",
	mailCompanyId: "",
	mailContactId: "",
};

export const mailSearchParsers = {
	pinState: parseAsStringLiteral([
		"all",
		"pinned",
		"unpinned",
	] as const).withDefault("all"),
	address: parseAsString.withDefault(""),
	mailboxAccountIds: parseAsArrayOf(parseAsString).withDefault([]),
	replyState: parseAsStringLiteral(MAIL_REPLY_STATES).withDefault("all"),
	companySearch: parseAsString.withDefault(""),
	systemTagIds: parseAsArrayOf(parseAsString).withDefault([]),
	systemTagMatch: parseAsStringLiteral(MAIL_SEARCH_MATCHES).withDefault("ANY"),
	from: parseAsString.withDefault(""),
	to: parseAsString.withDefault(""),
	after: parseAsString.withDefault(""),
	before: parseAsString.withDefault(""),
	attachment: parseAsString.withDefault(""),
	keywordField: parseAsStringLiteral(MAIL_KEYWORD_FIELDS).withDefault("all"),
	attachmentFilter: parseAsStringLiteral(MAIL_ATTACHMENT_FILTERS),
	hasAttachment: parseAsBoolean.withDefault(false),
	addressMatch: parseAsStringLiteral(MAIL_SEARCH_MATCHES).withDefault("ALL"),
	labelIds: parseAsArrayOf(parseAsString).withDefault([]),
	labelMatch: parseAsStringLiteral(MAIL_SEARCH_MATCHES).withDefault("ALL"),
	readState: parseAsStringLiteral(MAIL_READ_STATES).withDefault("all"),
	starState: parseAsStringLiteral(MAIL_STAR_STATES).withDefault("all"),
	mailDirection: parseAsStringLiteral(MAIL_DIRECTIONS).withDefault("all"),
	sendState: parseAsStringLiteral(MAIL_SEND_STATES).withDefault("all"),
	mailCompanyId: parseAsString.withDefault(""),
	mailContactId: parseAsString.withDefault(""),
};

export type MailSearchTarget = {
	scope: "mail" | "subordinates";
	subordinateId?: string;
	departmentId?: string;
};

const serializeMailSearch = createSerializer({
	...mailSearchParsers,
	folder: parseAsString,
	q: parseAsString,
	subordinate: parseAsString,
	department: parseAsString,
});

export function mailSearchDestination(
	value: MailSearchFields,
	folder: string,
	keyword: string,
	target: MailSearchTarget,
) {
	return serializeMailSearch(
		target.scope === "subordinates" ? "/mail/subordinates" : "/mail",
		{
			...mailSearchFilterUpdates(value),
			folder,
			q: keyword.trim() || null,
			subordinate:
				target.scope === "subordinates" ? (target.subordinateId ?? null) : null,
			department:
				target.scope === "subordinates" ? (target.departmentId ?? null) : null,
		},
	);
}

export function mailSearchFilterUpdates(value: MailSearchFields) {
	return {
		pinState: value.pinState === "all" ? null : value.pinState,
		address: value.address || null,
		mailboxAccountIds: value.mailboxAccountIds.length
			? value.mailboxAccountIds
			: null,
		replyState: value.replyState === "all" ? null : value.replyState,
		companySearch: value.companySearch || null,
		systemTagMatch:
			value.systemTagMatch === "ANY" ? null : value.systemTagMatch,
		systemTagIds: value.systemTagIds.length ? value.systemTagIds : null,
		from:
			value.addressMatch === "ANY" && value.address ? null : value.from || null,
		to: value.addressMatch === "ANY" && value.address ? null : value.to || null,
		after: value.after || null,
		before: value.before || null,
		attachment: value.attachment || null,
		keywordField: value.keywordField === "all" ? null : value.keywordField,
		attachmentFilter:
			value.attachmentFilter === "all" ? null : value.attachmentFilter,
		addressMatch: value.addressMatch === "ALL" ? null : value.addressMatch,
		labelIds: value.labelIds.length ? value.labelIds : null,
		labelMatch: value.labelMatch === "ALL" ? null : value.labelMatch,
		hasAttachment: null,
		readState: value.readState === "all" ? null : value.readState,
		starState: value.starState === "all" ? null : value.starState,
		mailDirection: value.mailDirection === "all" ? null : value.mailDirection,
		sendState: value.sendState === "all" ? null : value.sendState,
		mailCompanyId: value.mailCompanyId || null,
		mailContactId: value.mailCompanyId ? value.mailContactId || null : null,
	};
}

export function effectiveMailAttachmentFilter(
	filter: MailAttachmentFilter | null,
	legacyHasAttachment: boolean,
): MailAttachmentFilter {
	return filter ?? (legacyHasAttachment ? "has" : "all");
}

export function mailSearchFilterInput(
	value: MailSearchFields,
	timeZone: string,
) {
	return {
		pinState: value.pinState,
		address:
			value.addressMatch === "ANY"
				? value.address.trim() || undefined
				: undefined,
		mailboxAccountIds: value.mailboxAccountIds,
		replyState: value.replyState,
		companySearch: value.companySearch.trim() || undefined,
		systemTagIds: value.systemTagIds,
		systemTagMatch: value.systemTagMatch,
		keywordField: value.keywordField,
		from:
			value.addressMatch === "ANY" && value.address
				? undefined
				: value.from.trim() || undefined,
		to:
			value.addressMatch === "ANY" && value.address
				? undefined
				: value.to.trim() || undefined,
		addressMatch: value.addressMatch,
		labelIds: value.labelIds,
		labelMatch: value.labelMatch,
		after: mailSearchDate(value.after, timeZone),
		before: mailSearchDate(value.before, timeZone, true),
		attachmentFilter: value.attachmentFilter,
		attachment: value.attachment.trim() || undefined,
		readState: value.readState,
		starState: value.starState,
		mailDirection: value.mailDirection,
		sendState: value.sendState,
		companyId: value.mailCompanyId || undefined,
		contactId:
			value.mailCompanyId && value.mailContactId
				? value.mailContactId
				: undefined,
	};
}

function mailSearchDate(
	value: string,
	timeZone: string,
	end = false,
): string | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
	const day = new Date(`${value}T00:00:00Z`);
	if (
		!Number.isFinite(day.getTime()) ||
		day.toISOString().slice(0, 10) !== value
	)
		return undefined;
	const date = mailDayStart(
		end ? shiftMailCalendarDay(value, 1) : value,
		timeZone,
	);
	return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}
