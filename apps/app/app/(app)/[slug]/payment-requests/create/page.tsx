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
import { shanghaiDate } from "@/lib/business-date";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { PaymentRequestEditor } from "../payment-request-editor";

export const metadata = { title: "新建请款单" };

export default async function CreatePaymentRequestPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const [{ slug }] = await Promise.all([params, requireSession()]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>新建请款单</PageShellTitle>
				</PageShellHeading>
				<PageShellActions>
					<Button variant="outline" asChild>
						<Link href={workspaceUrl(slug, "/payment-requests")}>返回列表</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<PaymentRequestEditor defaultApplyDate={shanghaiDate()} />
			</PageShellContent>
		</PageShell>
	);
}
