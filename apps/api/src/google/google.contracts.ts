import { customerDuplicateConfirmation } from "@crm/db/customer-duplicate-policy";
import { validMailSystemTags } from "@crm/db/mail-system-tags";
import { z } from "zod";
import { SYNC_SOURCES } from "./google.constants";

export const mailInquiryInput = z.object({
	threadId: z.string().min(1),
	expectedDealId: z.string().nullable().default(null),
	dealId: z.string().min(1).optional(),
	name: z.string().trim().min(1).max(500).optional(),
	productSummary: z.string().trim().max(2000).optional(),
	quantity: z.string().trim().max(100).optional(),
});
export type MailInquiryInput = z.infer<typeof mailInquiryInput>;

export const syncSourceInput = z.object({
	source: z.enum(SYNC_SOURCES),
});

export const setAutoCreateInput = z.object({
	source: z.enum(SYNC_SOURCES),
	enabled: z.boolean(),
});

export const suppressDomainInput = z.object({
	domain: z.string().trim().min(1),
	reason: z.string().trim().max(200).optional(),
	purge: z.boolean().default(true),
});

export const purgeThreadsInput = z.object({
	threadIds: z.array(z.string().trim().min(1).max(100)).min(1).max(100),
});

export const threadInput = z.object({
	threadId: z.string(),
	mailboxAccountId: z.string().min(1).optional(),
	includeCustomerActions: z.boolean().optional(),
});

export const manualLeadInput = z.object({
	duplicateConfirmation: customerDuplicateConfirmation.optional(),
	leadSource: z.string().trim().max(100).nullable().optional(),
	threadId: z.string(),
	companyName: z.string().trim().min(1, "A company name is required.").max(200),
	domain: z.string().trim().max(253).nullable().optional(),
	email: z.string().trim().max(320).email("A valid email is required."),
	firstName: z.string().trim().max(100).nullable().optional(),
	lastName: z.string().trim().max(100).nullable().optional(),
	phone: z.string().trim().max(100).nullable().optional(),
});

export type ManualLeadInput = z.infer<typeof manualLeadInput>;

export const mailFolder = z
	.enum(["all", "inbox", "sent"])
	.or(z.string().min(1));

export const mailCountsInput = z
	.object({
		scope: z.enum(["mine", "shared"]).default("mine"),
		mailboxAccountId: z.string().min(1).optional(),
	})
	.optional();

export const threadListInput = z.object({
	aggregate: z.boolean().default(true),
	page: z.number().int().min(1).max(100000).optional(),
	pinState: z.enum(["all", "pinned", "unpinned"]).default("all"),
	correspondence: z
		.enum(["CUSTOMER", "COLLEAGUE", "ADDRESS_BOOK", "OTHER"])
		.optional(),
	bulkOnly: z.boolean().optional(),
	excludeBulk: z.boolean().optional(),
	mailboxAccountId: z.string().min(1).optional(),
	mailboxAccountIds: z.array(z.string().min(1).max(100)).max(20).optional(),
	address: z.string().trim().max(320).optional(),
	replyState: z.enum(["all", "replied", "unreplied"]).optional(),
	companySearch: z.string().trim().max(200).optional(),
	systemTagMatch: z.enum(["ALL", "ANY"]).default("ANY"),
	systemTagIds: z
		.array(z.string())
		.max(14)
		.refine(validMailSystemTags)
		.optional(),
	from: z.string().trim().max(320).optional(),
	to: z.string().trim().max(320).optional(),
	addressMatch: z.enum(["ALL", "ANY"]).default("ALL"),
	labelIds: z.array(z.string().min(1).max(100)).max(20).default([]),
	labelMatch: z.enum(["ALL", "ANY"]).default("ALL"),
	after: z.union([z.string().date(), z.string().datetime()]).optional(),
	before: z.union([z.string().date(), z.string().datetime()]).optional(),
	hasAttachment: z.boolean().optional(),
	attachmentFilter: z.enum(["all", "has", "none"]).optional(),
	attachment: z.string().trim().max(200).optional(),
	folder: mailFolder.default("all"),
	scope: z.enum(["mine", "shared"]).default("mine"),
	cursor: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}T[^|]+\|[^|]+$/, "Invalid mail cursor.")
		.optional(),
	limit: z.number().int().min(1).max(100).default(50),
	q: z.string().trim().max(200).optional(),
	keywordField: z.enum(["all", "subject", "body", "attachment"]).optional(),
	unreadOnly: z.boolean().optional(),
	starredOnly: z.boolean().optional(),
	state: z.enum(["active", "trash"]).default("active"),
	link: z.enum(["all", "linked", "unlinked"]).default("all"),
	category: z
		.enum(["INQUIRY", "PROMOTION", "NOTIFICATION", "OTHER"])
		.optional(),
	readState: z.enum(["all", "unread", "read"]).optional(),
	starState: z.enum(["all", "starred", "unstarred"]).optional(),
	mailDirection: z.enum(["all", "received", "sent"]).optional(),
	sendState: z.enum(["all", "failed", "succeeded"]).optional(),
	companyId: z.string().min(1).max(100).optional(),
	contactId: z.string().min(1).max(100).optional(),
});

export const threadStateInput = z.object({
	threadId: z.string(),
	starred: z.boolean().optional(),
});

export const mailSelectionInput = threadListInput
	.omit({ cursor: true, page: true })
	.extend({
		rowIds: z.array(z.string().min(1).max(100)).min(1).max(100).optional(),
		includePendingItems: z.boolean().optional(),
	});

export const bulkMessageStateInput = z.object({
	messageIds: z.array(z.string().min(1).max(100)).min(1).max(50000),
	action: z.enum([
		"read",
		"unread",
		"star",
		"unstar",
		"trash",
		"restore",
		"archive",
		"unarchive",
	]),
});

export const attachmentInput = z.object({
	attachmentId: z.string(),
});

export const markThreadReadInput = z.object({
	threadId: z.string(),
	read: z.boolean(),
});

export const bulkThreadStateInput = z.object({
	threadIds: z.array(z.string().min(1)).min(1).max(100),
	action: z.enum([
		"read",
		"unread",
		"star",
		"unstar",
		"trash",
		"restore",
		"archive",
		"unarchive",
	]),
});

export const sendZohoMailInput = z.object({
	to: z.array(z.string().trim().email()).min(1),
	cc: z.array(z.string().trim().email()).optional(),
	bcc: z.array(z.string().trim().email()).optional(),
	subject: z.string().trim().max(998).default(""),
	body: z.string().max(200_000),
	inReplyTo: z.string().optional(),
	references: z.string().optional(),
});

export type SendZohoMailInput = z.infer<typeof sendZohoMailInput>;

export const draftRecipientInput = z.object({
	email: z.string().trim().email(),
	name: z.string().trim().max(200).nullable().optional(),
});

export const saveDraftInput = z.object({
	draftId: z.string().optional(),
	expectedContentVersion: z
		.string()
		.regex(/^[a-f0-9]{64}$/)
		.optional(),
	threadId: z.string().nullable().optional(),
	inReplyTo: z.string().trim().max(998).nullable().optional(),
	references: z.string().trim().max(10_000).nullable().optional(),
	to: z.array(draftRecipientInput).default([]),
	cc: z.array(draftRecipientInput).default([]),
	bcc: z.array(draftRecipientInput).default([]),
	subject: z.string().max(998).default(""),
	body: z.string().max(200_000).default(""),
	editorDocument: z.unknown().optional(),
	composeMode: z.enum(["NEW", "REPLY", "FORWARD"]).optional(),
	originMessageId: z.string().nullable().optional(),
	trackingRequested: z.boolean().optional(),
	readReceiptRequested: z.boolean().optional(),
	urgent: z.boolean().optional(),
	markPending: z.boolean().optional(),
	privateNote: z.string().trim().max(4000).nullable().optional(),
});

export const draftInput = z.object({
	draftId: z.string(),
});

export const draftAttachmentInput = z.object({
	draftId: z.string(),
	filename: z.string().trim().min(1).max(255),
	mimeType: z.string().trim().max(255).nullable().optional(),
	contentBase64: z.string().min(1).max(14_000_000),
	inline: z.boolean().optional(),
});

export const draftAttachmentDeleteInput = z.object({
	draftId: z.string(),
	attachmentId: z.string(),
});

export const recipientSuggestionInput = z.object({
	q: z.string().trim().max(120).default(""),
	limit: z.number().int().min(1).max(30).default(12),
	source: z.enum(["contact", "history", "user"]).optional(),
	excludeContacts: z.boolean().optional(),
});

export const draftSnapshotInput = z.object({
	draftId: z.string(),
	expectedContentVersion: z.string().regex(/^[a-f0-9]{64}$/),
	expectedAttachmentIds: z.array(z.string()),
});

export const sendDraftInput = draftSnapshotInput.extend({
	expectedSender: z.string().trim().email(),
});
export const deleteDraftInput = draftSnapshotInput;

export const sendAttemptInput = z.object({ attemptId: z.string().min(1) });
export const sendHistoryInput = z.object({
	cursor: z.string().min(1).optional(),
	failedOnly: z.boolean().optional(),
});

export const recoverSendInput = z.object({
	attemptId: z.string().min(1),
	version: z.number().int().min(0),
	action: z.enum([
		"check",
		"archive",
		"confirm-sent",
		"release",
		"retry-rejected",
		"resolve-partial",
	]),
	acknowledgment: z
		.enum([
			"VERIFIED_ALL_RECIPIENTS",
			"VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
			"HANDLED_PARTIAL_RECIPIENTS",
		])
		.optional(),
});

export type DraftRecipientInput = z.infer<typeof draftRecipientInput>;
export type SaveDraftInput = z.infer<typeof saveDraftInput>;

export const calendarEventInput = z.object({
	eventId: z.string(),
});

export const ZOHO_IMAP_HOSTS = [
	"imap.zoho.com",
	"imap.zoho.eu",
	"imap.zoho.in",
	"imap.zoho.com.au",
	"imap.zoho.jp",
	"imap.zoho.com.cn",
	"imap.zoho.sa",
] as const;

export const zohoConnectInput = z.object({
	email: z.string().trim().email(),
	password: z.string().min(1),
	host: z.enum(ZOHO_IMAP_HOSTS).default("imap.zoho.com"),
});

export type SetAutoCreateInput = z.infer<typeof setAutoCreateInput>;
export type SuppressDomainInput = z.infer<typeof suppressDomainInput>;
export type ZohoConnectInput = z.infer<typeof zohoConnectInput>;

export const setMailSystemTagsInput = z
	.object({
		messageId: z.string().trim().min(1).max(100),
		tagIds: z.array(z.string()).max(14).refine(validMailSystemTags),
	})
	.strict();
