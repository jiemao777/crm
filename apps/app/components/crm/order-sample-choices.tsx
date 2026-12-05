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

type CreditEntry = { sampleId: string; amount: string };
export type OrderSampleChoices = {
	sampleRevisionIds: string[];
	sampleCreditRequests: CreditEntry[];
};

type SavedChoices = NonNullable<RouterOutputs["deals"]["orderSampleChoices"]>;

export function OrderSampleChoicesFields({
	companyId,
	currency,
	value,
	onChange,
	saved,
}: {
	companyId: string;
	currency: string;
	value: OrderSampleChoices;
	onChange: (value: OrderSampleChoices) => void;
	saved?: SavedChoices;
}) {
	const trpc = useTRPC();
	const prefix = useId();
	const confirmed = useQuery({
		...trpc.samples.confirmed.queryOptions({ companyId }),
		retry: false,
	});
	const available = useQuery({
		...trpc.receipts.sampleCreditOptions.queryOptions({ companyId, currency }),
		retry: false,
	});
	const samples = [...(confirmed.data ?? [])];
	for (const row of saved?.revisions ?? []) {
		if (!samples.some((candidate) => candidate.id === row.id))
			samples.push({ ...row, confirmedAt: null });
	}
	const credits = [...(available.data?.rows ?? [])];
	for (const row of saved?.credits ?? []) {
		if (
			row.status === "PENDING" &&
			!credits.some((candidate) => candidate.sampleId === row.sampleId)
		)
			credits.push({
				sampleId: row.sampleId,
				label: row.label,
				available: "0",
			});
	}
	const setCredit = (sampleId: string, amount: string | null) => {
		const remaining = value.sampleCreditRequests.filter(
			(row) => row.sampleId !== sampleId,
		);
		onChange({
			...value,
			sampleCreditRequests:
				amount === null ? remaining : [...remaining, { sampleId, amount }],
		});
	};
	return (
		<div className="grid gap-4">
			<fieldset className="grid gap-2">
				<legend className="mb-2 font-medium text-sm">关联已确认样品</legend>
				<ChoiceStatus
					pending={confirmed.isPending}
					failed={confirmed.isError}
					empty={!samples.length}
					emptyText="该客户暂无已确认样品。"
				/>
				{samples.map((sample) => (
					<label key={sample.id} className="flex items-center gap-2 text-sm">
						<Checkbox
							checked={value.sampleRevisionIds.includes(sample.id)}
							onCheckedChange={(checked) => {
								const ids = value.sampleRevisionIds.filter(
									(id) => id !== sample.id,
								);
								onChange({
									...value,
									sampleRevisionIds:
										checked === true ? [...ids, sample.id] : ids,
								});
							}}
						/>
						{sample.product} · 第 {sample.version} 轮
					</label>
				))}
			</fieldset>
			<fieldset className="grid gap-2">
				<legend className="mb-2 font-medium text-sm">申请样品费抵扣</legend>
				<ChoiceStatus
					pending={available.isPending}
					failed={available.isError}
					empty={!credits.length}
					emptyText={`该客户暂无 ${currency} 可抵扣样品费。`}
				/>
				{credits.map((sample, index) => {
					const selected = value.sampleCreditRequests.find(
						(row) => row.sampleId === sample.sampleId,
					);
					const inputId = `${prefix}-${index}`;
					return (
						<div key={sample.sampleId} className="grid gap-2 text-sm">
							<label className="flex items-center gap-2">
								<Checkbox
									checked={Boolean(selected)}
									onCheckedChange={(checked) =>
										setCredit(sample.sampleId, checked === true ? "" : null)
									}
								/>
								<span>
									{sample.label} · 可抵 {currency} {sample.available}
								</span>
							</label>
							{selected && (
								<div className="flex items-center gap-2">
									<label htmlFor={inputId}>拟抵金额</label>
									<Input
										id={inputId}
										inputMode="decimal"
										className="max-w-40"
										value={selected.amount}
										onChange={(event) =>
											setCredit(sample.sampleId, event.target.value)
										}
									/>
								</div>
							)}
						</div>
					);
				})}
			</fieldset>
		</div>
	);
}

function ChoiceStatus({
	pending,
	failed,
	empty,
	emptyText,
}: {
	pending: boolean;
	failed: boolean;
	empty: boolean;
	emptyText: string;
}) {
	const message = pending
		? "正在读取…"
		: failed
			? "读取失败，请刷新后重试。"
			: empty
				? emptyText
				: "";
	return message ? (
		<p className="text-muted-foreground text-sm">{message}</p>
	) : null;
}

const creditStatus: Record<string, string> = {
	PENDING: "待财务核销",
	APPLIED: "已抵扣",
	REJECTED: "申请已驳回",
	CANCELLED: "申请已取消",
	REVERSED: "抵扣已撤销",
};

export function OrderSamplesPanel({
	orderId,
	companyId,
	currency,
	editable,
}: {
	orderId: string;
	companyId: string;
	currency: string;
	editable: boolean;
}) {
	const trpc = useTRPC();
	const workspaceUrl = useWorkspaceUrl();
	const query = useQuery({
		...trpc.deals.orderSampleChoices.queryOptions({ id: orderId }),
		retry: false,
	});
	if (query.isPending)
		return <ChoiceStatus pending failed={false} empty={false} emptyText="" />;
	if (query.isError)
		return <ChoiceStatus pending={false} failed empty={false} emptyText="" />;
	if (!query.data) return null;
	const saved = query.data;
	return (
		<div className="grid gap-3">
			{saved.revisions.length > 0 && (
				<ul className="grid gap-1 text-sm">
					{saved.revisions.map((sample) => (
						<li key={sample.id}>
							<Link
								className="text-primary hover:underline"
								href={workspaceUrl(
									`/samples/${encodeURIComponent(sample.sampleId)}?revision=${encodeURIComponent(sample.id)}`,
								)}
							>
								{sample.product} · 第 {sample.version} 轮
							</Link>
						</li>
					))}
				</ul>
			)}
			{saved.credits.length > 0 && (
				<ul className="grid gap-1 text-sm">
					{saved.credits.map((credit) => (
						<li key={credit.id}>
							{credit.label} · {credit.currency} {credit.amount} ·{" "}
							{creditStatus[credit.status] ?? credit.status}
							{credit.reason ? ` · ${credit.reason}` : ""}
						</li>
					))}
				</ul>
			)}
			{!saved.revisions.length && !saved.credits.length && (
				<p className="text-muted-foreground text-sm">
					暂无关联样品或抵扣申请。
				</p>
			)}
			{editable && (
				<OrderSamplesEditor
					key={saved.updatedAt}
					{...{ orderId, companyId, currency, saved }}
				/>
			)}
		</div>
	);
}

function OrderSamplesEditor({
	orderId,
	companyId,
	currency,
	saved,
}: {
	orderId: string;
	companyId: string;
	currency: string;
	saved: SavedChoices;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [draft, setDraft] = useState<OrderSampleChoices | null>(null);
	const save = useMutation(
		trpc.deals.setOrderSampleChoices.mutationOptions({
			onSuccess: () => {
				setDraft(null);
				void queryClient.invalidateQueries({
					queryKey: trpc.deals.orderSampleChoices.queryKey({ id: orderId }),
				});
				void queryClient.invalidateQueries({
					queryKey: trpc.deals.order.queryKey({ id: orderId }),
				});
				toast.success("样品和抵扣申请已保存");
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const initial = {
		sampleRevisionIds: saved.revisions.map(({ id }) => id),
		sampleCreditRequests: saved.credits
			.filter(({ status }) => status === "PENDING")
			.map(({ sampleId, amount }) => ({ sampleId, amount })),
	};
	if (!draft)
		return (
			<Button
				className="w-fit"
				size="sm"
				variant="outline"
				onClick={() => setDraft(initial)}
			>
				编辑样品与抵扣申请
			</Button>
		);
	const samplesChanged =
		JSON.stringify(draft.sampleRevisionIds) !==
		JSON.stringify(initial.sampleRevisionIds);
	const creditsChanged =
		JSON.stringify(draft.sampleCreditRequests) !==
		JSON.stringify(initial.sampleCreditRequests);
	return (
		<div className="grid gap-3">
			<OrderSampleChoicesFields
				{...{ companyId, currency, saved }}
				value={draft}
				onChange={setDraft}
			/>
			<div className="flex flex-wrap gap-2">
				<Button
					size="sm"
					disabled={save.isPending || (!samplesChanged && !creditsChanged)}
					onClick={() =>
						save.mutate({
							id: orderId,
							expectedUpdatedAt: saved.updatedAt,
							sampleRevisionIds: samplesChanged
								? draft.sampleRevisionIds
								: undefined,
							sampleCreditRequests: creditsChanged
								? draft.sampleCreditRequests
								: undefined,
						})
					}
				>
					保存
				</Button>
				<Button
					size="sm"
					variant="outline"
					disabled={save.isPending}
					onClick={() => setDraft(null)}
				>
					取消
				</Button>
			</div>
		</div>
	);
}
