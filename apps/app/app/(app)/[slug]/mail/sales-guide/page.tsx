"use client";

import { Button } from "@crm/ui/components/button";
import { useParams } from "next/navigation";
import { MailSalesGuide } from "../mail-sales-guide";

export default function SalesGuidePage() {
	const { slug } = useParams<{ slug: string }>();
	return (
		<main className="min-w-0 min-h-0 flex-1 overflow-y-auto bg-muted/30 p-6">
			<div className="mx-auto max-w-4xl space-y-4 rounded-xl bg-card p-6">
				<div className="flex justify-end gap-2">
					<Button variant="outline" asChild>
						<a href={`/${slug}/mail/sales-guide/flows`}>销售流程管理</a>
					</Button>
					<Button variant="outline" asChild>
						<a href={`/${slug}/mail`}>返回邮件</a>
					</Button>
				</div>
				<MailSalesGuide
					management
					canReply={false}
					onReply={async () => false}
				/>
			</div>
		</main>
	);
}
