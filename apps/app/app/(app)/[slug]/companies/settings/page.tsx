import { grantScopes } from "@crm/db/access-policy";
import { redirect } from "next/navigation";
import type { SearchParams } from "nuqs/server";
import { canImportPublicCustomers } from "@/lib/customer-import-access";
import {
	customerConfigPath,
	customerSettingsRedirect,
} from "@/lib/customer-settings-tabs";
import { requireSession } from "@/lib/session";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { workspaceUrl } from "@/lib/workspace-url";
import { EnterpriseSettingsPage } from "../../settings/enterprise-settings-page";
import { CustomerSettings } from "./customer-settings";

export default async function CustomerSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: Promise<SearchParams>;
}) {
	await requireSession();
	const [{ slug }, query] = await Promise.all([params, searchParams]);
	const destination = customerSettingsRedirect(query);
	if (destination) redirect(workspaceUrl(slug, destination));

	const access = await getServerQueryClient().fetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	const canRead =
		!access.enabled ||
		grantScopes(access.grants, "settings", "read").length > 0;
	if (
		!canRead &&
		(grantScopes(access.grants, "company", "read").length > 0 ||
			grantScopes(access.grants, "company", "create").length > 0 ||
			canImportPublicCustomers(access))
	)
		redirect(workspaceUrl(slug, customerConfigPath));

	return (
		<EnterpriseSettingsPage title="nav.customerSettings" variant="tabs">
			<CustomerSettings />
		</EnterpriseSettingsPage>
	);
}
