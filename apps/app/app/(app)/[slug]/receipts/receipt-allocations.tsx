"use client";

import { Input } from "@crm/ui/components/input";
import { ListEmpty } from "@crm/ui/components/list-workspace";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { FinanceError, money } from "@/components/finance/finance-ui";
import { useTRPC } from "@/lib/trpc/client";

export type AllocationDraft = Record<
	string,
	{ orderAmount: string; receiptAmount: string; orderCurrency: string }
>;

export function allocationRows(
	draft: AllocationDraft,
	receiptCurrency: string,
) {
	return Object.entries(draft)
		.filter(([, row]) => row.orderAmount.trim())
		.map(([salesOrderId, row]) => ({
			salesOrderId,
			orderAmount: row.orderAmount.trim(),
			receiptAmount:
				row.orderCurrency === receiptCurrency
					? row.orderAmount.trim()
					: row.receiptAmount.trim(),
		}));
}

export function ReceiptAllocationTable({
	companyId,
	currency,
	draft,
	onChange,
	disabled,
}: {
	companyId: string;
	currency: string;
	draft: AllocationDraft;
	onChange: (next: AllocationDraft) => void;
	disabled?: boolean;
}) {
	const trpc = useTRPC();
	const options = useQuery(trpc.receipts.options.queryOptions({ companyId }));
	if (options.isError)
		return (
			<FinanceError message={options.error.message} retry={options.refetch} />
		);
	if (options.isPending) return <p role="status">正在读取待收订单</p>;
	if (!options.data.orders.length)
		return <ListEmpty title="该客户没有待收的现行订单" />;
	return (
		<SimpleTable
			variant="list"
			columns={[
				{ header: "订单号" },
				{ header: "订单日期" },
				{ header: "订单金额" },
				{ header: "已收" },
				{ header: "待收" },
				{ header: "本次核销（订单币种）" },
				{ header: `分摊实收（${currency}）` },
			]}
		>
			{options.data.orders.map((order) => {
				const row = draft[order.id] ?? {
					orderAmount: "",
					receiptAmount: "",
					orderCurrency: order.currency,
				};
				const same = order.currency === currency;
				const update = (patch: Partial<typeof row>) =>
					onChange({ ...draft, [order.id]: { ...row, ...patch } });
				return (
					<SimpleTableRow key={order.id}>
						<TableCell>{order.orderNumber}</TableCell>
						<TableCell>{order.orderDate ?? "—"}</TableCell>
						<TableCell>{money(order.totalAmount, order.currency)}</TableCell>
						<TableCell>{money(order.receivedAmount)}</TableCell>
						<TableCell>{money(order.outstandingAmount)}</TableCell>
						<TableCell>
							<Input
								aria-label={`${order.orderNumber} 本次核销金额`}
								inputMode="decimal"
								placeholder={order.outstandingAmount}
								value={row.orderAmount}
								disabled={disabled}
								onChange={(event) =>
									update({ orderAmount: event.currentTarget.value })
								}
							/>
						</TableCell>
						<TableCell>
							{same ? (
								<span className="text-muted-foreground">与核销金额相同</span>
							) : (
								<Input
									aria-label={`${order.orderNumber} 分摊的实收金额`}
									inputMode="decimal"
									value={row.receiptAmount}
									disabled={disabled}
									onChange={(event) =>
										update({ receiptAmount: event.currentTarget.value })
									}
								/>
							)}
						</TableCell>
					</SimpleTableRow>
				);
			})}
		</SimpleTable>
	);
}
