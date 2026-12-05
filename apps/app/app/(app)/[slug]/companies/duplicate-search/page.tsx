import { CustomerDuplicateSearch } from "@/components/crm/customer-duplicate-search";
import { PageShell, PageShellContent } from "@/components/page-shell";
import { requireSession } from "@/lib/session";

export const metadata = { title: "客户查重" };

export default async function CustomerDuplicateSearchPage() {
	await requireSession();
	return (
		<PageShell>
			<PageShellContent>
				<CustomerDuplicateSearch />
			</PageShellContent>
		</PageShell>
	);
}
