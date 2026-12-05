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
import { workspaceUrl } from "@/lib/workspace-url";
import { ReceiptDetail } from "../receipt-detail";

export const metadata = { title: "收款单详情" };

export default async function Page({
	params,
}: {
	params: Promise<{ slug: string; receiptId: string }>;
}) {
	const [{ slug, receiptId }] = await Promise.all([params, requireSession()]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>收款单详情</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button variant="outline" asChild>
						<Link href={workspaceUrl(slug, "/receipts")}>返回列表</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<ReceiptDetail id={receiptId} />
			</PageShellContent>
		</PageShell>
	);
}
