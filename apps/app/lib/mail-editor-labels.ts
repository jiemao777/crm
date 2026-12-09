"use client";
import { useLanguage } from "@/lib/i18n";
export function useMailEditorLabels() {
	const { t } = useLanguage();
	return {
		body: t("mail.writeMessage"),
		bold: t("mail.editor.bold"),
		italic: t("mail.editor.italic"),
		underline: t("mail.editor.underline"),
		bullets: t("mail.editor.bullets"),
		numbers: t("mail.editor.numbers"),
		link: t("mail.editor.link"),
		linkUrl: t("mail.editor.linkUrl"),
		apply: t("mail.editor.apply"),
		cancel: t("common.cancel"),
		table: t("mail.editor.table"),
		image: t("mail.editor.image"),
		imageResize: t("mail.editor.resizeImage"),
		undo: t("mail.editor.undo"),
		redo: t("mail.editor.redo"),
		fontFamily: t("mail.editor.fontFamily"),
		fontSize: t("mail.editor.fontSize"),
		fontColor: t("mail.editor.fontColor"),
		highlight: t("mail.editor.highlight"),
		noHighlight: t("mail.editor.noHighlight"),
		lineSpacing: t("mail.editor.lineSpacing"),
		defaultSpacing: t("mail.editor.defaultSpacing"),
		formatPainter: t("mail.editor.formatPainter"),
		alignLeft: t("mail.editor.alignLeft"),
		alignCenter: t("mail.editor.alignCenter"),
		alignRight: t("mail.editor.alignRight"),
		alignJustify: t("mail.editor.alignJustify"),
		clearFormatting: t("mail.editor.clearFormatting"),
		pasteTitle: t("mail.editor.pasteTitle"),
		pastePlain: t("mail.editor.pastePlain"),
		pastePreserve: t("mail.editor.pastePreserve"),
		pasteStale: t("mail.editor.pasteStale"),
	};
}
