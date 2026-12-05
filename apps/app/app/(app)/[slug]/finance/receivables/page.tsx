import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { ReceivablesReport } from "../finance-reports";

export const metadata = { title: "应收" };

export default async function Page() {
	await requireSession();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>应收</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<ReceivablesReport />
			</PageShellContent>
		</PageShell>
	);
}
