import { CompanySheet } from "@/components/crm/record-sheet/company-sheet";
import { PageShell } from "@/components/page-shell";
import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { localizeUiText } from "@/lib/ui-text";

export async function generateMetadata() {
	return {
		title: localizeUiText(
			await getRequestLanguage(),
			"客户详情",
			"Customer details",
		),
	};
}

export default async function CustomerDetailPage({
	params,
}: {
	params: Promise<{ slug: string; companyId: string }>;
}) {
	const { companyId } = await params;
	await requireSession();
	return (
		<PageShell>
			<CompanySheet key={companyId} companyId={companyId} surface="page" />
		</PageShell>
	);
}
