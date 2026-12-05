import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { PaymentRequestList } from "./payment-request-list";

export const metadata = { title: "请款单／付款" };

export default async function PaymentRequestsPage() {
	await requireSession();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>请款单／付款</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<PaymentRequestList />
			</PageShellContent>
		</PageShell>
	);
}
