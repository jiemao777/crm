import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { ShippingShell } from "../shipments/shipping-shell";
import { LogisticsList } from "./logistics-list";

export async function generateMetadata() {
	return { title: await getRequestTranslation("nav.logistics") };
}

export default async function LogisticsPage() {
	await requireSession();
	return (
		<ShippingShell title="logistics">
			<LogisticsList />
		</ShippingShell>
	);
}
