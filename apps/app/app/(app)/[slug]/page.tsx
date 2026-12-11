import { OperationsSwitch } from "@/components/operations/workbench-switch";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { DashboardSummary } from "./dashboard-summary";
import { OverviewGreeting } from "./overview-greeting";
import { OverviewScopeToggle } from "./overview-scope";

export default async function OverviewPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const [{ user }, { slug }] = await Promise.all([requireSession(), params]);

	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();

	await queryClient.prefetchQuery(trpc.users.me.queryOptions());

	const dashboard = (
		<PageShell surface="workbench">
			<PageShellHeader className="mx-auto w-full max-w-7xl">
				<PageShellHeading>
					<HydrateClient>
						<OverviewGreeting />
					</HydrateClient>
				</PageShellHeading>
				<PageShellActions>
					<OverviewScopeToggle />
				</PageShellActions>
			</PageShellHeader>

			<PageShellContent>
				<HydrateClient>
					<DashboardSummary />
				</HydrateClient>
			</PageShellContent>
		</PageShell>
	);
	return slug === "pangoo" ? (
		<OperationsSwitch userId={user.id} email={user.email}>
			{dashboard}
		</OperationsSwitch>
	) : (
		dashboard
	);
}
