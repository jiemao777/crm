"use client";

import type { UiStyle } from "@crm/ui/lib/ui-style";
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import type { TRPCClientErrorLike } from "@trpc/client";
import type { AppRouter } from "api/app-router";
import { useQueryState } from "nuqs";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { type OverviewScope, overviewParsers } from "./overview-search-params";

export function workbenchQueries(
	scope: OverviewScope,
	uiStyle: UiStyle,
	view: string | null,
	consumer: "dashboard" | "greeting",
) {
	const actionHub = uiStyle === "lark" && view !== "tasks";
	const active = consumer === "dashboard";
	return {
		input: { scope, ...(actionHub ? { actionHub: true } : {}) },
		active,
		insights: active && view !== "tasks",
		mail: active && actionHub,
	};
}

export function useWorkbenchSummary(
	uiStyle: UiStyle,
	consumer: "dashboard" | "greeting",
): {
	scope: OverviewScope;
	view: string | null;
	queries: ReturnType<typeof workbenchQueries>;
	summaryQuery: UseQueryResult<
		RouterOutputs["dashboard"]["summary"],
		TRPCClientErrorLike<AppRouter>
	>;
} {
	const trpc = useTRPC();
	const [scope] = useQueryState("scope", overviewParsers.scope);
	const [view] = useQueryState("workbench");
	const queries = workbenchQueries(scope, uiStyle, view, consumer);
	const summaryQuery = useQuery({
		...trpc.dashboard.summary.queryOptions(queries.input),
		enabled: queries.active,
		refetchInterval: queries.active ? 60000 : false,
	});
	return { scope, view, queries, summaryQuery };
}
