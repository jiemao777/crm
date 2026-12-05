import type { Metadata } from "next";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { TranslatedTitle } from "@/components/translated-text";
import { shanghaiDate } from "@/lib/business-date";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { CreateOrderWorkspace } from "./create-order-workspace";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("order.newSalesOrder") };
}

export default async function CreateOrderPage() {
	await requireSession();
	return (
		<PageShell surface="canvas">
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<TranslatedTitle k="order.newSalesOrder" />
					</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent className="min-w-0">
				<CreateOrderWorkspace initialOrderDate={shanghaiDate()} />
			</PageShellContent>
		</PageShell>
	);
}
