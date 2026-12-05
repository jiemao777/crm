import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { PayablesReport } from "../finance-reports";

export const metadata = { title: "应付" };

export default async function Page() {
	await requireSession();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>应付</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<PayablesReport />
			</PageShellContent>
		</PageShell>
	);
}
