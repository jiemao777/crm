"use client";

import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	dateKey,
	PurchaseError,
	PurchaseInput,
	PurchaseLookup,
	type PurchaseOption,
	PurchasePermissionsNotice,
	usePurchaseCopy,
	usePurchasePermissions,
} from "./purchase-ui";

type PurchaseOrder = RouterOutputs["purchaseOrders"]["detail"];
type SavePurchaseOrder = RouterInputs["purchaseOrders"]["save"];
type PurchaseItem = SavePurchaseOrder["items"][number];
type Line = {
	key: number;
	initial?: PurchaseOrder["items"][number];
	source: PurchaseOption | null;
	product: PurchaseOption | null;
	name: string;
	unit: string;
};

function formText(form: FormData, key: string) {
	return String(form.get(key) ?? "").trim();
}

function draftLine(
	key: number,
	initial?: PurchaseOrder["items"][number],
): Line {
	return {
		key,
		initial,
		source: initial?.salesOrderItem
			? {
					id: initial.salesOrderItem.id,
					name:
						initial.salesOrderItem.productName ||
						initial.salesOrderItem.description,
					orderNumber: initial.salesOrderItem.order.orderNumber,
					productId: initial.salesOrderItem.productId,
					sku: initial.salesOrderItem.sku,
					unit: initial.salesOrderItem.unit,
				}
			: initial?.salesOrderItemId
				? { id: initial.salesOrderItemId, name: initial.productName }
				: null,
		product: initial?.productId
			? { id: initial.productId, name: initial.productName }
			: null,
		name: initial?.productName ?? "",
		unit: initial?.unit ?? "",
	};
}

const decimalInput = {
	type: "text",
	inputMode: "decimal",
	pattern: "[0-9]+([.][0-9]+)?",
	maxLength: 24,
} as const;
const currencyInput = {
	type: "text",
	pattern: "[A-Za-z]{3}",
	maxLength: 3,
	autoCapitalize: "characters",
} as const;
const defaultDate = () => new Intl.DateTimeFormat("en-CA").format(new Date());

export function PurchaseOrderEditor({
	order,
	onCancel,
	onSaved,
}: {
	order?: PurchaseOrder;
	onCancel: () => void;
	onSaved: (id: string) => void;
}) {
	const trpc = useTRPC();
	const query = useQueryClient();
	const copy = usePurchaseCopy();
	const { t } = useLanguage();
	const save = useMutation(trpc.purchaseOrders.save.mutationOptions());
	const [supplier, setSupplier] = useState<PurchaseOption | null>(
		order?.supplier ?? null,
	);
	const [currency, setCurrency] = useState(order?.currency ?? "CNY");
	const [lines, setLines] = useState<Line[]>(() =>
		order?.items.length
			? order.items.map((item, index) => draftLine(index, item))
			: [draftLine(0)],
	);
	const nextLine = useRef(lines.length);
	const [message, setMessage] = useState("");
	const normalizedCurrency = currency.trim().toUpperCase();

	function changeLine(key: number, data: Partial<Omit<Line, "key">>) {
		setLines((current) =>
			current.map((item) => (item.key === key ? { ...item, ...data } : item)),
		);
	}

	async function saveForm(form: FormData) {
		if (!supplier || !lines.length) {
			setMessage(copy("noSelection"));
			return;
		}
		setMessage("");
		const paymentNetDays = formText(form, "paymentNetDays");
		const items: PurchaseItem[] = lines.map((line) => {
			const value = (key: string) =>
				formText(form, `line-${line.key}-${key}`) || undefined;
			const lineCurrency =
				value("currency")?.toUpperCase() ?? normalizedCurrency;
			return {
				productName: line.name.trim(),
				productId: line.source?.productId || line.product?.id || undefined,
				supplierProductId:
					order?.supplierId === supplier.id
						? (line.initial?.supplierProductId ?? undefined)
						: undefined,
				salesOrderItemId: line.source?.id,
				specification: value("specification"),
				supplierSku: value("supplierSku"),
				hsCode: value("hsCode"),
				unit: line.unit.trim() || undefined,
				quantity: value("quantity") ?? "",
				unitPrice: value("unitPrice") ?? "",
				currency: lineCurrency,
				exchangeRate: value("exchangeRate"),
				notes: value("notes"),
			};
		});
		const input: SavePurchaseOrder = {
			id: order?.id,
			version: order?.version,
			supplierId: supplier.id,
			orderDate: formText(form, "orderDate"),
			expectedDeliveryDate: formText(form, "expectedDeliveryDate") || undefined,
			supplierOrderNumber: formText(form, "supplierOrderNumber") || undefined,
			currency: normalizedCurrency,
			exchangeRate:
				normalizedCurrency === "CNY" ? "100" : formText(form, "exchangeRate"),
			shippingCost: formText(form, "shippingCost") || undefined,
			taxRate: formText(form, "taxRate") || undefined,
			paymentTerms: formText(form, "paymentTerms") || undefined,
			paymentNetDays:
				paymentNetDays === "" ? undefined : Number(paymentNetDays),
			incoterm: formText(form, "incoterm") || undefined,
			notes: formText(form, "notes") || undefined,
			items,
		};
		try {
			const result = await save.mutateAsync(input);
			await Promise.all([
				query.invalidateQueries(trpc.purchaseOrders.list.queryFilter()),
				query.invalidateQueries(
					trpc.purchaseOrders.detail.queryFilter({ id: result.id }),
				),
			]);
			toast.success(copy("saved"));
			onSaved(result.id);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : copy("saveError"));
		}
	}

	return (
		<form
			className="flex min-w-0 flex-col gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (!save.isPending) void saveForm(new FormData(event.currentTarget));
			}}
		>
			<fieldset
				disabled={save.isPending}
				className="flex min-w-0 flex-col gap-4"
			>
				<Card variant="workspace">
					<CardHeader>
						<CardTitle>
							<h2>{copy("heading")}</h2>
						</CardTitle>
					</CardHeader>
					<div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
						<PurchaseLookup
							kind="suppliers"
							label={copy("supplier")}
							value={supplier}
							onChange={setSupplier}
							disabled={save.isPending}
						/>
						<PurchaseInput
							name="orderDate"
							label={copy("orderDate")}
							type="date"
							required
							defaultValue={dateKey(order?.orderDate) || defaultDate()}
						/>
						<PurchaseInput
							name="expectedDeliveryDate"
							label={copy("plannedDelivery")}
							type="date"
							defaultValue={dateKey(order?.expectedDeliveryDate)}
						/>
						<PurchaseInput
							name="supplierOrderNumber"
							label={copy("supplierOrderNumber")}
							defaultValue={order?.supplierOrderNumber ?? ""}
							maxLength={120}
						/>
						<PurchaseInput
							{...currencyInput}
							name="currency"
							label={copy("orderCurrency")}
							value={currency}
							onChange={(event) => setCurrency(event.target.value)}
							required
						/>
						{normalizedCurrency !== "CNY" ? (
							<PurchaseInput
								{...decimalInput}
								name="exchangeRate"
								label={copy("rate")}
								hint={copy("rateHelp")}
								defaultValue={order?.exchangeRate ?? ""}
								required
							/>
						) : null}
						<PurchaseInput
							{...decimalInput}
							name="shippingCost"
							label={copy("shippingCost")}
							defaultValue={order?.shippingCost ?? ""}
						/>
						<PurchaseInput
							{...decimalInput}
							name="taxRate"
							label={copy("taxRate")}
							defaultValue={order?.taxRate ?? ""}
						/>
						<PurchaseInput
							name="paymentTerms"
							label={copy("paymentTerms")}
							maxLength={500}
							defaultValue={order?.paymentTerms ?? ""}
						/>
						<PurchaseInput
							name="paymentNetDays"
							label={copy("paymentNetDays")}
							type="number"
							min={0}
							max={3650}
							step={1}
							defaultValue={order?.paymentNetDays ?? ""}
						/>
						<PurchaseInput
							name="incoterm"
							label={copy("incoterm")}
							maxLength={20}
							defaultValue={order?.incoterm ?? ""}
						/>
					</div>
					<PurchaseInput
						name="notes"
						label={copy("notes")}
						multiline
						maxLength={4000}
						defaultValue={order?.notes ?? ""}
					/>
				</Card>

				{lines.map((line, index) => (
					<PurchaseLineEditor
						key={line.key}
						line={line}
						position={index + 1}
						currency={normalizedCurrency}
						disabled={save.isPending}
						update={(data) => changeLine(line.key, data)}
						remove={
							lines.length > 1
								? () =>
										setLines((current) =>
											current.filter((item) => item.key !== line.key),
										)
								: undefined
						}
					/>
				))}
				<div>
					<Button
						type="button"
						variant="outline"
						disabled={lines.length >= 200}
						onClick={() => {
							const line = draftLine(nextLine.current++);
							setLines((current) => [...current, line]);
						}}
					>
						{copy("newLine")}
					</Button>
				</div>
			</fieldset>
			{message ? <PurchaseError message={message} /> : null}
			<div className="flex flex-wrap justify-end gap-2">
				<Button
					type="button"
					variant="outline"
					disabled={save.isPending}
					onClick={onCancel}
				>
					{t("common.cancel")}
				</Button>
				<Button type="submit" disabled={save.isPending}>
					{copy("save")}
				</Button>
			</div>
		</form>
	);
}

function PurchaseLineEditor({
	line,
	position,
	currency,
	disabled,
	update,
	remove,
}: {
	line: Line;
	position: number;
	currency: string;
	disabled: boolean;
	update: (data: Partial<Omit<Line, "key">>) => void;
	remove?: () => void;
}) {
	const copy = usePurchaseCopy();
	const [lineCurrency, setLineCurrency] = useState(
		line.initial?.currency ?? "",
	);
	const normalizedLineCurrency = lineCurrency.trim().toUpperCase() || currency;
	const needsRate =
		normalizedLineCurrency !== "CNY" && normalizedLineCurrency !== currency;
	const explicitRate =
		line.initial?.exchangeRate && line.initial.currency !== "CNY"
			? line.initial.exchangeRate
			: "";
	const name = (key: string) => `line-${line.key}-${key}`;
	return (
		<Card variant="workspace">
			<CardHeader>
				<CardTitle>
					<h2>
						{copy("items")} · {copy("line", { number: position })}
					</h2>
				</CardTitle>
				{remove ? (
					<CardAction>
						<Button type="button" variant="outline" size="sm" onClick={remove}>
							{copy("removeLine")}
						</Button>
					</CardAction>
				) : null}
			</CardHeader>
			<div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				<PurchaseLookup
					kind="salesItems"
					label={copy("sourceLine")}
					value={line.source}
					empty="unlinked"
					disabled={disabled}
					onChange={(source) =>
						update(
							source
								? {
										source,
										product: source.productId
											? { id: source.productId, name: source.name }
											: null,
										name: line.name || source.name,
										unit: line.unit || source.unit || "",
									}
								: { source: null },
						)
					}
				/>
				<PurchaseLookup
					kind="products"
					label={copy("product")}
					empty="unlinked"
					value={line.product}
					disabled={disabled || Boolean(line.source?.productId)}
					onChange={(product) =>
						update({ product, name: line.name || product?.name || "" })
					}
				/>
				<PurchaseInput
					name={name("productName")}
					label={copy("productName")}
					maxLength={500}
					value={line.name}
					onChange={(event) => update({ name: event.target.value })}
					required
				/>
				<PurchaseInput
					name={name("specification")}
					label={copy("specification")}
					defaultValue={line.initial?.specification ?? ""}
					maxLength={500}
				/>
				<PurchaseInput
					name={name("supplierSku")}
					label={copy("supplierSku")}
					defaultValue={line.initial?.supplierSku ?? ""}
					maxLength={120}
				/>
				<PurchaseInput
					name={name("hsCode")}
					label={copy("hsCode")}
					defaultValue={line.initial?.hsCode ?? ""}
					maxLength={32}
				/>
				<PurchaseInput
					name={name("unit")}
					label={copy("unit")}
					value={line.unit}
					onChange={(event) => update({ unit: event.target.value })}
					maxLength={80}
				/>
				<PurchaseInput
					{...decimalInput}
					name={name("quantity")}
					label={copy("quantity")}
					defaultValue={line.initial?.quantity ?? ""}
					required
				/>
				<PurchaseInput
					{...decimalInput}
					name={name("unitPrice")}
					label={copy("unitPrice")}
					defaultValue={line.initial?.unitPrice ?? ""}
					required
				/>
				<PurchaseInput
					{...currencyInput}
					name={name("currency")}
					label={copy("currency")}
					value={lineCurrency}
					placeholder={currency}
					onChange={(event) => setLineCurrency(event.target.value)}
				/>
				{needsRate ? (
					<PurchaseInput
						{...decimalInput}
						name={name("exchangeRate")}
						label={copy("rate")}
						hint={copy("lineRateHelp")}
						defaultValue={explicitRate}
						required
					/>
				) : null}
			</div>
			<PurchaseInput
				name={name("notes")}
				label={copy("notes")}
				multiline
				defaultValue={line.initial?.notes ?? ""}
				maxLength={2000}
			/>
		</Card>
	);
}

export function CreatePurchaseOrder() {
	const access = usePurchasePermissions();
	const url = useWorkspaceUrl();
	const router = useRouter();
	if (!access.read || !access.create)
		return <PurchasePermissionsNotice access={access} />;
	return (
		<PurchaseOrderEditor
			onCancel={() => router.push(url("/purchase-orders"))}
			onSaved={(id) =>
				router.replace(url(`/purchase-orders/${encodeURIComponent(id)}`))
			}
		/>
	);
}
