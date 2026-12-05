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
import { ReceiptEditor } from "../receipt-editor";

export const metadata = { title: "登记收款" };

export default async function Page({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: Promise<{ sampleId?: string | string[] }>;
}) {
	const [{ slug }, { sampleId }] = await Promise.all([
		params,
		searchParams,
		requireSession(),
	]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>登记收款</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button variant="outline" asChild>
						<Link href={workspaceUrl(slug, "/receipts")}>返回列表</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<ReceiptEditor
					key={typeof sampleId === "string" ? sampleId : "receipt"}
					sampleId={
						typeof sampleId === "string" && sampleId.length <= 200
							? sampleId
							: undefined
					}
				/>
			</PageShellContent>
		</PageShell>
	);
}
