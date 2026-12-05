import type { TranslationKey } from "./i18n-core";

const DRAFT_ERRORS: Readonly<Record<string, TranslationKey>> = {
	"This draft has changed. Your local edits have not been saved. Reopen the latest draft before editing it again.":
		"mail.draftChangedNotSaved",
	"This draft has changed and was not deleted.": "mail.draftChangedNotDeleted",
	"This draft has changed and was not sent. Reopen the latest draft before sending.":
		"mail.draftChangedNotSent",
	"The draft attachments changed. Reopen the latest draft before sending or deleting it.":
		"mail.draftAttachmentsChanged",
	"This rich-text draft requires the current editor. Reopen it before editing.":
		"mail.draftNeedsEditor",
	"The rich-text draft derivatives changed. Reopen and save it before sending.":
		"mail.draftDerivativesChanged",
	"This draft is already being sent.": "mail.draftAlreadySending",
	"A sending or sent draft cannot be changed.": "mail.draftLocked",
};

export function draftErrorMessage(
	error: unknown,
	t: (key: TranslationKey) => string,
): string {
	const message = error instanceof Error ? error.message : String(error);
	const key = Object.hasOwn(DRAFT_ERRORS, message)
		? DRAFT_ERRORS[message]
		: undefined;
	return key ? t(key) : message;
}
