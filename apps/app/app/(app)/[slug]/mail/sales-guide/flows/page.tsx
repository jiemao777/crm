import { Button } from "@crm/ui/components/button";
import Link from "next/link";
import { SalesGuideFlows } from "./sales-guide-flows";

export default async function GuideFlowsPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const { slug } = await params;
	return (
		<main className="min-h-0 min-w-0 flex-1 overflow-auto bg-card">
			<header className="flex flex-wrap items-center justify-between gap-3 border-b p-4">
				<div>
					<h1 className="text-lg font-semibold">谈单指南 · 销售流程管理</h1>
					<p className="mt-1 text-xs text-muted-foreground">
						管理流程、阶段和环节，供邮件谈单指南与资料关联使用
					</p>
				</div>
				<Button variant="outline" asChild>
					<Link href={`/${slug}/mail/sales-guide`}>返回资料列表</Link>
				</Button>
			</header>
			<SalesGuideFlows className="min-h-[calc(100vh-160px)]" />
		</main>
	);
}
