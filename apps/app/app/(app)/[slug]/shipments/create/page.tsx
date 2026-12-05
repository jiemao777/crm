import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { CreateShipment } from "../shipment-editor";
import { shippingCopy } from "../shipping-copy";
import { ShippingShell } from "../shipping-shell";

export async function generateMetadata() {
	return { title: shippingCopy(await getRequestLanguage(), "createShipment") };
}

export default async function CreateShipmentPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: Promise<{ orderId?: string | string[] }>;
}) {
	const [{ slug }, search] = await Promise.all([
		params,
		searchParams,
		requireSession(),
	]);
	const orderId =
		typeof search.orderId === "string" ? search.orderId : undefined;
	return (
		<ShippingShell
			title="createShipment"
			backHref={workspaceUrl(slug, "/shipments")}
		>
			<CreateShipment orderId={orderId} />
		</ShippingShell>
	);
}
