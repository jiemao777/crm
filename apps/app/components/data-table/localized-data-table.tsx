"use client";

import { DataTable, type DataTableProps } from "@crm/ui/components/data-table";
import type { TablePaginationLabels } from "@crm/ui/components/table-pagination";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

export type {
	DataTableColumn,
	DataTableExpandable,
	DataTableFacet,
	DataTableLabels,
	DataTableProps,
	DataTableTabs,
} from "@crm/ui/components/data-table";

export function LocalizedDataTable<TRow, TSub = unknown>(
	props: DataTableProps<TRow, TSub>,
) {
	const { t, language } = useLanguage();
	const pagination = useTablePaginationLabels();
	const labels = {
		close: t("common.close"),
		columnSearch: localizeUiText(language, "输入字段搜索", "Search fields"),
		selectedColumns: localizeUiText(language, "已选字段", "Selected fields"),
		all: t("table.all"),
		settings: t("table.settings"),
		clearFilters: t("table.clearFilters"),
		filters: t("table.filters"),
		filterTitle: localizeUiText(language, "筛选条件", "Filter conditions"),
		applyFilters: localizeUiText(language, "筛选", "Apply"),
		fields: localizeUiText(language, "列表字段", "Fields"),
		set: localizeUiText(language, "设置", "Set"),
		rowHeight: localizeUiText(language, "表格行高", "Row height"),
		compact: localizeUiText(language, "紧凑", "Compact"),
		loose: localizeUiText(language, "宽松", "Loose"),
		columnWidth: localizeUiText(language, "表格列宽", "Column width"),
		striped: localizeUiText(language, "显示斑马纹", "Zebra stripes"),
		bordered: localizeUiText(language, "显示竖向分割线", "Vertical dividers"),
		columnTitle: localizeUiText(
			language,
			"设置显示字段",
			"Set displayed fields",
		),
		columnTitleForView: (view: string) =>
			localizeUiText(
				language,
				`设置「${view}」显示字段`,
				`Set fields shown in “${view}”`,
			),
		optionalColumns: localizeUiText(language, "可选字段", "Available fields"),
		frozenColumns: localizeUiText(language, "冻结列", "Frozen columns"),
		unfrozenColumns: localizeUiText(language, "非冻结列", "Other columns"),
		cancel: localizeUiText(language, "取消", "Cancel"),
		confirm: localizeUiText(language, "确定", "OK"),
		sort: t("table.sort"),
		sortBy: t("table.sortBy"),
		detail: t("common.detail"),
		ascending: t("table.ascending"),
		descending: t("table.descending"),
		columns: t("table.columns"),
		toggleColumns: t("table.toggleColumns"),
		noResults: t("common.noResults"),
		...props.labels,
		pagination: {
			...pagination,
			...props.labels?.pagination,
		},
	};

	return <DataTable {...props} labels={labels} />;
}

export function useTablePaginationLabels(): TablePaginationLabels {
	const { t, language } = useLanguage();
	return {
		noResults: t("common.noResults"),
		showing: (start: string, end: string, total: string) =>
			t("common.showingResults", { start, end, total }),
		previous: t("common.previous"),
		next: t("common.next"),
		total: (total: string) =>
			language === "en"
				? `${total} total`
				: localizeUiText(language, {
						parts: ["共 ", " 条"],
						values: [total],
					}),
		perPage: (size: number) =>
			language === "en"
				? `${size} / page`
				: localizeUiText(language, { parts: ["", " 条/页"], values: [size] }),
		pageSize:
			language === "en"
				? "Rows per page"
				: localizeUiText(language, "每页条数"),
		jump: language === "en" ? "Go to" : localizeUiText(language, "跳至"),
		page: language === "en" ? "Page" : localizeUiText(language, "页"),
	};
}
