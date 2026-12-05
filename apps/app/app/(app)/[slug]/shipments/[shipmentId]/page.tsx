import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { ShipmentDetail } from "../shipment-detail";
import { shippingCopy } from "../shipping-copy";
import { ShippingShell } from "../shipping-shell";

export async function generateMetadata() {
	return { title: shippingCopy(await getRequestLanguage(), "detail") };
}

export default async function ShipmentPage({
	params,
}: {
	params: Promise<{ slug: string; shipmentId: string }>;
}) {
	const [{ slug, shipmentId }] = await Promise.all([params, requireSession()]);
	return (
		<ShippingShell title="detail" backHref={workspaceUrl(slug, "/shipments")}>
			<ShipmentDetail id={shipmentId} />
		</ShippingShell>
	);
}
