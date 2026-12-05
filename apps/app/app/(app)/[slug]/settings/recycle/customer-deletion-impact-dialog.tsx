"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/lib/trpc/client";

const labels = {
	contacts: "联系人",
	deals: "商机",
	quotations: "报价单",
	samples: "样品",
	orders: "销售订单",
	orderItems: "订单明细",
	payments: "付款记录",
	shipments: "出运单",
	receipts: "收款单",
	shipmentOrders: "出运订单关联",
	shipmentItems: "出运明细",
	purchaseItems: "关联采购明细",
	paymentRequestOrders: "请款订单关联",
	receiptAllocations: "收款核销明细",
	tradeAttachments: "历史合同附件",
	mailThreads: "邮件会话",
	mailMessages: "邮件",
	calendarEvents: "同步日历",
	activities: "跟进记录",
	agentTasks: "AI 任务",
	schedules: "客户日程",
	documents: "文档",
};

export function CustomerDeletionImpactDialog({
	companyId,
	name,
	version,
	onClose,
	onCloseAutoFocus,
}: {
	companyId: string;
	name: string;
	version: number;
	onClose: () => void;
	onCloseAutoFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const query = useQuery({
		...trpc.customerRecycle.deletionImpact.queryOptions({ companyId }),
		refetchOnMount: "always",
		staleTime: 0,
	});
	const data = !query.isFetching && !query.isError ? query.data : undefined;
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent scrollable onCloseAutoFocus={onCloseAutoFocus}>
				<DialogHeader>
					<DialogTitle>客户关联情况</DialogTitle>
					<DialogDescription>{name} 的关联记录与文档状态。</DialogDescription>
				</DialogHeader>
				{query.isFetching ? (
					<p role="status">正在检查关联记录和文件…</p>
				) : query.isError ? (
					<p role="alert">{query.error.message}</p>
				) : (
					data && (
						<>
							{data.expectedVersion !== version && (
								<p role="status">客户回收状态已变化，请关闭窗口并刷新列表。</p>
							)}
							<Table>
								<TableHeader>
									<TableRow>
										<TableHead>关联记录</TableHead>
										<TableHead>数量</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{Object.entries(labels).map(([key, label]) => (
										<TableRow key={key}>
											<TableCell>{label}</TableCell>
											<TableCell>
												{data.linkedInventory.counts[key] ?? "0"}
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
							<p>
								文档记录大小：
								{data.linkedInventory.counts.storedDocumentBytes ?? "0"} 字节。
							</p>
							{data.linkedInventory.counts.documentsOwnedElsewhere !== "0" && (
								<p role="status">
									其中 {data.linkedInventory.counts.documentsOwnedElsewhere}{" "}
									份文档不归属于此客户，需要单独核对。
								</p>
							)}
							{data.linkedInventory.storage.available ? (
								<>
									<p>
										已检查 {data.linkedInventory.storage.inspected}{" "}
										份文档：文件存在 {data.linkedInventory.storage.present}
										，缺失 {data.linkedInventory.storage.missing}，异常{" "}
										{data.linkedInventory.storage.invalid}，无法读取{" "}
										{data.linkedInventory.storage.unreadable}。
									</p>
									{data.linkedInventory.storage.hasMore && (
										<p role="status">文档较多，当前仅展示部分文件检查结果。</p>
									)}
								</>
							) : (
								<p role="status">尚未配置文档存储，文件状态暂时无法检查。</p>
							)}
						</>
					)
				)}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={query.isFetching}
						onClick={() => void query.refetch()}
					>
						重新检查
					</Button>
					<DialogClose asChild>
						<Button variant="outline">关闭</Button>
					</DialogClose>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
