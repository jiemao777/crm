import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { shippingCopy } from "../../shipments/shipping-copy";
import { ShippingShell } from "../../shipments/shipping-shell";
import { LogisticsDetail } from "../logistics-detail";

export async function generateMetadata() {
	return {
		title: shippingCopy(await getRequestLanguage(), "logisticsDetails"),
	};
}

export default async function LogisticsCompanyPage({
	params,
}: {
	params: Promise<{ slug: string; companyId: string }>;
}) {
	const [{ slug, companyId }] = await Promise.all([params, requireSession()]);
	return (
		<ShippingShell
			title="logisticsDetails"
			backHref={workspaceUrl(slug, "/logistics")}
		>
			<LogisticsDetail id={companyId} />
		</ShippingShell>
	);
}
