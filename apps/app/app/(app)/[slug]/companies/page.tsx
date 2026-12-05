import { isCustomerContinent } from "@crm/db/customer-continents";
import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";
import { PageShell, PageShellContent } from "@/components/page-shell";
import {
	customerFilterApiCriteria,
	parseCustomerFilterCriteria,
} from "@/lib/customer-filter-criteria";
import { customerView } from "@/lib/customer-monitor-views";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import type { RouterInputs } from "@/lib/trpc/types";
import { CompaniesClient } from "./companies-client";
import { companiesSearchParams } from "./companies-search-params";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("company.title") };
}

export default async function CompaniesPage({
	searchParams,
	params,
}: {
	searchParams: Promise<SearchParams>;
	params: Promise<{ slug: string }>;
}) {
	await requireSession();
	await params;

	const values = await companiesSearchParams.load(searchParams);
	const input = companiesSearchParams.toInput(values);
	const advancedCriteria = parseCustomerFilterCriteria(input.criteria);

	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();
	const listInput: RouterInputs["companies"]["list"] = {
		...input,
		view: customerView(input.view),
		continent: isCustomerContinent(input.continent) ? input.continent : "all",
		scope:
			input.scope === "mine"
				? "mine"
				: input.scope === "followed"
					? "followed"
					: "all",
		contactWindow: ([
			"last7days",
			"last14days",
			"last30days",
			"last90days",
		].includes(input.contactWindow)
			? input.contactWindow
			: "all") as
			| "all"
			| "last7days"
			| "last14days"
			| "last30days"
			| "last90days",
		name: input.name === "all" ? "" : input.name,
		email: input.email === "all" ? "" : input.email,
		following: (input.following === "true" || input.following === "false"
			? input.following
			: "all") as "all" | "true" | "false",
		criteria: customerFilterApiCriteria(advancedCriteria),
	};
	await Promise.all([
		queryClient.prefetchQuery(trpc.companies.list.queryOptions(listInput)),
		queryClient.prefetchQuery(trpc.users.list.queryOptions()),
		queryClient.prefetchQuery(trpc.access.myFieldPermissions.queryOptions()),
	]);

	return (
		<PageShell className="min-h-0">
			<PageShellContent className="min-h-0">
				<HydrateClient>
					<CompaniesClient input={listInput} />
				</HydrateClient>
			</PageShellContent>
		</PageShell>
	);
}
