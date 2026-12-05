import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { localizeUiText } from "@/lib/ui-text";
import { CustomerPoolDetail } from "./customer-pool-detail";

export async function generateMetadata() {
	return {
		title: localizeUiText(
			await getRequestLanguage(),
			"公海客户资料",
			"Public-pool customer",
		),
	};
}

export default async function CustomerPoolDetailPage({
	params,
}: {
	params: Promise<{ slug: string; companyId: string }>;
}) {
	await requireSession();
	const { slug, companyId } = await params;
	const language = await getRequestLanguage();
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						{localizeUiText(language, "公海客户资料", "Public-pool customer")}
					</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<CustomerPoolDetail companyId={companyId} workspaceSlug={slug} />
			</PageShellContent>
		</PageShell>
	);
}
