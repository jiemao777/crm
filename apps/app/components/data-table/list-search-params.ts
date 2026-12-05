import type { SortDirection } from "@crm/ui/lib/table-query";
import {
	createLoader,
	type LoaderFunction,
	type ParserBuilder,
	parseAsInteger,
	parseAsNumberLiteral,
	parseAsString,
	parseAsStringLiteral,
} from "nuqs/server";

const SORT_DIRECTIONS = ["asc", "desc"] as const;

type StringParser = ParserBuilder<string> & { defaultValue: string };

export const searchParsers = {
	q: parseAsString.withDefault(""),
	page: parseAsInteger.withDefault(1).withOptions({ history: "push" }),
};

type ListParsers<TKey extends string> = {
	q: StringParser;
	sort: StringParser;
	dir: ParserBuilder<SortDirection> & { defaultValue: SortDirection };
	page: ParserBuilder<number> & { defaultValue: number };
	pageSize: ParserBuilder<number> & { defaultValue: number };
} & { [K in TKey]: StringParser };

export type ListSearchValues<TKey extends string> = {
	q: string;
	sort: string;
	dir: SortDirection;
	page: number;
	pageSize: number;
} & { [K in TKey]: string };

export type ListInput<TKey extends string> = {
	q: string;
	sort: string;
	dir: SortDirection;
	page: number;
	pageSize: number;
} & { [K in TKey]: string };

export type ListTableConfig<
	TTab extends string,
	TFacet extends string,
	TSearch extends string = never,
> = {
	defaultSort?: string;
	defaultDir?: SortDirection;
	pageSize?: number;
	pageSizes?: readonly number[];
	tabId?: TTab;
	facetIds?: readonly TFacet[];
	facetDefaults?: Partial<Record<TFacet, string>>;
	facetValues?: Partial<Record<TFacet, readonly string[]>>;
	searchIds?: readonly TSearch[];
};

export type ListSearchParams<
	TTab extends string,
	TFacet extends string,
	TSearch extends string = never,
> = {
	config: ListTableConfig<TTab, TFacet, TSearch> & {
		defaultSort: string;
		defaultDir: SortDirection;
		pageSize: number;
		pageSizes: readonly number[];
	};
	parsers: ListParsers<TTab | TFacet | TSearch>;
	load: LoaderFunction<ListParsers<TTab | TFacet | TSearch>>;
	toInput: (
		values: ListSearchValues<TTab | TFacet | TSearch>,
	) => ListInput<TTab | TFacet | TSearch>;
};

export function createListSearchParams<
	TTab extends string = never,
	TFacet extends string = never,
	TSearch extends string = never,
>(
	config: ListTableConfig<TTab, TFacet, TSearch> = {},
): ListSearchParams<TTab, TFacet, TSearch> {
	const {
		defaultSort = "",
		defaultDir = "asc",
		pageSize = 25,
		pageSizes = [20, 25, 50, 100],
		tabId,
		facetIds = [],
		facetDefaults,
		facetValues,
		searchIds = [],
	} = config;

	const extras: Record<string, StringParser> = {};

	if (tabId) extras[tabId] = parseAsString.withDefault("all");
	for (const id of facetIds) {
		const allowed = facetValues?.[id];
		extras[id] = (
			allowed ? parseAsStringLiteral(allowed) : parseAsString
		).withDefault(facetDefaults?.[id] ?? "all");
	}
	for (const id of searchIds) {
		extras[id] = parseAsString.withDefault("");
	}

	const parsers = {
		...searchParsers,
		pageSize: parseAsNumberLiteral<number>([...pageSizes]).withDefault(
			pageSize,
		),
		sort: parseAsString.withDefault(defaultSort),
		dir: parseAsStringLiteral(SORT_DIRECTIONS).withDefault(defaultDir),
		...extras,
	} as ListParsers<TTab | TFacet | TSearch>;

	const keys = [...(tabId ? [tabId] : []), ...facetIds, ...searchIds] as (
		| TTab
		| TFacet
		| TSearch
	)[];

	return {
		config: { ...config, defaultSort, defaultDir, pageSize, pageSizes },
		parsers,
		load: createLoader(parsers),
		toInput: (values) => {
			const selected: Record<string, string> = {};
			for (const key of keys) {
				selected[key] = values[key] ?? "";
			}
			for (const id of facetIds) {
				selected[id] = values[id] ?? facetDefaults?.[id] ?? "all";
			}
			if (tabId) selected[tabId] = values[tabId] ?? "all";

			return {
				q: values.q.trim(),
				sort: values.sort,
				dir: values.dir,
				page: values.page > 0 ? values.page : 1,
				pageSize: pageSizes.includes(values.pageSize)
					? values.pageSize
					: pageSize,
				...selected,
			} as ListInput<TTab | TFacet | TSearch>;
		},
	};
}
