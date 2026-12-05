import { z } from "zod";

const accountId = z.string().min(1).max(100);
const host = z
	.string()
	.trim()
	.toLowerCase()
	.min(1)
	.max(253)
	.regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
export const mailboxAccountIdInput = z.object({ accountId });
export const deleteMailboxAccountInput = mailboxAccountIdInput.extend({
	version: z.number().int().min(0),
});
export const startGoogleMailboxInput = z.object({
	returnUrl: z.string().url().max(2000),
	accountId: accountId.optional(),
});
export const connectMailboxAccountInput = z.object({
	accountId: accountId.optional(),
	version: z.number().int().min(0).optional(),
	provider: z.enum(["ZOHO", "IMAP"]),
	email: z.string().trim().toLowerCase().email().max(320),
	label: z.string().trim().max(100).default(""),
	password: z.string().min(1).max(1024),
	imapHost: host,
	imapPort: z.number().int().min(1).max(65535).default(993),
	imapSecure: z.boolean().default(true),
	smtpHost: host,
	smtpPort: z.number().int().min(1).max(65535).default(465),
	smtpSecure: z.boolean().default(true),
});
export const updateMailboxAccountInput = z.object({
	accountId,
	version: z.number().int().min(0),
	label: z.string().trim().max(100).optional(),
	enabled: z.boolean().optional(),
	autoCreate: z.boolean().optional(),
});
export const selectMailboxSenderInput = z.object({
	draftId: z.string().min(1),
	accountId,
	aliasId: z.string().min(1).nullable().default(null),
	contentVersion: z.string().regex(/^[a-f0-9]{64}$/),
});
export const saveMailboxAccountGrantInput = z.object({
	accountId,
	recipientId: z.string().min(1),
	version: z.number().int().min(0),
	canRead: z.boolean(),
	canSend: z.boolean(),
	canDownload: z.boolean(),
});
export const saveMailboxAliasInput = z.object({
	accountId,
	email: z.string().trim().toLowerCase().email().max(320),
	displayName: z.string().trim().max(100).default(""),
});
export const mailboxAliasIdInput = z.object({
	accountId,
	aliasId: z.string().min(1),
});
export const verifyMailboxAliasInput = mailboxAliasIdInput.extend({
	code: z.string().regex(/^[0-9]{6}$/),
});
export type ConnectMailboxAccountInput = z.infer<
	typeof connectMailboxAccountInput
>;
