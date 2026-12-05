import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import Link from "next/link";
import { CustomerCommunicationReport } from "@/components/crm/customer-communication-report";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { customerCommunicationReportRange } from "@/lib/customer-communication-report";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";

export const metadata = { title: "客户跟进趋势" };

export default async function CustomerFollowupReportPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string; companyId: string }>;
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	await requireSession();
	const { slug, companyId } = await params;
	const result = customerCommunicationReportRange.safeParse(await searchParams);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>客户跟进趋势</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<Button asChild variant="outline">
					<Link
						href={workspaceUrl(
							slug,
							`/companies/${encodeURIComponent(companyId)}`,
						)}
					>
						返回客户资料
					</Link>
				</Button>
				{result.success ? (
					<CustomerCommunicationReport
						companyId={companyId}
						range={result.data}
					/>
				) : (
					<Alert variant="destructive">
						<AlertDescription>
							报表日期范围或时间粒度无效，请从客户数据分析页面重新打开。
						</AlertDescription>
					</Alert>
				)}
			</PageShellContent>
		</PageShell>
	);
}
