import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { purchaseCopy } from "../purchase-copy";
import { CreatePurchaseOrder } from "../purchase-order-editor";
import { PurchaseHeading } from "../purchase-ui";

export async function generateMetadata() {
	return { title: purchaseCopy(await getRequestLanguage(), "create") };
}

export default async function CreatePurchaseOrderPage() {
	await requireSession();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<PurchaseHeading label="create" />
					</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<CreatePurchaseOrder />
			</PageShellContent>
		</PageShell>
	);
}
