"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import type { TRPCClientErrorLike } from "@trpc/client";
import type { AppRouter } from "api/app-router";
import { useQueryState } from "nuqs";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { overviewParsers } from "./overview-search-params";

export function useWorkbenchSummary(
	actionHub = false,
): UseQueryResult<
	RouterOutputs["dashboard"]["summary"],
	TRPCClientErrorLike<AppRouter>
> {
	const trpc = useTRPC();
	const [scope] = useQueryState("scope", overviewParsers.scope);
	return useQuery({
		...trpc.dashboard.summary.queryOptions({
			scope,
			...(actionHub ? { actionHub } : {}),
		}),
		refetchInterval: 60000,
	});
}
