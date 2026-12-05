"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";

type Order = RouterOutputs["deals"]["orders"][number];
type FeeOption = RouterOutputs["orderFeeItems"]["options"][number];
type SavedFee = Order["fees"][number];
export type FeeDraft = { key: string; amount: string } & (
	| { saved: SavedFee; option?: never }
	| { saved?: never; option: FeeOption | null }
);

const nonnegativeAmount = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/;

function validAmount(row: FeeDraft) {
	return (
		row.saved?.amount === row.amount ||
		nonnegativeAmount.test(row.amount.trim())
	);
}

function newFeeInput(row: FeeDraft) {
	return row.option && validAmount(row)
		? {
				feeItemId: row.option.id,
				expectedFeeItemVersion: row.option.version,
				amount: row.amount.trim(),
			}
		: null;
}

export function newOrderFeeInputs(rows: FeeDraft[]) {
	const inputs = rows.map(newFeeInput);
	return inputs.every((input) => input !== null) ? inputs : null;
}

function orderFeeInputs(rows: FeeDraft[]) {
	const inputs = rows.map((row) => {
		if (!row.saved) return newFeeInput(row);
		if (!validAmount(row)) return null;
		return row.amount === row.saved.amount
			? { id: row.saved.id }
			: { id: row.saved.id, amount: row.amount.trim() };
	});
	return inputs.every((input) => input !== null) ? inputs : null;
}

function feeTotal(rows: FeeDraft[]) {
	if (!rows.every(validAmount)) return "—";
	const sum = rows.reduce((total, row) => {
		const [units, fraction = ""] = row.amount.trim().split(".");
		return total + BigInt(units + fraction.padEnd(2, "0"));
	}, BigInt(0));
	const negative = sum < BigInt(0);
	const digits = (negative ? -sum : sum).toString().padStart(3, "0");
	return `${negative ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function OrderFeeFields({
	rows,
	onChange,
	currency,
	disabled,
}: {
	rows: FeeDraft[];
	onChange: (rows: FeeDraft[]) => void;
	currency: string;
	disabled: boolean;
}) {
	const uid = useId();
	const { t } = useLanguage();
	const trpc = useTRPC();
	const options = useQuery(trpc.orderFeeItems.options.queryOptions());
	const items = options.data ?? [];
	const change = (index: number, row: FeeDraft) =>
		onChange(rows.map((item, i) => (i === index ? row : item)));
	return (
		<div className="grid min-w-0 gap-3">
			{rows.map((row, index) => {
				const number = index + 1;
				const option = row.option;
				const selected =
					option &&
					items.find(
						(item) => item.id === option.id && item.version === option.version,
					);
				const stale = option && options.isSuccess && !selected;
				const invalid = row.amount !== "" && !validAmount(row);
				const amountId = `${uid}-amount-${row.key}`;
				return (
					<div
						key={row.key}
						className="grid min-w-0 grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
					>
						<Field>
							<FieldLabel
								htmlFor={row.saved ? undefined : `${uid}-item-${row.key}`}
							>
								{t("orderFee.labelRow", { row: number })}
							</FieldLabel>
							{row.saved ? (
								<p className="wrap-anywhere text-sm">
									{row.saved.legacy ? t("orderFee.legacy") : row.saved.name}
								</p>
							) : (
								<Select
									value={selected?.id ?? ""}
									onValueChange={(id) =>
										change(index, {
											...row,
											option: items.find((item) => item.id === id) ?? null,
										})
									}
									disabled={disabled || options.isPending || options.isError}
								>
									<SelectTrigger
										id={`${uid}-item-${row.key}`}
										className="w-full"
									>
										<SelectValue placeholder={t("orderFee.select")} />
									</SelectTrigger>
									<SelectContent>
										{items.length === 0 && (
											<SelectItem disabled value="empty">
												{t("orderFee.noneAvailable")}
											</SelectItem>
										)}
										{items.map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{item.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							)}
							{stale && (
								<p role="status" className="text-sm text-destructive">
									{t("orderFee.staleItem")}
								</p>
							)}
						</Field>
						<Field>
							<FieldLabel htmlFor={amountId}>
								{t("orderFee.amountRow", { row: number })}
							</FieldLabel>
							<Input
								id={amountId}
								disabled={disabled}
								inputMode="decimal"
								maxLength={16}
								value={row.amount}
								aria-invalid={invalid}
								aria-describedby={invalid ? `${amountId}-error` : undefined}
								onChange={(event) =>
									change(index, { ...row, amount: event.target.value })
								}
							/>
							{invalid && (
								<p
									id={`${amountId}-error`}
									className="text-sm text-destructive"
								>
									{t("orderFee.invalidAmount")}
								</p>
							)}
						</Field>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							className="justify-self-start sm:mt-6"
							disabled={disabled}
							onClick={() =>
								onChange(rows.filter((item) => item.key !== row.key))
							}
						>
							{t("orderFee.removeRow", { row: number })}
						</Button>
					</div>
				);
			})}
			{options.isError && (
				<div className="flex flex-wrap items-center gap-2 text-sm">
					<p role="alert">{t("orderFee.loadOptionsError")}</p>
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={() => void options.refetch()}
					>
						{t("common.retry")}
					</Button>
				</div>
			)}
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={disabled || rows.length >= 1000 || !items.length}
					onClick={() =>
						onChange([
							...rows,
							{ key: crypto.randomUUID(), amount: "", option: null },
						])
					}
				>
					{t("orderFee.addRow")}
				</Button>
				{!items.length && options.isSuccess && (
					<p className="text-sm text-muted-foreground">
						{t("orderFee.noneAvailable")}
					</p>
				)}
				{rows.length > 0 && (
					<p role="status" className="text-sm font-medium">
						{t("orderFee.total")} {currency} {feeTotal(rows)}
					</p>
				)}
			</div>
		</div>
	);
}

function feeDraft(order: Order) {
	return {
		version: order.feeVersion,
		currency: order.currency,
		rows: order.fees.map(
			(fee): FeeDraft => ({ key: fee.id, saved: fee, amount: fee.amount }),
		),
	};
}

export function OrderFees({
	order,
	canEdit,
}: {
	order: Order;
	canEdit: boolean;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [draft, setDraft] = useState<ReturnType<typeof feeDraft> | null>(null);
	const [message, setMessage] = useState<string | null>(null);
	const [reloading, setReloading] = useState(false);
	const refresh = () =>
		Promise.all([
			cache.invalidateQueries({
				queryKey: trpc.deals.order.queryKey({ id: order.id }),
			}),
			cache.invalidateQueries({
				queryKey: trpc.deals.orders.pathKey(),
			}),
			cache.invalidateQueries({ queryKey: trpc.deals.orderList.pathKey() }),
		]);
	const save = useMutation(
		trpc.deals.updateOrder.mutationOptions({
			onSuccess: async () => {
				await refresh();
				setDraft(null);
			},
			onError: () =>
				void Promise.all([
					refresh(),
					cache.invalidateQueries({
						queryKey: trpc.orderFeeItems.options.queryKey(),
					}),
				]),
		}),
	);
	const stale =
		draft &&
		(order.feeVersion !== draft.version || order.currency !== draft.currency);
	const reload = async () => {
		setReloading(true);
		setMessage(null);
		try {
			const current = await cache.fetchQuery({
				...trpc.deals.order.queryOptions({ id: order.id }),
				staleTime: 0,
			});
			if (current) {
				setDraft(feeDraft(current));
				save.reset();
			}
		} catch (error) {
			setMessage(
				error instanceof Error ? error.message : t("orderFee.loadOptionsError"),
			);
		} finally {
			setReloading(false);
		}
	};
	return (
		<div className="grid min-w-0 gap-3">
			{order.fees.length ? (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead scope="col">{t("orderFee.item")}</TableHead>
							<TableHead scope="col" className="text-right">
								{t("orderFee.amount")}
							</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{order.fees.map((fee) => (
							<TableRow key={fee.id}>
								<TableCell className="whitespace-normal wrap-anywhere">
									{fee.legacy ? t("orderFee.legacy") : fee.name}
								</TableCell>
								<TableCell className="text-right tabular-nums">
									{order.currency} {fee.amount}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				<p className="text-sm text-muted-foreground">{t("orderFee.noRows")}</p>
			)}
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-sm font-medium">
					{t("orderFee.total")} {order.currency}{" "}
					{order.additionCostAmount ?? "0.00"}
				</p>
				{canEdit && (
					<Button
						size="sm"
						variant="outline"
						onClick={() => {
							save.reset();
							setMessage(null);
							setDraft(feeDraft(order));
						}}
					>
						{t("orderFee.editRows")}
					</Button>
				)}
			</div>
			<Dialog
				open={canEdit && !!draft}
				onOpenChange={(open) => {
					if (!open && !save.isPending && !reloading) setDraft(null);
				}}
			>
				{draft && (
					<DialogContent scrollable>
						<DialogHeader>
							<DialogTitle>{t("orderFee.editRows")}</DialogTitle>
							<DialogDescription>
								{t("orderFee.policy")} {draft.currency}
							</DialogDescription>
						</DialogHeader>
						<OrderFeeFields
							rows={draft.rows}
							currency={draft.currency}
							disabled={save.isPending || reloading}
							onChange={(rows) => setDraft({ ...draft, rows })}
						/>
						{stale && (
							<p role="status" className="text-sm text-destructive">
								{t("orderFee.staleRows")}
							</p>
						)}
						{(message || save.error) && (
							<p role="alert" className="text-sm text-destructive">
								{message || save.error?.message}
							</p>
						)}
						<DialogFooter>
							{(stale || save.error?.data?.code === "CONFLICT") && (
								<Button
									type="button"
									variant="outline"
									disabled={save.isPending || reloading}
									onClick={() => void reload()}
								>
									{t("orderFee.reloadRows")}
								</Button>
							)}
							<Button
								type="button"
								disabled={!!stale || save.isPending || reloading}
								onClick={() => {
									const rows = orderFeeInputs(draft.rows);
									setMessage(rows ? null : t("orderFee.invalidRows"));
									if (rows)
										save.mutate({
											id: order.id,
											data: {
												fees: {
													version: draft.version,
													currency: draft.currency,
													rows,
												},
											},
										});
								}}
							>
								{t("orderFee.saveRows")}
							</Button>
						</DialogFooter>
					</DialogContent>
				)}
			</Dialog>
		</div>
	);
}
