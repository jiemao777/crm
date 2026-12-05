import type { Language } from "./i18n-core";
import { traditionalUiText } from "./traditional-ui-text";

export type UiText =
	| string
	| { parts: readonly string[]; values: readonly unknown[] };

function staticText(language: Language, value: string) {
	return language === "zh-Hant" && Object.hasOwn(traditionalUiText, value)
		? (traditionalUiText[value] ?? value)
		: value;
}

export function localizeUiText(
	language: Language,
	chinese: UiText,
	english?: string,
): string {
	if (language === "en" && english !== undefined) return english;
	if (typeof chinese === "string") return staticText(language, chinese);
	return chinese.parts
		.map(
			(part, index) =>
				staticText(language, part) +
				(index < chinese.values.length ? String(chinese.values[index]) : ""),
		)
		.join("");
}
