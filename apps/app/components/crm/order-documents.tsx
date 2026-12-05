"use client";

import { Button } from "@crm/ui/components/button";
import { Spinner } from "@crm/ui/components/spinner";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/lib/trpc/client";

export function OrderDocuments({
	orderId,
	companyId,
	publicPool,
	shipmentId,
}: {
	orderId: string;
	companyId: string;
	publicPool: boolean;
	shipmentId?: string;
}) {
	const trpc = useTRPC();
	const query = useQuery(
		trpc.deals.orderDocuments.queryOptions({ id: orderId, shipmentId }),
	);
	const rows = query.data ?? [];
	if (query.isPending)
		return (
			<div className="flex justify-center py-6">
				<Spinner />
			</div>
		);
	if (rows.length === 0)
		return (
			<p className="text-muted-foreground text-sm">
				暂无单据。用“生成单据”导出后会显示在这里。
			</p>
		);
	return (
		<div className="flex flex-col divide-y">
			{rows.map((row) => (
				<div
					key={row.id}
					className="flex flex-wrap items-center justify-between gap-2 py-2"
				>
					<div className="min-w-0">
						<p className="truncate font-medium text-sm">
							{row.document?.name ?? `${row.template} v${row.version}`}
						</p>
						<p className="text-muted-foreground text-xs">
							{row.number ? `${row.number} · ` : ""}
							{row.template} · v{row.version} · {row.format.toUpperCase()} ·{" "}
							{new Date(row.createdAt).toLocaleString("zh-CN")}
						</p>
					</div>
					{row.document ? (
						<Button asChild variant="outline" size="sm">
							<a
								href={`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}/${encodeURIComponent(row.document.id)}`}
								download
							>
								下载
							</a>
						</Button>
					) : (
						<span className="text-muted-foreground text-xs">文件不可用</span>
					)}
				</div>
			))}
		</div>
	);
}
