import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { QuotationBrowser } from "@/components/quotations/quotation-browser";
import { requireSession } from "@/lib/session";
export default async function QuotationsPage({
	searchParams,
}: {
	searchParams: Promise<{ companyId?: string; id?: string; import?: string }>;
}) {
	await requireSession();
	const { companyId, id, import: importMode } = await searchParams;
	return (
		<PageShell surface="canvas">
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>报价单</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<QuotationBrowser
					key={JSON.stringify([id, companyId, importMode])}
					companyId={companyId}
					initialId={id}
					importOpen={importMode === "1"}
				/>
			</PageShellContent>
		</PageShell>
	);
}
