"use client";

import { CustomerWorkspace as Workspace } from "@crm/ui/components/customer-workspace";
import type { DataTableFacet } from "@crm/ui/components/data-table";
import type { TableQueryState } from "@crm/ui/lib/table-query";
import type { ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";

export function CustomerWorkspace({
	query,
	facets,
	counts,
	total,
	children,
	navigation,
	defaultCollapsed = false,
	groupExtras,
	onDimensionSelect,
}: {
	onDimensionSelect?: (id: string) => void;
	defaultCollapsed?: boolean;
	groupExtras?: Record<string, ReactNode>;
	query: TableQueryState;
	facets: DataTableFacet[];
	counts?: Record<string, Record<string, number>>;
	total?: number;
	children: ReactNode;
	navigation?: ReactNode;
}) {
	const { t } = useLanguage();
	return (
		<Workspace
			onDimensionSelect={onDimensionSelect}
			groupExtras={groupExtras}
			defaultCollapsed={defaultCollapsed}
			title={t("customerWorkspace.groups")}
			allLabel={t("table.all")}
			collapseLabel={t("customerWorkspace.collapse")}
			expandLabel={t("customerWorkspace.expand")}
			groups={facets.map((facet) => ({
				...facet,
				value: query.filters[facet.id] ?? "all",
				count:
					total === undefined
						? undefined
						: facet.id === "contactWindow"
							? counts?.contactWindow?.last7days
							: total,
				options: facet.options.map((option) => ({
					...option,
					count: counts?.[facet.id]?.[option.value],
				})),
			}))}
			onSelect={query.setFilter}
			navigation={navigation}
		>
			{children}
		</Workspace>
	);
}
