import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { TranslatedTitle } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { CustomerPoolTable } from "./customer-pool-table";

export const metadata = { title: "公海客户" };

export default async function CustomerPoolPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	await requireSession();
	const { slug } = await params;
	return (
		<PageShell className="min-h-0">
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<TranslatedTitle k="company.publicPool" />
					</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent className="min-h-0">
				<CustomerPoolTable workspaceSlug={slug} />
			</PageShellContent>
		</PageShell>
	);
}
