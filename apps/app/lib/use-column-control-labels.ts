"use client";

import type { ColumnOrderLabels } from "@crm/ui/components/column-order-control";
import { useLanguage } from "./i18n";
import { localizeUiText } from "./ui-text";

export function useColumnControlLabels(): {
	visibility: string;
	order: ColumnOrderLabels;
} {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	return {
		visibility: text("列", "Columns"),
		order: {
			trigger: text("列顺序", "Column order"),
			title: text("调整列顺序", "Arrange columns"),
			column: text("要移动的列", "Column to move"),
			earlier: text("向前移动", "Move earlier"),
			later: text("向后移动", "Move later"),
		},
	};
}
