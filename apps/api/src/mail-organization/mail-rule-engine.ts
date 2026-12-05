import type { MailAction, MailCondition } from "./mail-organization.contracts";

export type RuleMessage = {
	fromEmail: string;
	recipients: unknown;
	subject: string | null;
	body: string | null;
	direction: string;
	attachments: { filename: string }[];
};
export function recipientEmails(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((entry) =>
		entry &&
		typeof entry === "object" &&
		"email" in entry &&
		typeof entry.email === "string"
			? [entry.email.trim().toLowerCase()]
			: [],
	);
}
export function conditionMatches(
	message: RuleMessage,
	condition: MailCondition,
) {
	const values =
		condition.field === "from"
			? [message.fromEmail]
			: condition.field === "to"
				? recipientEmails(message.recipients)
				: condition.field === "attachment"
					? message.attachments.map((file) => file.filename)
					: condition.field === "direction"
						? [message.direction]
						: [message[condition.field] ?? ""];
	const expected = condition.value.toLowerCase();
	return values.some((value) =>
		condition.operator === "exact"
			? value.toLowerCase() === expected
			: value.toLowerCase().includes(expected),
	);
}
export function ruleMatches(
	message: RuleMessage,
	conditions: MailCondition[],
	match: string,
) {
	return (
		conditions.length > 0 &&
		(match === "ANY"
			? conditions.some((condition) => conditionMatches(message, condition))
			: conditions.every((condition) => conditionMatches(message, condition)))
	);
}
export function normalizeBlacklist(kind: string, value: string) {
	const normalized = value.trim().toLowerCase().replace(/^@/, "");
	if (kind === "ADDRESS") {
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return null;
	} else if (
		!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(
			normalized,
		)
	)
		return null;
	return normalized;
}
export function blacklistMatches(
	address: string,
	entry: { kind: string; value: string },
) {
	const value = address.trim().toLowerCase();
	if (entry.kind === "ADDRESS") return value === entry.value;
	const domain = value.slice(value.lastIndexOf("@") + 1);
	return domain === entry.value || domain.endsWith(`.${entry.value}`);
}
export function actionPatch(actions: MailAction[], now: Date) {
	const patch: {
		isRead?: boolean;
		starred?: boolean;
		archivedAt?: Date;
		deletedAt?: Date;
		notificationsMuted?: boolean;
		folderId?: string;
	} = {};
	const labelIds = new Set<string>();
	for (const action of actions) {
		if (action.type === "folder") patch.folderId = action.folderId;
		else if (action.type === "label") labelIds.add(action.labelId);
		else if (action.type === "read" || action.type === "unread")
			patch.isRead = action.type === "read";
		else if (action.type === "star" || action.type === "unstar")
			patch.starred = action.type === "star";
		else if (action.type === "archive") patch.archivedAt = now;
		else if (action.type === "trash") patch.deletedAt = now;
		else if (action.type === "mute") patch.notificationsMuted = true;
	}
	return { patch, labelIds: [...labelIds] };
}
export function descendantFolderIds(
	folders: { id: string; parentId: string | null }[],
	id: string,
) {
	const found = new Set([id]);
	for (let previous = 0; previous !== found.size; ) {
		previous = found.size;
		for (const folder of folders)
			if (folder.parentId && found.has(folder.parentId)) found.add(folder.id);
	}
	return [...found];
}
