import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { ReceiptList } from "./receipt-list";
import { SampleFeeQueue } from "./sample-fee-queue";

export const metadata = { title: "收款核销" };

export default async function ReceiptsPage() {
	await requireSession();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>收款核销</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<SampleFeeQueue />
				<ReceiptList />
			</PageShellContent>
		</PageShell>
	);
}
