import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { TranslatedTitle } from "@/components/translated-text";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { CreateOrderLink } from "./create-order-link";
import { ordersSearchParams } from "./orders-search-params";
import { OrdersTable } from "./orders-table";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("order.pageTitle") };
}

export default async function OrdersPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	await requireSession();

	const values = await ordersSearchParams.load(searchParams);

	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();
	await Promise.all([
		queryClient.prefetchQuery(
			trpc.deals.orderList.queryOptions(ordersSearchParams.toInput(values)),
		),
		queryClient.prefetchQuery(trpc.users.list.queryOptions()),
		queryClient.prefetchQuery(trpc.access.me.queryOptions()),
	]);

	return (
		<HydrateClient>
			<PageShell className="min-h-0" surface="canvas">
				<PageShellHeader>
					<PageShellHeading>
						<PageShellTitle>
							<TranslatedTitle k="order.pageTitle" />
						</PageShellTitle>
					</PageShellHeading>
					<PageShellActions>
						<CreateOrderLink />
					</PageShellActions>
				</PageShellHeader>

				<PageShellContent className="min-h-0">
					<OrdersTable />
				</PageShellContent>
			</PageShell>
		</HydrateClient>
	);
}
