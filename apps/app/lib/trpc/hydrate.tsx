import "server-only";
import { HydrationBoundary } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { dehydrateForBrowser } from "./dehydrate";
import { getServerQueryClient } from "./server";

export function HydrateClient({ children }: { children: ReactNode }) {
	return (
		<HydrationBoundary state={dehydrateForBrowser(getServerQueryClient())}>
			{children}
		</HydrationBoundary>
	);
}
