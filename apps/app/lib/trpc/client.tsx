"use client";

import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import {
	createTRPCClient,
	httpBatchLink,
	httpBatchStreamLink,
	splitLink,
	type TRPCClient,
} from "@trpc/client";
import {
	createTRPCContext,
	type TRPCOptionsProxy,
} from "@trpc/tanstack-react-query";
import type { AppRouter } from "api/app-router";
import type { FC, ReactNode } from "react";
import { useState } from "react";
import { getQueryClient } from "./query-client";

const {
	TRPCProvider: ContextProvider,
	useTRPC: useTRPCContext,
	useTRPCClient: useTRPCClientContext,
} = createTRPCContext<AppRouter>();

const TRPCProvider: FC<{
	children: ReactNode;
	queryClient: QueryClient;
	trpcClient: TRPCClient<AppRouter>;
	keyPrefix?: never;
}> = ContextProvider;

export const useTRPC: () => TRPCOptionsProxy<AppRouter> = useTRPCContext;
export const useTRPCClient: () => TRPCClient<AppRouter> = useTRPCClientContext;

export function TRPCReactProvider({ children }: { children: ReactNode }) {
	const queryClient = getQueryClient();
	const [trpcClient] = useState(() =>
		createTRPCClient<AppRouter>({
			links: [
				splitLink({
					condition: (operation) => operation.type === "query",
					true: httpBatchStreamLink({ url: "/api/trpc" }),
					false: httpBatchLink({ url: "/api/trpc" }),
				}),
			],
		}),
	);

	return (
		<QueryClientProvider client={queryClient}>
			<TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
				{children}
				{process.env.NODE_ENV === "development" ? (
					<ReactQueryDevtools initialIsOpen={false} />
				) : null}
			</TRPCProvider>
		</QueryClientProvider>
	);
}
