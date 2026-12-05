"use client";

import { Button } from "@crm/ui/components/button";
import { ReadOnlyValue, RecordField } from "@crm/ui/components/editable-value";
import { FormField, FormFieldLabel } from "@crm/ui/components/form-layout";
import { Input } from "@crm/ui/components/input";
import {
	LineItemCell,
	LineItemsTable,
} from "@crm/ui/components/line-items-table";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { StatusBadge } from "@crm/ui/components/status-badge";
import { TableRow } from "@crm/ui/components/table";
import { formatMoney } from "@crm/ui/lib/format";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { LocalizedDatePicker } from "@/components/localized-date-picker";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import {
	InlineDateField,
	InlineField,
	InlineSelectField,
} from "./inline-field";
import { formatCny, formatExchangeRate } from "./order-money";
import { OrderName } from "./order-name";

export type OrderRecord = RouterOutputs["deals"]["orders"][number];
export type PaymentRecord = OrderRecord["payments"][number];

const PAYMENT_KINDS = [
	{ value: "DEPOSIT", key: "order.kind.deposit" },
	{ value: "BALANCE", key: "order.kind.balance" },
	{ value: "INSTALLMENT", key: "order.kind.installment" },
] as const satisfies readonly { value: string; key: TranslationKey }[];

export function formatOrderDate(value: string | null) {
	return value
		? new Date(value).toLocaleDateString("zh-CN", { timeZone: "UTC" })
		: null;
}

function formatPaymentDate(value: string | null) {
	return value ? new Date(value).toLocaleDateString("zh-CN") : null;
}

function isOverdue(payment: PaymentRecord): boolean {
	if (payment.receivedAt !== null || payment.expectedAt === null) return false;
	return new Date(payment.expectedAt).getTime() < Date.now();
}

function kindLabel(
	kind: PaymentRecord["kind"],
	t: (key: TranslationKey) => string,
): string {
	const found = PAYMENT_KINDS.find((entry) => entry.value === kind);
	return found ? t(found.key) : kind;
}

export function OrderFacts({
	order,
	ownerName,
	dealName,
	editable = false,
	assignable = editable,
	owners = [],
	onSave,
	saving = () => false,
}: {
	order: OrderRecord;
	ownerName?: string | null;
	dealName?: string | null;
	editable?: boolean;
	assignable?: boolean;
	owners?: { value: string; label: string }[];
	onSave?: (data: Record<string, unknown>) => void;
	saving?: (field: string) => boolean;
}) {
	const { t } = useLanguage();
	const save = onSave ?? (() => undefined);
	const text_ = (field: string) => (next: string) =>
		save({ [field]: next.trim() === "" ? null : next.trim() });
	const date = (field: string) => (next: string) =>
		save({ [field]: next || null });

	const fields = [
		{
			key: "orderName",
			label: t("order.name"),
			value: order.orderName,
			onSave: text_("orderName"),
			placeholder: dealName ?? "",
			render: () => (
				<OrderName orderName={order.orderName} dealName={dealName} />
			),
		},
		{
			key: "orderDate",
			label: "订单日期",
			value: order.orderDate,
			render: formatOrderDate,
			onSave: date("orderDate"),
			date: true,
		},
		{
			key: "currency",
			label: t("deal.currency"),
			value: order.currency,
			readOnly: true,
		},
		{
			key: "exchangeRate",
			label: "汇率（兑CNY）",
			value: order.exchangeRate === null ? null : String(order.exchangeRate),
			placeholder: `每 100${order.currency} 折合多少 CNY`,
			render: () => formatExchangeRate(order.currency, order.exchangeRate),
			onSave: (next: string) => {
				const trimmed = next.trim();
				if (trimmed === "") return save({ exchangeRate: null });
				const rate = Number(trimmed);
				if (Number.isFinite(rate) && rate > 0) save({ exchangeRate: rate });
			},
		},
		{
			key: "amountCny",
			label: "订单金额(主币种)",
			value: order.cny ? formatCny(order.cny.totalCents) : null,
			readOnly: true,
		},
		{
			key: "incoterm",
			label: t("deal.incoterm"),
			value: order.incoterm,
			onSave: text_("incoterm"),
		},
		{
			key: "performanceOwnerId",
			label: "业绩归属人",
			value: order.performanceOwner?.name ?? null,
			rawValue: order.performanceOwner?.id ?? "",
			onSave: (next: string) => save({ performanceOwnerId: next }),
			select: owners,
		},
		{
			key: "merchandiserId",
			label: "跟单员",
			value: order.merchandiser?.name ?? null,
			rawValue: order.merchandiser?.id ?? "",
			onSave: (next: string) => save({ merchandiserId: next || null }),
			select: owners,
			assignment: true,
		},
		{
			key: "owner",
			label: t("order.owner"),
			value: ownerName ?? null,
			readOnly: true,
		},
		{
			key: "paymentTerms",
			label: t("deal.paymentTerms"),
			value: order.paymentTerms,
			onSave: text_("paymentTerms"),
		},
		{
			key: "paymentPlan",
			label: "付款计划",
			value: order.paymentPlan
				? `${order.paymentPlan.name}（v${order.paymentPlan.templateVersion}）`
				: null,
			readOnly: true,
		},
		{
			key: "paymentMethodNote",
			label: "收汇方式说明",
			value: order.paymentMethodNote,
			onSave: text_("paymentMethodNote"),
		},
		{
			key: "priceTermsNote",
			label: "价格条款说明",
			value: order.priceTermsNote,
			onSave: text_("priceTermsNote"),
		},
	];

	return (
		<>
			<div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
				{fields.map((field) => {
					const allowed = field.assignment ? assignable : editable;
					if (!allowed || field.readOnly || !field.onSave)
						return (
							<RecordField key={field.key} label={field.label}>
								<ReadOnlyValue>
									{field.render ? field.render(field.value) : field.value}
								</ReadOnlyValue>
							</RecordField>
						);
					if (field.date)
						return (
							<InlineDateField
								key={field.key}
								label={field.label}
								value={field.value}
								onSave={field.onSave as (next: string) => void}
								saving={saving(field.key)}
							/>
						);
					if (field.select)
						return (
							<InlineSelectField
								key={field.key}
								label={field.label}
								value={(field.rawValue as string) ?? ""}
								displayValue={field.value}
								options={field.select}
								onSave={field.onSave as (next: string) => void}
							/>
						);
					return (
						<InlineField
							key={field.key}
							label={field.label}
							value={field.value}
							placeholder={field.placeholder}
							onSave={field.onSave as (next: string) => void}
							saving={saving(field.key)}
						/>
					);
				})}
			</div>
			{editable && onSave ? (
				<InlineField
					label="客户地址"
					value={order.customerAddress}
					onSave={text_("customerAddress")}
					saving={saving("customerAddress")}
				/>
			) : (
				<RecordField label="客户地址">
					<ReadOnlyValue className="whitespace-pre-wrap">
						{order.customerAddress}
					</ReadOnlyValue>
				</RecordField>
			)}
		</>
	);
}

export function OrderItems({ order }: { order: OrderRecord }) {
	const amount = (value: number) =>
		formatMoney(Math.round(value * 100), order.currency);
	if (order.items.length === 0)
		return <p className="text-muted-foreground text-sm">暂无订单条目。</p>;
	return (
		<LineItemsTable
			columns={[
				{ key: "description", label: "说明" },
				{ key: "quantity", label: "数量", numeric: true },
				{ key: "price", label: "单价", numeric: true },
				{ key: "subtotal", label: "小计", numeric: true },
			]}
			total={<>合计 {formatMoney(order.totalCents, order.currency)}</>}
		>
			{order.items.map((item) => (
				<TableRow key={item.id}>
					<LineItemCell>{item.description}</LineItemCell>
					<LineItemCell numeric>{item.quantity}</LineItemCell>
					<LineItemCell numeric>{amount(item.unitPrice)}</LineItemCell>
					<LineItemCell numeric>{amount(item.totalPrice)}</LineItemCell>
				</TableRow>
			))}
		</LineItemsTable>
	);
}

export function OrderPayments({
	order,
	readOnly,
	onChanged,
}: {
	order: OrderRecord;
	readOnly: boolean;
	onChanged: () => void;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const [kind, setKind] = useState<string>("DEPOSIT");
	const [amount, setAmount] = useState("");
	const [expectedAt, setExpectedAt] = useState<string | null>(null);
	const [reference, setReference] = useState("");

	const create = useMutation(
		trpc.deals.createPayment.mutationOptions({
			onSuccess: () => {
				toast.success(t("order.paymentCreated"));
				setAmount("");
				setExpectedAt(null);
				setReference("");
				onChanged();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const update = useMutation(
		trpc.deals.updatePayment.mutationOptions({
			onSuccess: () => {
				toast.success(t("order.paymentUpdated"));
				onChanged();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const remove = useMutation(
		trpc.deals.deletePayment.mutationOptions({
			onSuccess: () => {
				toast.success(t("order.paymentRemoved"));
				onChanged();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	return (
		<div className="flex flex-col gap-3">
			{order.payments.length === 0 ? (
				<p className="text-muted-foreground text-sm">{t("order.noPayments")}</p>
			) : (
				<LineItemsTable
					columns={[
						{ key: "kind", label: "付款类型" },
						{ key: "amount", label: "金额", numeric: true },
						{ key: "expected", label: "预计收款" },
						{ key: "received", label: "实际收款" },
						{ key: "reference", label: "备注 / 编号" },
						...(readOnly ? [] : [{ key: "actions", label: "操作" }]),
					]}
				>
					{order.payments.map((payment) => {
						const overdue = isOverdue(payment);
						return (
							<TableRow key={payment.id}>
								<LineItemCell>
									{payment.receiptSource === "SAMPLE_FEE"
										? "样品费转入"
										: kindLabel(payment.kind, t)}
								</LineItemCell>
								<LineItemCell numeric>
									{formatMoney(payment.amountCents, order.currency)}
								</LineItemCell>
								<LineItemCell>
									{formatPaymentDate(payment.expectedAt) ?? "—"}
									{overdue ? (
										<StatusBadge tone="error">已逾期</StatusBadge>
									) : null}
								</LineItemCell>
								<LineItemCell>
									{formatPaymentDate(payment.receivedAt) ?? "—"}
								</LineItemCell>
								<LineItemCell>{payment.reference || "—"}</LineItemCell>
								{readOnly ? null : (
									<LineItemCell>
										{payment.receiptSource ? null : (
											<span className="ml-auto flex items-center gap-1">
												{payment.receivedAt === null ? (
													<Button
														type="button"
														size="sm"
														variant="outline"
														disabled={update.isPending}
														onClick={() =>
															update.mutate({
																id: payment.id,
																data: { receivedAt: new Date().toISOString() },
															})
														}
													>
														{t("order.markReceived")}
													</Button>
												) : null}
												<Button
													type="button"
													size="sm"
													variant="ghost"
													disabled={remove.isPending}
													onClick={() => remove.mutate({ id: payment.id })}
												>
													{t("sample.remove")}
												</Button>
											</span>
										)}
									</LineItemCell>
								)}
							</TableRow>
						);
					})}
				</LineItemsTable>
			)}

			{readOnly ? null : (
				<div className="flex flex-wrap items-end gap-2">
					<FormField className="w-32">
						<FormFieldLabel>{t("order.paymentKind")}</FormFieldLabel>
						<Select value={kind} onValueChange={setKind}>
							<SelectTrigger>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{PAYMENT_KINDS.map((entry) => (
									<SelectItem key={entry.value} value={entry.value}>
										{t(entry.key)}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormField>
					<FormField className="w-32">
						<FormFieldLabel required htmlFor="payment-amount">
							{t("order.amount")}
						</FormFieldLabel>
						<Input
							id="payment-amount"
							type="number"
							value={amount}
							onChange={(event) => setAmount(event.target.value)}
							placeholder="0.00"
						/>
					</FormField>
					<FormField className="w-40">
						<FormFieldLabel>{t("order.expectedAt")}</FormFieldLabel>
						<LocalizedDatePicker value={expectedAt} onChange={setExpectedAt} />
					</FormField>
					<FormField className="w-40">
						<FormFieldLabel>{t("order.reference")}</FormFieldLabel>
						<Input
							value={reference}
							onChange={(event) => setReference(event.target.value)}
						/>
					</FormField>
					<Button
						type="button"
						size="sm"
						disabled={create.isPending}
						onClick={() => {
							const amountCents = Math.round(Number(amount) * 100);
							if (!Number.isFinite(amountCents) || amountCents <= 0) {
								toast.error(t("order.amountRequired"));
								return;
							}
							create.mutate({
								orderId: order.id,
								kind: kind as "DEPOSIT" | "BALANCE" | "INSTALLMENT",
								amountCents,
								expectedAt,
								reference: reference || null,
							});
						}}
					>
						{create.isPending ? <Spinner data-icon="inline-start" /> : null}
						{t("order.addPayment")}
					</Button>
				</div>
			)}
		</div>
	);
}
