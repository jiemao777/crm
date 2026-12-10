import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import {
	PageShell,
	PageShellActions,
	PageShellContent,
	PageShellHeader,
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
		<PageShell className="-m-4 w-auto bg-muted/40 p-4">
			<PageShellHeader className="mx-auto w-full max-w-[1120px]">
				<div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
					<PageShellTitle>新建请款单</PageShellTitle>
					<div className="flex flex-wrap gap-2">
						<Badge variant="tag">请款编号保存后生成</Badge>
						<Badge variant="outline">草稿 · 保存后提交审批</Badge>
					</div>
				</div>
				<PageShellActions>
					<Button variant="outline" asChild>
						<Link href={workspaceUrl(slug, "/payment-requests")}>
							<ArrowLeft data-icon="inline-start" aria-hidden />
							返回请款列表
						</Link>
					</Button>
				</PageShellActions>
			</PageShellHeader>
			<PageShellContent>
				<PaymentRequestEditor defaultApplyDate={shanghaiDate()} />
			</PageShellContent>
		</PageShell>
	);
}
