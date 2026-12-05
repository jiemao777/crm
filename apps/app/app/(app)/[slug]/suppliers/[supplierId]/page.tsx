import { Button } from "@crm/ui/components/button";
import Link from "next/link";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { SupplierDetail } from "../supplier-detail";

export default async function SupplierPage({
	params,
}: {
	params: Promise<{ slug: string; supplierId: string }>;
}) {
	const [{ slug, supplierId }] = await Promise.all([params, requireSession()]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>供应商详情</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button variant="outline" asChild>
						<Link href={`/${encodeURIComponent(slug)}/suppliers`}>
							返回列表
						</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<SupplierDetail id={supplierId} />
			</PageShellContent>
		</PageShell>
	);
}
