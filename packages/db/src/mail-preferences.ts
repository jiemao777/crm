import { zonedDateFormat } from "./zoned-date-format";

export const MAIL_FONT_FAMILIES = [
	"Calibri",
	"Arial",
	"Times New Roman",
	"Verdana",
] as const;
export const MAIL_FONT_SIZES = [10, 12, 14, 16, 18, 20, 24, 28, 32] as const;
export const MAIL_FONT_COLORS = [
	"#000000",
	"#333333",
	"#666666",
	"#999999",
	"#FFFFFF",
	"#0A6AFF",
	"#006B4F",
	"#CC0000",
	"#FF6600",
	"#6D28D9",
] as const;
export const MAIL_SEND_DELAYS = [0, 30, 60, 120, 300] as const;
export const MAIL_PAGE_SIZES = [25, 50, 100] as const;
export const MAIL_COMPOSE_SCENARIOS = ["new", "reply", "forward"] as const;
export const MAIL_PASTE_FORMATS = ["preserve", "plain", "ask"] as const;
export const MAIL_DESKTOP_NOTIFICATION_KEYS = [
	"desktopNewMailNotifications",
	"desktopPendingMailNotifications",
	"desktopSendFailureNotifications",
] as const;
export const MAIL_PERSONAL_NOTIFICATION_KEYS = [
	"customerPoolEmailNotifications",
	...MAIL_DESKTOP_NOTIFICATION_KEYS,
] as const;
export const MAIL_PERSONAL_PREFERENCE_KEYS = [
	...MAIL_PERSONAL_NOTIFICATION_KEYS,
	"timeZone",
] as const;
export const DEFAULT_MAIL_TIME_ZONE = "Asia/Shanghai";
export const MAIL_TIME_ZONES = [
	"Asia/Shanghai",
	"Asia/Hong_Kong",
	"Asia/Taipei",
	"Asia/Tokyo",
	"Asia/Seoul",
	"Asia/Singapore",
	"Asia/Bangkok",
	"Asia/Kolkata",
	"Asia/Dubai",
	"Europe/Moscow",
	"Europe/Istanbul",
	"Europe/Berlin",
	"Europe/Paris",
	"Europe/London",
	"UTC",
	"America/Sao_Paulo",
	"America/New_York",
	"America/Chicago",
	"America/Denver",
	"America/Los_Angeles",
	"Australia/Sydney",
] as const;

export function isMailTimeZone(value: string) {
	try {
		zonedDateFormat("en-US", { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

export const MAIL_COMPOSE_PREFERENCE_KEYS = [
	"defaultCc",
	"defaultBcc",
	"defaultTracking",
	"defaultReadReceipt",
	"pasteFormat",
	"attachmentReminder",
	"spellCheck",
	"composeInNewWindow",
	"showAiEntry",
	"bulkView",
	"bulkMailPlacement",
] as const;
export type MailComposePreferenceKey =
	(typeof MAIL_COMPOSE_PREFERENCE_KEYS)[number];

export type MailComposeScenario = (typeof MAIL_COMPOSE_SCENARIOS)[number];
export type MailDefaultTemplates = Record<MailComposeScenario, string | null>;
export type MailPreferences = {
	aggregateMail: boolean;
	showMailSummary: boolean;
	showMailAttachments: boolean;
	readingMode: "split" | "list";
	fontFamily: (typeof MAIL_FONT_FAMILIES)[number];
	fontSize: (typeof MAIL_FONT_SIZES)[number];
	fontColor: (typeof MAIL_FONT_COLORS)[number];
	mergeSubjectPrefixes: boolean;
	attachmentReminder: boolean;
	spellCheck: boolean;
	composeInNewWindow: boolean;
	showAiEntry: boolean;
	bulkView: "tasks" | "messages";
	bulkMailPlacement: "sent" | "separate";
	afterDelete: "next" | "list";
	afterMove: "next" | "list";
	afterReport: "next" | "list";
	pageSize: (typeof MAIL_PAGE_SIZES)[number];
	sendDelaySeconds: (typeof MAIL_SEND_DELAYS)[number];
	bulkIntervalSeconds: number;
	newMailNotifications: boolean;
	customerPoolEmailNotifications: boolean;
	desktopNewMailNotifications: boolean;
	desktopPendingMailNotifications: boolean;
	desktopSendFailureNotifications: boolean;
	defaultSenderMailboxAccountId: string | null;
	defaultTemplates: MailDefaultTemplates;
	defaultCc: string[];
	defaultBcc: string[];
	defaultTracking: boolean;
	defaultReadReceipt: boolean;
	pasteFormat: (typeof MAIL_PASTE_FORMATS)[number];
	timeZone: string;
};
export type MailPreferenceOverride = Partial<
	Omit<MailPreferences, "defaultTemplates">
> & { defaultTemplates?: Partial<MailDefaultTemplates> };
export type MailPreferenceStore = {
	defaults: MailPreferences;
	accounts: Record<string, MailPreferenceOverride>;
};

export function defaultMailPreferences(): MailPreferences {
	return {
		aggregateMail: true,
		showMailSummary: true,
		showMailAttachments: false,
		readingMode: "split",
		fontFamily: "Calibri",
		fontSize: 16,
		fontColor: "#000000",
		mergeSubjectPrefixes: true,
		attachmentReminder: true,
		spellCheck: true,
		composeInNewWindow: false,
		showAiEntry: true,
		bulkView: "tasks",
		bulkMailPlacement: "sent",
		afterDelete: "next",
		afterMove: "next",
		afterReport: "next",
		pageSize: 100,
		sendDelaySeconds: 0,
		bulkIntervalSeconds: 30,
		newMailNotifications: true,
		customerPoolEmailNotifications: true,
		desktopNewMailNotifications: true,
		desktopPendingMailNotifications: false,
		desktopSendFailureNotifications: false,
		defaultSenderMailboxAccountId: null,
		defaultTemplates: { new: null, reply: null, forward: null },
		defaultCc: [],
		defaultBcc: [],
		defaultTracking: false,
		defaultReadReceipt: false,
		pasteFormat: "preserve",
		timeZone: DEFAULT_MAIL_TIME_ZONE,
	};
}

export const DESKTOP_NEW_MAIL_DEFAULT_ON_SINCE = new Date(
	"2026-12-11T06:00:00.000Z",
);

export function desktopNewMailEnabled(
	stored: boolean | undefined,
	savedAt: Date | undefined,
): boolean {
	if (savedAt && savedAt < DESKTOP_NEW_MAIL_DEFAULT_ON_SINCE) return true;
	return stored ?? defaultMailPreferences().desktopNewMailNotifications;
}

export function normalizeMailPreferenceAddresses(values: readonly string[]) {
	return [...new Set(values.map((value) => value.trim().toLowerCase()))];
}

export function resolveMailPreferences(
	defaults: MailPreferenceOverride = {},
	override: MailPreferenceOverride = {},
	accountScope = false,
): MailPreferences {
	const baseline = defaultMailPreferences();
	return {
		...baseline,
		...defaults,
		...override,
		customerPoolEmailNotifications:
			(!accountScope ? override.customerPoolEmailNotifications : undefined) ??
			defaults.customerPoolEmailNotifications ??
			baseline.customerPoolEmailNotifications,
		desktopNewMailNotifications:
			(!accountScope ? override.desktopNewMailNotifications : undefined) ??
			defaults.desktopNewMailNotifications ??
			baseline.desktopNewMailNotifications,
		desktopPendingMailNotifications:
			(!accountScope ? override.desktopPendingMailNotifications : undefined) ??
			defaults.desktopPendingMailNotifications ??
			baseline.desktopPendingMailNotifications,
		desktopSendFailureNotifications:
			(!accountScope ? override.desktopSendFailureNotifications : undefined) ??
			defaults.desktopSendFailureNotifications ??
			baseline.desktopSendFailureNotifications,
		defaultCc: normalizeMailPreferenceAddresses(
			override.defaultCc ?? defaults.defaultCc ?? baseline.defaultCc,
		),
		defaultBcc: normalizeMailPreferenceAddresses(
			override.defaultBcc ?? defaults.defaultBcc ?? baseline.defaultBcc,
		),
		defaultTracking:
			override.defaultTracking ??
			defaults.defaultTracking ??
			baseline.defaultTracking,
		pasteFormat:
			override.pasteFormat ?? defaults.pasteFormat ?? baseline.pasteFormat,
		timeZone:
			(!accountScope ? override.timeZone : undefined) ??
			defaults.timeZone ??
			baseline.timeZone,
		defaultTemplates: {
			...baseline.defaultTemplates,
			...defaults.defaultTemplates,
			...override.defaultTemplates,
		},
	};
}

export function mailPreferenceOverride(
	defaults: MailPreferences,
	values: MailPreferences,
): MailPreferenceOverride {
	const changed: MailPreferenceOverride = {};
	for (const key of Object.keys(values) as (keyof MailPreferences)[]) {
		if (key === "defaultTemplates") {
			const templates: Partial<MailDefaultTemplates> = {};
			for (const mode of MAIL_COMPOSE_SCENARIOS)
				if (values.defaultTemplates[mode] !== defaults.defaultTemplates[mode])
					templates[mode] = values.defaultTemplates[mode];
			if (Object.keys(templates).length) changed.defaultTemplates = templates;
		} else if (key === "defaultCc" || key === "defaultBcc") {
			const addresses = normalizeMailPreferenceAddresses(values[key]);
			const inherited = normalizeMailPreferenceAddresses(defaults[key]);
			if (
				addresses.length !== inherited.length ||
				addresses.some((value, index) => value !== inherited[index])
			)
				changed[key] = addresses;
		} else if (values[key] !== defaults[key])
			Object.assign(changed, { [key]: values[key] });
	}
	return changed;
}

export function mailComposeScenario(
	mode: "NEW" | "REPLY" | "REPLY_ALL" | "FORWARD",
): MailComposeScenario {
	return mode === "NEW" ? "new" : mode === "FORWARD" ? "forward" : "reply";
}

export function normalizeMailSubjectPrefix(
	subject: string,
	mode: "reply" | "forward",
	merge = true,
): string {
	const prefix = mode === "forward" ? "Fwd" : "Re";
	const body = merge
		? subject.replace(/^(?:(?:re|fw|fwd|回复|答复|转发)\s*[:：]\s*)+/i, "")
		: subject;
	return `${prefix}: ${body}`;
}
