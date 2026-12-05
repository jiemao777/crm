"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { OrderSampleChoicesFields } from "../crm/order-sample-choices";

type Quote = RouterOutputs["quotations"]["detail"];
const emptyChoices = {
	sampleRevisionIds: [] as string[],
	sampleCreditRequests: [] as { sampleId: string; amount: string }[],
};

export function QuotationConversion({
	quote,
	dirty,
	disabled,
}: {
	quote: Quote;
	dirty: boolean;
	disabled: boolean;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const router = useRouter();
	const workspaceUrl = useWorkspaceUrl();
	const [open, setOpen] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
	const [choices, setChoices] = useState(emptyChoices);
	const conversion = quote.conversion;
	const convert = useMutation(
		trpc.quotations.convertToOrder.mutationOptions({
			onSuccess: async ({ order }) => {
				await Promise.all([
					cache.invalidateQueries({ queryKey: trpc.quotations.pathKey() }),
					cache.invalidateQueries({ queryKey: trpc.deals.pathKey() }),
				]);
				setOpen(false);
				if (order)
					router.push(workspaceUrl(`/orders/${encodeURIComponent(order.id)}`));
			},
		}),
	);
	if (!conversion) return null;
	if (conversion.order) {
		const order = conversion.order;
		return (
			<div className="flex flex-wrap items-center gap-2 text-sm">
				<span>
					{order.status === "CANCELLED"
						? "此版本的订单已取消，可另存新版本后重新转单。"
						: order.version === quote.version
							? "此版本已转销售订单。"
							: "同组报价已有销售订单。"}
				</span>
				<Button asChild variant="outline">
					<Link href={workspaceUrl(`/orders/${encodeURIComponent(order.id)}`)}>
						打开订单 {order.orderNumber}
					</Link>
				</Button>
			</div>
		);
	}
	if (conversion.hasOrder)
		return <p className="text-sm text-muted-foreground">此报价已有订单。</p>;
	if (conversion.needsRevision && quote.canRevise)
		return (
			<p className="text-sm text-muted-foreground">
				复核后保存新版本，即可从新版转单。
			</p>
		);
	if (!conversion.canConvert) return null;
	const terms = [
		["贸易条款", quote.incoterm],
		["起运港", quote.originPort],
		["目的港", quote.destinationPort],
		["付款条款", conversion.paymentTerms],
		["交货条款", conversion.deliveryTerms],
		["包装要求", conversion.packingRequirements],
	].filter(([, value]) => Boolean(value));
	const changeOpen = (next: boolean) => {
		if (convert.isPending) return;
		if (next) {
			setConfirmed(false);
			setChoices(emptyChoices);
			convert.reset();
		}
		setOpen(next);
	};
	return (
		<div className="flex flex-wrap items-center gap-2">
			<Dialog open={open} onOpenChange={changeOpen}>
				<DialogTrigger asChild>
					<Button disabled={dirty || disabled}>转销售订单</Button>
				</DialogTrigger>
				<DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
					<DialogHeader>
						<DialogTitle>转销售订单</DialogTitle>
						<DialogDescription>
							{quote.company.name} · {quote.quoteNumber} · 第 {quote.version} 版
						</DialogDescription>
					</DialogHeader>
					{(conversion.isOlderVersion ||
						conversion.expired ||
						conversion.appreciation) && (
						<ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
							{conversion.isOlderVersion && <li>已选择较早的报价版本。</li>}
							{conversion.expired && (
								<li>该报价已过期，请确认客户接受本版价格。</li>
							)}
							{conversion.appreciation && (
								<li>
									每 100 单位报价外币折人民币的汇率比报价时低{" "}
									{conversion.appreciation}%。
								</li>
							)}
						</ul>
					)}
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>货号 / 品名</TableHead>
								<TableHead>规格</TableHead>
								<TableHead>数量</TableHead>
								<TableHead>单价（{quote.currency}）</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{quote.items.map((item) => (
								<TableRow key={item.id}>
									<TableCell>
										{item.sku ? `${item.sku} · ` : ""}
										{item.productName}
									</TableCell>
									<TableCell>{item.specification ?? "—"}</TableCell>
									<TableCell>
										{item.quantity} {item.unit}
									</TableCell>
									<TableCell>{item.unitPrice}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
					<p className="text-right font-semibold">
						订单总额 {quote.currency} {conversion.total}
					</p>
					{terms.length > 0 && (
						<dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
							{terms.map(([key, value]) => (
								<div className="contents" key={key}>
									<dt className="text-muted-foreground">{key}</dt>
									<dd className="break-words">{value}</dd>
								</div>
							))}
						</dl>
					)}
					{open && (
						<OrderSampleChoicesFields
							companyId={quote.companyId}
							currency={quote.currency}
							value={choices}
							onChange={setChoices}
						/>
					)}
					<label className="flex items-start gap-2 text-sm">
						<input
							type="checkbox"
							className="mt-1"
							checked={confirmed}
							onChange={(event) => setConfirmed(event.target.checked)}
						/>
						确认客户接受此报价版本
					</label>
					{convert.error && <p role="alert">{convert.error.message}</p>}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={convert.isPending}
							onClick={() => changeOpen(false)}
						>
							返回
						</Button>
						<Button
							disabled={!confirmed || dirty || disabled || convert.isPending}
							onClick={() =>
								convert.mutate({
									id: quote.id,
									expectedRowVersion: quote.rowVersion,
									confirmedCustomerAcceptance: true,
									...choices,
								})
							}
						>
							{convert.isPending ? "正在创建…" : "创建订单草稿"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			{dirty && (
				<span className="text-sm text-muted-foreground">
					请先保存修改后的报价版本。
				</span>
			)}
		</div>
	);
}
