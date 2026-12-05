import { Button } from "@crm/ui/components/button";
import Link from "next/link";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { purchaseCopy } from "../purchase-copy";
import { PurchaseOrderDetail } from "../purchase-order-detail";
import { PurchaseHeading } from "../purchase-ui";

export async function generateMetadata() {
	return { title: purchaseCopy(await getRequestLanguage(), "detail") };
}

export default async function PurchaseOrderPage({
	params,
}: {
	params: Promise<{ slug: string; purchaseOrderId: string }>;
}) {
	const [{ slug, purchaseOrderId }] = await Promise.all([
		params,
		requireSession(),
	]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<PurchaseHeading label="detail" />
					</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button variant="outline" asChild>
						<Link href={workspaceUrl(slug, "/purchase-orders")}>
							<PurchaseHeading label="back" />
						</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<PurchaseOrderDetail id={purchaseOrderId} />
			</PageShellContent>
		</PageShell>
	);
}
