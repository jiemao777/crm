import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { ShipmentList } from "./shipment-list";
import { ShippingShell } from "./shipping-shell";

export async function generateMetadata() {
	return { title: await getRequestTranslation("nav.shipments") };
}

export default async function ShipmentsPage() {
	await requireSession();
	return (
		<ShippingShell title="shipments">
			<ShipmentList />
		</ShippingShell>
	);
}
