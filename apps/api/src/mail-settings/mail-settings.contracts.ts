import {
	DEFAULT_MAIL_TIME_ZONE,
	isMailTimeZone,
	MAIL_COMPOSE_PREFERENCE_KEYS,
	MAIL_FONT_COLORS,
	MAIL_FONT_FAMILIES,
	MAIL_FONT_SIZES,
	MAIL_PAGE_SIZES,
	MAIL_PASTE_FORMATS,
	MAIL_PERSONAL_PREFERENCE_KEYS,
	MAIL_SEND_DELAYS,
	normalizeMailPreferenceAddresses,
} from "@crm/db/mail-preferences";
import { z } from "zod";

export const mailboxAccountScopeInput = z
	.object({ mailboxAccountId: z.string().min(1).max(100).optional() })
	.default({});
export const mailNotificationInput = z
	.object({
		startedAt: z.iso.datetime().optional(),
		after: z.iso.datetime().optional(),
		afterId: z.string().min(1).max(100).optional(),
	})
	.strict()
	.refine((input) => !!input.startedAt === !!input.after)
	.refine((input) => !input.afterId || !!input.after)
	.default({});
const templateId = z.string().min(1).max(100).nullable();
export const desktopNotificationInput = z
	.object({
		newMail: mailNotificationInput.optional(),
		pendingMail: mailNotificationInput.optional(),
		sendFailure: mailNotificationInput.optional(),
	})
	.strict()
	.default({});
const preferenceAddresses = z
	.array(z.string().trim().toLowerCase().email().max(320))
	.max(50)
	.transform(normalizeMailPreferenceAddresses);
export const preferenceValues = z
	.object({
		aggregateMail: z.boolean(),
		showMailSummary: z.boolean(),
		showMailAttachments: z.boolean(),
		readingMode: z.enum(["split", "list"]),
		fontFamily: z.enum(MAIL_FONT_FAMILIES),
		fontSize: z.union(MAIL_FONT_SIZES.map((value) => z.literal(value))),
		fontColor: z.enum(MAIL_FONT_COLORS),
		mergeSubjectPrefixes: z.boolean(),
		attachmentReminder: z.boolean(),
		spellCheck: z.boolean(),
		composeInNewWindow: z.boolean(),
		showAiEntry: z.boolean(),
		bulkView: z.enum(["tasks", "messages"]),
		bulkMailPlacement: z.enum(["sent", "separate"]),
		afterDelete: z.enum(["next", "list"]),
		afterMove: z.enum(["next", "list"]),
		afterReport: z.enum(["next", "list"]),
		pageSize: z.union(MAIL_PAGE_SIZES.map((value) => z.literal(value))),
		sendDelaySeconds: z.union(
			MAIL_SEND_DELAYS.map((value) => z.literal(value)),
		),
		bulkIntervalSeconds: z.number().int().min(30).max(1800),
		newMailNotifications: z.boolean(),
		customerPoolEmailNotifications: z.boolean(),
		desktopNewMailNotifications: z.boolean(),
		desktopPendingMailNotifications: z.boolean(),
		desktopSendFailureNotifications: z.boolean(),
		defaultSenderMailboxAccountId: z.string().min(1).max(100).nullable(),
		defaultCc: preferenceAddresses,
		defaultBcc: preferenceAddresses,
		defaultTracking: z.boolean(),
		defaultReadReceipt: z.boolean(),
		pasteFormat: z.enum(MAIL_PASTE_FORMATS),
		timeZone: z
			.string()
			.min(1)
			.max(64)
			.refine(isMailTimeZone, "Unknown time zone."),
		defaultTemplates: z
			.object({ new: templateId, reply: templateId, forward: templateId })
			.strict(),
	})
	.strict();
export const preferenceOverride = preferenceValues
	.omit({ defaultTemplates: true })
	.partial()
	.extend({
		defaultTemplates: preferenceValues.shape.defaultTemplates
			.partial()
			.optional(),
	})
	.strict();
export const preferenceStore = z
	.object({
		defaults: preferenceValues.extend({
			aggregateMail: z.boolean().default(true),
			showMailSummary: z.boolean().default(true),
			showMailAttachments: z.boolean().default(false),
			attachmentReminder: z.boolean().default(true),
			spellCheck: z.boolean().default(true),
			composeInNewWindow: z.boolean().default(false),
			showAiEntry: z.boolean().default(true),
			bulkView: z.enum(["tasks", "messages"]).default("tasks"),
			bulkMailPlacement: z.enum(["sent", "separate"]).default("sent"),
			customerPoolEmailNotifications: z.boolean().default(true),
			desktopNewMailNotifications: z.boolean().default(false),
			desktopPendingMailNotifications: z.boolean().default(false),
			desktopSendFailureNotifications: z.boolean().default(false),
			defaultCc: preferenceValues.shape.defaultCc.default([]),
			defaultBcc: preferenceValues.shape.defaultBcc.default([]),
			defaultTracking: preferenceValues.shape.defaultTracking.default(false),
			defaultReadReceipt: z.boolean().default(false),
			pasteFormat: preferenceValues.shape.pasteFormat.default("preserve"),
			timeZone: preferenceValues.shape.timeZone.default(DEFAULT_MAIL_TIME_ZONE),
		}),
		accounts: z.record(z.string().min(1).max(100), preferenceOverride),
	})
	.strict();
export const savePreferencesInput = z
	.object({
		mailboxAccountId: z.string().min(1).max(100).optional(),
		expectedVersion: z.number().int().min(0).nullable(),
		settings: preferenceOverride,
		inherit: z
			.array(z.enum(MAIL_COMPOSE_PREFERENCE_KEYS))
			.max(MAIL_COMPOSE_PREFERENCE_KEYS.length)
			.transform((keys) => [...new Set(keys)])
			.optional(),
	})
	.strict()
	.superRefine((input, context) => {
		if (input.mailboxAccountId)
			for (const key of MAIL_PERSONAL_PREFERENCE_KEYS)
				if (Object.hasOwn(input.settings, key))
					context.addIssue({
						code: "custom",
						path: ["settings", key],
						message:
							key === "timeZone"
								? "The mail time zone is a personal preference."
								: "These notifications are personal preferences.",
					});
		if (input.inherit && !input.mailboxAccountId)
			context.addIssue({
				code: "custom",
				path: ["inherit"],
				message: "Inheritance is available only for an owned mailbox account.",
			});
		for (const key of input.inherit ?? [])
			if (Object.hasOwn(input.settings, key))
				context.addIssue({
					code: "custom",
					path: ["settings", key],
					message:
						"A preference cannot be explicitly set and inherited together.",
				});
	});
export const resetAccountPreferencesInput = z
	.object({
		mailboxAccountId: z.string().min(1).max(100),
		expectedVersion: z.number().int().min(0).nullable(),
	})
	.strict();
export const quickTextListInput = z
	.object({
		mailboxAccountId: z.string().min(1).max(100).optional(),
		q: z.string().trim().max(120).optional(),
		globalOnly: z.boolean().optional(),
	})
	.default({});
export const quickTextInput = z.object({
	id: z.string().min(1).max(100),
	mailboxAccountId: z.string().min(1).max(100).optional(),
});
export const saveQuickTextInput = z
	.object({
		id: z.string().min(1).max(100).optional(),
		expectedVersion: z.number().int().min(0).nullable(),
		mailboxAccountId: z.string().min(1).max(100).nullable().default(null),
		name: z.string().trim().min(1).max(120),
		content: z.string().min(1).max(20000),
	})
	.strict();
export const removeQuickTextInput = z
	.object({
		id: z.string().min(1).max(100),
		expectedVersion: z.number().int().min(0),
	})
	.strict();
export type SavePreferencesInput = z.infer<typeof savePreferencesInput>;
export type SaveQuickTextInput = z.infer<typeof saveQuickTextInput>;
