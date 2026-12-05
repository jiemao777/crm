import type { Metadata } from "next";
import { CustomerFilingAdvice } from "@/components/crm/customer-filing-advice";
import { PageShell, PageShellContent } from "@/components/page-shell";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "建档建议" };

export default async function CustomerFilingAdvicePage() {
	await requireSession();
	return (
		<PageShell>
			<PageShellContent>
				<CustomerFilingAdvice />
			</PageShellContent>
		</PageShell>
	);
}
