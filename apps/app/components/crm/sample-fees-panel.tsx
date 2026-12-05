"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type SampleFee = RouterOutputs["receipts"]["sampleFeeDetail"];

export function SampleFeesPanel({
	sampleId,
	companyId,
}: {
	sampleId: string;
	companyId: string;
}) {
	const trpc = useTRPC();
	const workspaceUrl = useWorkspaceUrl();
	const query = useQuery({
		...trpc.receipts.sampleFeeDetail.queryOptions({ sampleId }),
		retry: false,
	});
	const fee = query.data;
	return (
		<section className="grid gap-3 rounded-lg border bg-card p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h2 className="font-semibold text-base">样品费</h2>
				{fee?.canManageReceipts && fee.feeCurrency && (
					<Button asChild variant="outline" size="sm">
						<Link
							href={workspaceUrl(
								`/receipts/create?${new URLSearchParams({ sampleId, companyId })}`,
							)}
						>
							登记样品费到账
						</Link>
					</Button>
				)}
			</div>
			{query.isPending && (
				<p className="text-sm text-muted-foreground">正在读取样品费…</p>
			)}
			{query.isError && (
				<p role="alert" className="text-sm text-muted-foreground">
					{query.error.message}
				</p>
			)}
			{fee && <SampleFeesSummary key={fee.version} fee={fee} />}
		</section>
	);
}

function SampleFeesSummary({ fee }: { fee: SampleFee }) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const field = useId();
	const [editing, setEditing] = useState(false);
	const [amount, setAmount] = useState(fee.feeAmount ?? "");
	const [currency, setCurrency] = useState(
		fee.feeCurrency ?? fee.legacyCurrency ?? "USD",
	);
	const [eligible, setEligible] = useState(fee.feeCreditEligible);
	const save = useMutation(
		trpc.receipts.configureSampleFee.mutationOptions({
			onSuccess: () => {
				setEditing(false);
				void queryClient.invalidateQueries({
					queryKey: trpc.receipts.sampleFeeDetail.queryKey({
						sampleId: fee.sampleId,
					}),
				});
				void queryClient.invalidateQueries({
					queryKey: trpc.receipts.sampleCreditOptions.pathKey(),
				});
				toast.success("样品费已更新");
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const money = (value: string | null) =>
		fee.feeCurrency && value !== null ? `${fee.feeCurrency} ${value}` : "—";
	const amountValid = /^\d{1,12}(?:\.\d{1,2})?$/.test(amount.trim());
	const currencyValid = /^[A-Z]{3}$/.test(currency.trim().toUpperCase());
	const invalid = amount.trim()
		? !amountValid || !currencyValid || (eligible && Number(amount) <= 0)
		: eligible;
	return (
		<>
			<dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
				{[
					["应收", money(fee.feeAmount)],
					["实际到账", money(fee.received)],
					["待收", money(fee.outstanding)],
					["已抵扣", money(fee.applied)],
					["可抵余额", money(fee.available)],
				].map(([label, value]) => (
					<div key={label}>
						<dt className="text-muted-foreground">{label}</dt>
						<dd className="font-medium tabular-nums">{value}</dd>
					</div>
				))}
			</dl>
			{fee.legacyAmount !== null && (
				<p className="text-sm text-muted-foreground">
					历史登记费用 {fee.legacyCurrency} {fee.legacyAmount}
				</p>
			)}
			{fee.feeCreditEligible && <p className="text-sm">大货订单可申请抵扣</p>}
			{fee.canEdit && !editing && (
				<Button
					size="sm"
					variant="outline"
					className="w-fit"
					onClick={() => {
						setAmount(fee.feeAmount ?? "");
						setCurrency(fee.feeCurrency ?? fee.legacyCurrency ?? "USD");
						setEligible(fee.feeCreditEligible);
						setEditing(true);
					}}
				>
					设置样品费
				</Button>
			)}
			{fee.canEdit && editing && (
				<form
					className="grid gap-3"
					onSubmit={(event) => {
						event.preventDefault();
						if (invalid || save.isPending) return;
						const feeAmount = amount.trim() || null;
						save.mutate({
							sampleId: fee.sampleId,
							version: fee.version,
							feeAmount,
							feeCurrency: feeAmount ? currency.trim().toUpperCase() : null,
							feeCreditEligible: eligible,
						});
					}}
				>
					<div className="grid grid-cols-2 gap-3 text-sm">
						<label htmlFor={`${field}-amount`} className="grid gap-1">
							应收金额
							<Input
								id={`${field}-amount`}
								value={amount}
								onChange={(event) => setAmount(event.target.value)}
								inputMode="decimal"
							/>
						</label>
						<label htmlFor={`${field}-currency`} className="grid gap-1">
							币种
							<Input
								id={`${field}-currency`}
								value={currency}
								onChange={(event) => setCurrency(event.target.value)}
								maxLength={3}
							/>
						</label>
					</div>
					<label className="flex items-center gap-2 text-sm">
						<Checkbox
							checked={eligible}
							onCheckedChange={(checked) => setEligible(checked === true)}
						/>
						允许大货订单抵扣已收样品费
					</label>
					<div className="flex gap-2">
						<Button
							size="sm"
							type="submit"
							disabled={invalid || save.isPending}
						>
							保存
						</Button>
						<Button
							size="sm"
							variant="outline"
							type="button"
							disabled={save.isPending}
							onClick={() => setEditing(false)}
						>
							取消
						</Button>
					</div>
				</form>
			)}
		</>
	);
}
