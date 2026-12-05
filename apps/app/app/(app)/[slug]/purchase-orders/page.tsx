import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { TranslatedTitle } from "@/components/translated-text";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { PurchaseOrderList } from "./purchase-order-list";

export async function generateMetadata() {
	return { title: await getRequestTranslation("nav.purchaseOrders") };
}

export default async function PurchaseOrdersPage() {
	await requireSession();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<TranslatedTitle k="nav.purchaseOrders" />
					</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<PurchaseOrderList />
			</PageShellContent>
		</PageShell>
	);
}
