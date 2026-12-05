import type { Metadata } from "next";
import { OrderDetailPage } from "@/components/crm/order-detail-page";
import { PageShell } from "@/components/page-shell";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("order.pageTitle") };
}

export default async function OrderDetailRoute({
	params,
}: {
	params: Promise<{ slug: string; orderId: string }>;
}) {
	const { orderId } = await params;
	await requireSession();
	return (
		<PageShell>
			<OrderDetailPage key={orderId} orderId={orderId} />
		</PageShell>
	);
}
