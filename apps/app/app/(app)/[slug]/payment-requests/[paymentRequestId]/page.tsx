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
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { PaymentRequestDetail } from "../payment-request-detail";

export const metadata = { title: "请款单详情" };

export default async function PaymentRequestPage({
	params,
}: {
	params: Promise<{ slug: string; paymentRequestId: string }>;
}) {
	const [{ slug, paymentRequestId }] = await Promise.all([
		params,
		requireSession(),
	]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>请款单详情</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button variant="outline" asChild>
						<Link href={workspaceUrl(slug, "/payment-requests")}>返回列表</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<PaymentRequestDetail id={paymentRequestId} />
			</PageShellContent>
		</PageShell>
	);
}
