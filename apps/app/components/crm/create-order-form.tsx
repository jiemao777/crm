"use client";

import Add from "@carbon/icons-react/es/Add";
import { Button } from "@crm/ui/components/button";
import {
	FormActions,
	FormField,
	FormFieldLabel,
	FormGrid,
	FormLayout,
	FormSection,
} from "@crm/ui/components/form-layout";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import {
	LineItemCell,
	LineItemRemove,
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
import { TableRow } from "@crm/ui/components/table";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { LocalizedDatePicker } from "@/components/localized-date-picker";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { type FeeDraft, newOrderFeeInputs, OrderFeeFields } from "./order-fees";
import {
	type FundAccountChoice,
	FundAccountSelect,
} from "./order-fund-account";
import {
	type SalesCatalogChoice,
	SalesCatalogProduct,
} from "./sales-catalog-product";
import {
	SalesTradeFields,
	salesTradeDraft,
	salesTradePayload,
} from "./sales-trade-fields";

type DraftOrderItem = {
	id: string;
	description: string;
	quantity: string;
	unitPrice: string;
	catalog: SalesCatalogChoice | null;
};

function blankOrderItem(): DraftOrderItem {
	return {
		id: crypto.randomUUID(),
		description: "",
		quantity: "",
		unitPrice: "",
		catalog: null,
	};
}

function itemAmount(item: DraftOrderItem) {
	const quantity = Number(item.quantity);
	const price = Number(item.unitPrice);
	const amount = quantity * price;
	return item.description.trim() &&
		quantity > 0 &&
		price >= 0 &&
		Number.isFinite(amount)
		? amount
		: 0;
}

function draftAmount(amount: number) {
	return new Intl.NumberFormat("zh-CN", {
		minimumFractionDigits: 2,
		maximumFractionDigits: 2,
	}).format(amount);
}

export function CreateOrderForm({
	companyId,
	dealId,
	open = true,
	presentation = "panel",
	initialOrderDate = "",
	customerField,
	onCancel,
	onCreated,
}: {
	companyId?: string;
	dealId?: string;
	open?: boolean;
	presentation?: "panel" | "page";
	initialOrderDate?: string;
	customerField?: (pending: boolean) => ReactNode;
	onCancel: () => void;
	onCreated: (id: string) => void;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const standalone = presentation === "page";
	const initialCurrency = standalone ? "CNY" : "USD";
	const defaultOwnerLabel = t(
		dealId
			? "order.defaultPerformanceOwner"
			: "order.defaultCustomerPerformanceOwner",
	);
	const [currency, setCurrency] = useState(initialCurrency);
	const [manualRate, setManualRate] = useState<string | null>(null);
	const [incoterm, setIncoterm] = useState("");
	const [paymentTerms, setPaymentTerms] = useState("");
	const [notes, setNotes] = useState("");
	const [orderName, setOrderName] = useState("");
	const [orderDate, setOrderDate] = useState(initialOrderDate);
	const [performanceOwnerId, setPerformanceOwnerId] = useState("");
	const [merchandiserId, setMerchandiserId] = useState("");
	const [customerAddress, setCustomerAddress] = useState("");
	const [priceTermsNote, setPriceTermsNote] = useState("");
	const [paymentMethodNote, setPaymentMethodNote] = useState("");
	const [paymentPlanId, setPaymentPlanId] = useState("");
	const [fundAccount, setFundAccount] = useState<FundAccountChoice | null>(
		null,
	);
	const [fees, setFees] = useState<FeeDraft[]>([]);
	const [trade, setTrade] = useState(() => salesTradeDraft());
	const [items, setItems] = useState<DraftOrderItem[]>(() => [
		blankOrderItem(),
	]);

	const users = useQuery({ ...trpc.users.list.queryOptions(), enabled: open });
	const paymentPlans = useQuery({
		...trpc.deals.paymentPlans.queryOptions(),
		enabled: open,
	});
	const currencyCode = currency.trim().toUpperCase();
	const fixedRate = currencyCode === "CNY";
	const defaultRate = useQuery({
		...trpc.exchangeRates.orderDefault.queryOptions({
			currency: currencyCode,
			orderDate: orderDate || undefined,
		}),
		enabled: open && !fixedRate && /^[A-Z]{3}$/.test(currencyCode),
		staleTime: 0,
	});
	const rateValue = fixedRate
		? "100"
		: (manualRate ?? defaultRate.data?.rate?.toString() ?? "");
	const automaticRateHint = defaultRate.isError
		? "暂时无法预览汇率。可手动填写，或在保存时重新取值。"
		: defaultRate.data?.effectiveDate
			? `汇率生效日 ${defaultRate.data.effectiveDate}`
			: defaultRate.data?.source === "disabled"
				? "订单日期取值已停用，可手动填写。"
				: defaultRate.data?.source === "missing"
					? "订单日期无适用汇率，可手动填写。"
					: "未手动填写时，保存将按订单日期取值。";

	const create = useMutation(
		trpc.deals.createOrder.mutationOptions({
			onSuccess: ({ id }) => {
				toast.success(t("order.created"));
				setCurrency(initialCurrency);
				setManualRate(null);
				setIncoterm("");
				setPaymentTerms("");
				setNotes("");
				setOrderName("");
				setOrderDate("");
				setPerformanceOwnerId("");
				setCustomerAddress("");
				setPriceTermsNote("");
				setPaymentMethodNote("");
				setPaymentPlanId("");
				setFundAccount(null);
				setFees([]);
				setTrade(salesTradeDraft());
				setItems([blankOrderItem()]);
				void queryClient.invalidateQueries({
					queryKey: trpc.deals.orders.pathKey(),
				});
				void queryClient.invalidateQueries({
					queryKey: trpc.deals.orderList.pathKey(),
				});
				onCreated(id);
			},
			onError: (error) => {
				toast.error(error.message);
				if (fundAccount)
					void queryClient.invalidateQueries({
						queryKey: trpc.fundAccounts.options.queryKey(),
					});
				if (fees.length)
					void queryClient.invalidateQueries({
						queryKey: trpc.orderFeeItems.options.queryKey(),
					});
			},
		}),
	);

	if (!open) return null;

	const orderDateField = (
		<FormField width="short">
			<FormFieldLabel htmlFor="order-date" required={standalone}>
				{t("order.date")}
			</FormFieldLabel>
			<LocalizedDatePicker
				id="order-date"
				value={orderDate || null}
				onChange={(date) => {
					setOrderDate(date);
					setManualRate(null);
				}}
			/>
		</FormField>
	);
	const orderNameField = (
		<FormField>
			<FormFieldLabel htmlFor="order-name" required={standalone}>
				{t("order.name")}
			</FormFieldLabel>
			<Input
				id="order-name"
				value={orderName}
				onChange={(event) => setOrderName(event.target.value)}
				placeholder={t("order.namePlaceholder")}
				maxLength={500}
				required={standalone}
			/>
		</FormField>
	);
	const customerAddressField = (
		<FormField span={standalone ? "auto" : "full"}>
			<FormFieldLabel htmlFor="order-address">
				{t("order.customerAddress")}
			</FormFieldLabel>
			<Textarea
				id="order-address"
				value={customerAddress}
				onChange={(event) => setCustomerAddress(event.target.value)}
				rows={2}
				placeholder={t("order.customerAddressPlaceholder")}
			/>
		</FormField>
	);
	const cancelButton = (
		<Button
			type="button"
			size="sm"
			variant="ghost"
			disabled={create.isPending}
			onClick={onCancel}
		>
			{t("common.cancel")}
		</Button>
	);
	const canSave = standalone
		? Boolean(
				companyId &&
					orderName.trim() &&
					orderDate &&
					/^[A-Z]{3}$/.test(currencyCode),
			)
		: Boolean(companyId || dealId);

	return (
		<FormLayout className={standalone ? "max-w-none" : "rounded-lg border p-4"}>
			<FormSection title={t("order.basicInformation")}>
				<FormGrid>
					{standalone ? (
						<>
							{orderDateField}
							{orderNameField}
							{customerField?.(create.isPending)}
							{customerAddressField}
						</>
					) : null}
					<FormField width="short">
						<FormFieldLabel htmlFor="order-currency" required>
							{t("deal.currency")}
						</FormFieldLabel>
						<Input
							id="order-currency"
							value={currency}
							onChange={(event) => {
								setCurrency(event.target.value);
								setManualRate(null);
							}}
							placeholder="例如 USD"
						/>
					</FormField>
					<FormField width="short">
						<FormFieldLabel htmlFor="order-exchange-rate">
							每 100 单位折合 CNY
						</FormFieldLabel>
						<Input
							id="order-exchange-rate"
							inputMode="decimal"
							value={rateValue}
							readOnly={fixedRate}
							onChange={(event) => setManualRate(event.target.value)}
						/>
						{!fixedRate && (
							<div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
								{manualRate !== null ? (
									<Button
										type="button"
										variant="link"
										size="xs"
										onClick={() => setManualRate(null)}
									>
										恢复自动取值
									</Button>
								) : (
									<span>{automaticRateHint}</span>
								)}
							</div>
						)}
					</FormField>
					<FormField width="short">
						<FormFieldLabel htmlFor="order-incoterm">
							{t("deal.incoterm")}
						</FormFieldLabel>
						<Input
							id="order-incoterm"
							value={incoterm}
							onChange={(event) => setIncoterm(event.target.value)}
							placeholder="例如 FOB、CIF"
						/>
					</FormField>
				</FormGrid>
			</FormSection>
			<FormSection title="订单信息">
				<FormGrid>
					{standalone ? null : (
						<>
							{orderNameField}
							{orderDateField}
						</>
					)}
					<FormField>
						<FormFieldLabel htmlFor="order-owner">业绩归属人</FormFieldLabel>
						<Select
							value={performanceOwnerId || "default"}
							onValueChange={(value) =>
								setPerformanceOwnerId(value === "default" ? "" : value)
							}
						>
							<SelectTrigger id="order-owner">
								<SelectValue placeholder={defaultOwnerLabel} />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="default">{defaultOwnerLabel}</SelectItem>
								{(users.data ?? []).map((user) => (
									<SelectItem key={user.id} value={user.id}>
										{user.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormField>
					<FormField>
						<FormFieldLabel htmlFor="order-merchandiser">跟单员</FormFieldLabel>
						<Select
							value={merchandiserId || "none"}
							onValueChange={(value) =>
								setMerchandiserId(value === "none" ? "" : value)
							}
						>
							<SelectTrigger id="order-merchandiser">
								<SelectValue placeholder="暂不指定" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="none">暂不指定</SelectItem>
								{(users.data ?? []).map((user) => (
									<SelectItem key={user.id} value={user.id}>
										{user.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormField>
					<FormField>
						<FormFieldLabel htmlFor="order-plan">付款计划</FormFieldLabel>
						<Select
							value={paymentPlanId || "none"}
							onValueChange={(value) =>
								setPaymentPlanId(value === "none" ? "" : value)
							}
						>
							<SelectTrigger id="order-plan">
								<SelectValue placeholder="不选择" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="none">不选择</SelectItem>
								{(paymentPlans.data ?? []).map((plan) => (
									<SelectItem key={plan.id} value={plan.id}>
										{plan.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</FormField>
				</FormGrid>
			</FormSection>
			<FormSection title="付款">
				<FormGrid>
					<FormField>
						<FormFieldLabel htmlFor="order-payment">
							{t("deal.paymentTerms")}
						</FormFieldLabel>
						<Input
							id="order-payment"
							value={paymentTerms}
							onChange={(event) => setPaymentTerms(event.target.value)}
							placeholder="例如 30% 定金，70% 发货前付清"
						/>
					</FormField>
					<FormField>
						<FundAccountSelect value={fundAccount} onChange={setFundAccount} />
					</FormField>
				</FormGrid>
			</FormSection>
			<FormSection title="说明">
				<FormField span="full">
					<FormFieldLabel htmlFor="order-notes">
						{t("order.notes")}
					</FormFieldLabel>
					<Textarea
						id="order-notes"
						value={notes}
						onChange={(event) => setNotes(event.target.value)}
						rows={3}
					/>
				</FormField>
				{standalone ? null : customerAddressField}
				<FormField span="full">
					<FormFieldLabel htmlFor="order-price-terms">
						价格条款说明
					</FormFieldLabel>
					<Textarea
						id="order-price-terms"
						value={priceTermsNote}
						onChange={(event) => setPriceTermsNote(event.target.value)}
						rows={2}
					/>
				</FormField>
				<FormField span="full">
					<FormFieldLabel htmlFor="order-payment-method">
						收汇方式说明
					</FormFieldLabel>
					<Textarea
						id="order-payment-method"
						value={paymentMethodNote}
						onChange={(event) => setPaymentMethodNote(event.target.value)}
						rows={2}
					/>
				</FormField>
			</FormSection>
			<FormSection title="交付与装箱">
				<SalesTradeFields value={trade} onChange={setTrade} />
			</FormSection>
			<FormSection title={t(standalone ? "order.products" : "order.lineItems")}>
				<LineItemsTable
					columns={[
						{ key: "description", label: "说明" },
						{ key: "quantity", label: "数量", numeric: true },
						{ key: "price", label: "单价", numeric: true },
						{ key: "subtotal", label: "小计", numeric: true },
						{ key: "actions", label: "操作" },
					]}
					addAction={
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() =>
								setItems((current) => [...current, blankOrderItem()])
							}
						>
							<Icon icon={Add} data-icon="inline-start" />
							{standalone ? t("order.addProduct") : "添加条目"}
						</Button>
					}
					total={
						<>
							合计{" "}
							{draftAmount(
								items.reduce((total, item) => total + itemAmount(item), 0),
							)}{" "}
							{currency}
						</>
					}
				>
					{items.map((item, index) => (
						<TableRow key={item.id}>
							<LineItemCell>
								<SalesCatalogProduct
									product={item.catalog}
									onChoose={(catalog) =>
										setItems((rows) =>
											rows.map((row) =>
												row.id === item.id
													? {
															...row,
															catalog,
															description:
																row.description || catalog?.name || "",
														}
													: row,
											),
										)
									}
								/>
								<Input
									className="mt-1"
									aria-label={`第 ${index + 1} 行说明`}
									placeholder="填写条目说明"
									value={item.description}
									onChange={(event) =>
										setItems((current) =>
											current.map((row) =>
												row.id === item.id
													? { ...row, description: event.target.value }
													: row,
											),
										)
									}
								/>
							</LineItemCell>
							<LineItemCell numeric>
								<Input
									aria-label={`第 ${index + 1} 行数量`}
									type="number"
									className="w-24"
									value={item.quantity}
									onChange={(event) =>
										setItems((current) =>
											current.map((row) =>
												row.id === item.id
													? { ...row, quantity: event.target.value }
													: row,
											),
										)
									}
								/>
							</LineItemCell>
							<LineItemCell numeric>
								<Input
									aria-label={`第 ${index + 1} 行单价`}
									type="number"
									className="w-28"
									value={item.unitPrice}
									onChange={(event) =>
										setItems((current) =>
											current.map((row) =>
												row.id === item.id
													? { ...row, unitPrice: event.target.value }
													: row,
											),
										)
									}
								/>
							</LineItemCell>
							<LineItemCell numeric>
								{draftAmount(itemAmount(item))}
							</LineItemCell>
							<LineItemCell>
								<LineItemRemove
									label={`删除第 ${index + 1} 行`}
									disabled={items.length === 1}
									onClick={() =>
										setItems((current) =>
											current.filter((row) => row.id !== item.id),
										)
									}
								/>
							</LineItemCell>
						</TableRow>
					))}
				</LineItemsTable>
			</FormSection>
			<FormSection title={t("orderFee.detail")}>
				<OrderFeeFields
					rows={fees}
					currency={currencyCode}
					disabled={create.isPending}
					onChange={setFees}
				/>
			</FormSection>
			<FormActions>
				{standalone ? cancelButton : null}
				<Button
					type="button"
					size="sm"
					disabled={create.isPending || !canSave}
					onClick={() => {
						const parsedItems = items
							.filter(
								(item) =>
									item.description.trim() &&
									Number(item.quantity) > 0 &&
									Number(item.unitPrice) >= 0,
							)
							.map((item) => ({
								description: item.description,
								productId: item.catalog?.id,
								sku: item.catalog?.code,
								productName: item.catalog?.name,
								quantity: Number(item.quantity),
								unitPrice: Number(item.unitPrice),
								unitPriceDecimal: item.unitPrice.trim() || undefined,
							}));
						if (parsedItems.length === 0) {
							toast.error(t("order.lineRequired"));
							return;
						}
						const parsedFees = newOrderFeeInputs(fees);
						if (!parsedFees) {
							toast.error(t("orderFee.invalidRows"));
							return;
						}
						const manual = manualRate?.trim();
						if (
							!fixedRate &&
							manual &&
							(!/^(?:0|[1-9]\d{0,8})(?:\.\d{1,4})?$/.test(manual) ||
								Number(manual) <= 0 ||
								Number(manual) > 999_999_999)
						) {
							toast.error("汇率需大于 0 且不超过 999999999，最多保留四位小数");
							return;
						}
						create.mutate({
							...salesTradePayload(trade),
							companyId,
							dealId,
							currency,
							exchangeRate:
								fixedRate || manual === undefined
									? undefined
									: manual
										? Number(manual)
										: null,
							incoterm: incoterm || null,
							paymentTerms: paymentTerms || null,
							notes: notes || null,
							orderName: orderName || undefined,
							orderDate: orderDate || undefined,
							performanceOwnerId: performanceOwnerId || undefined,
							merchandiserId: merchandiserId || undefined,
							customerAddress: customerAddress || undefined,
							priceTermsNote: priceTermsNote || null,
							paymentMethodNote: paymentMethodNote || null,
							paymentPlanId: paymentPlanId || null,
							fundAccountId: fundAccount?.id,
							expectedFundAccountVersion: fundAccount?.version,
							fees: parsedFees,
							items: parsedItems,
						});
					}}
				>
					{create.isPending ? <Spinner data-icon="inline-start" /> : null}
					{t(standalone ? "common.save" : "order.create")}
				</Button>
				{standalone ? null : cancelButton}
			</FormActions>
		</FormLayout>
	);
}
