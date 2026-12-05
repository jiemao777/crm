import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { shippingCopy } from "../../shipments/shipping-copy";
import { ShippingShell } from "../../shipments/shipping-shell";
import { CreateLogistics } from "../logistics-editor";

export async function generateMetadata() {
	return { title: shippingCopy(await getRequestLanguage(), "createLogistics") };
}

export default async function CreateLogisticsPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const [{ slug }] = await Promise.all([params, requireSession()]);
	return (
		<ShippingShell
			title="createLogistics"
			backHref={workspaceUrl(slug, "/logistics")}
		>
			<CreateLogistics />
		</ShippingShell>
	);
}
