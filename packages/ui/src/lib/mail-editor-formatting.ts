import { readMailTextStyle } from "@crm/db/mail-content";

export type MailEditorDefaultFormatting = {
	fontFamily: string;
	fontSize: number;
	color?: string;
	fontColor?: string;
};

export function mailTypingStyle(
	formatting: MailEditorDefaultFormatting | undefined,
	current: Record<string, unknown>,
	ancestors: string[] = [],
) {
	if (
		!formatting ||
		ancestors.some((type) => type === "signature" || type === "blockquote")
	)
		return null;
	try {
		return readMailTextStyle({
			...readMailTextStyle({
				fontFamily: formatting.fontFamily,
				fontSize: `${formatting.fontSize}px`,
				color: formatting.color ?? formatting.fontColor ?? "#000000",
			}),
			...Object.fromEntries(
				Object.entries(current).filter(([, value]) => value != null),
			),
		});
	} catch {
		return null;
	}
}
