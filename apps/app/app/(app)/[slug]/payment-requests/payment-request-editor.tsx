"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { CardPanel } from "@crm/ui/components/card";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Circle, CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import {
	type ReactNode,
	useDeferredValue,
	useId,
	useRef,
	useState,
	useTransition,
} from "react";
import { toast } from "sonner";
import {
	currencyChoices,
	currencyLabel,
	type PaymentRequestKind,
	paymentRequestKindLabels,
} from "@/components/finance/finance-labels";
import {
	FinanceError,
	FinanceLookup,
	type LookupOption,
	money,
} from "@/components/finance/finance-ui";
import {
	FreeCombo,
	type FreeComboOption,
} from "@/components/finance/free-combo";
import {
	PaymentPrintSheet,
	usePaymentPrint,
} from "@/components/finance/payment-request-print";
import { LocalizedDatePicker } from "@/components/localized-date-picker";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { PurchaseSelect } from "../purchase-orders/purchase-ui";
import { PaymentRequestAttachment } from "./payment-request-attachment";
import {
	linkedContractTotals,
	paymentAmountPattern,
	paymentRequestReadiness,
} from "./payment-request-create-state";
import { PaymentRequestSidebar } from "./payment-request-sidebar";

type Detail = RouterOutputs["paymentRequests"]["detail"];
type Options = RouterOutputs["paymentRequests"]["options"];
type SalesChoice = Options["salesOrders"][number];
type SelectedOrder = {
	id: string;
	number: string;
	company: string;
	currency: string;
	amount: string;
};

const MAX_LINKED_CONTRACTS = 50;

const PAYEE_TAGS = {
	supplier: "供应商",
	logistics: "物流",
	customer: "客户",
	history: "历史收款单位",
} as const;

const dateText = /^\d{4}-\d{2}-\d{2}$/;

export async function uploadPaymentRequestDocument(id: string, file: File) {
	const data = new FormData();
	data.append("file", file);
	const response = await fetch(
		`/api/payment-request-documents/${encodeURIComponent(id)}`,
		{ method: "POST", credentials: "same-origin", body: data },
	);
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as {
			message?: string;
		} | null;
		throw new Error(body?.message ?? "附件上传失败");
	}
}

function Section({
	title,
	description,
	action,
	children,
}: {
	title: string;
	description?: ReactNode;
	action?: ReactNode;
	children: ReactNode;
}) {
	return (
		<CardPanel size="auto">
			<section className="min-w-0">
				<header className="flex min-w-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
					<div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
						<h2 className="font-semibold text-base">{title}</h2>
						{description ? (
							<p className="text-muted-foreground text-xs">{description}</p>
						) : null}
					</div>
					{action}
				</header>
				<div className="flex min-w-0 flex-col gap-4 p-4">{children}</div>
			</section>
		</CardPanel>
	);
}

function DateField({
	label,
	name,
	value,
	onChange,
	required,
}: {
	label: ReactNode;
	name: string;
	value: string;
	onChange: (next: string) => void;
	required?: boolean;
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<div className="relative min-w-0">
				<Input
					id={id}
					name={name}
					value={value}
					onChange={(event) => onChange(event.target.value.trim())}
					inputMode="numeric"
					placeholder="YYYY-MM-DD"
					pattern="\d{4}-\d{2}-\d{2}"
					required={required}
					className="pr-10"
				/>
				<div className="absolute inset-y-0 right-0 w-10 [&_[data-slot=date-picker-trigger]>span]:sr-only [&_[data-slot=date-picker-trigger]]:h-full [&_[data-slot=date-picker-trigger]]:justify-center [&_[data-slot=date-picker-trigger]]:border-0 [&_[data-slot=date-picker-trigger]]:bg-transparent [&_[data-slot=date-picker-trigger]]:px-0 [&_[data-slot=date-picker-trigger]]:shadow-none">
					<LocalizedDatePicker
						value={dateText.test(value) ? value : null}
						onChange={onChange}
						placeholder="打开日历"
					/>
				</div>
			</div>
		</Field>
	);
}

function Label({
	children,
	required,
}: {
	children: ReactNode;
	required?: boolean;
}) {
	return (
		<>
			{children}
			{required ? (
				<span className="text-destructive" aria-hidden>
					*
				</span>
			) : null}
		</>
	);
}

export function PaymentRequestEditor({
	defaultApplyDate,
	request,
	onCancel,
	onSaved,
}: {
	defaultApplyDate: string;
	request?: Detail;
	onCancel?: () => void;
	onSaved?: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const router = useRouter();
	const url = useWorkspaceUrl();
	const formId = useId();
	const formRef = useRef<HTMLFormElement>(null);
	const save = useMutation(trpc.paymentRequests.save.mutationOptions());
	const [saving, startSaving] = useTransition();
	const printing = usePaymentPrint();
	const [kind, setKind] = useState<PaymentRequestKind>(
		request?.kind ?? "OTHER",
	);
	const [payee, setPayee] = useState(
		request?.payee ?? request?.supplier?.name ?? "",
	);
	const [supplierId, setSupplierId] = useState<string | null>(
		request?.supplier?.id ?? null,
	);
	const [purchase, setPurchase] = useState<
		(LookupOption & { currency: string }) | null
	>(
		request?.purchaseOrder
			? {
					id: request.purchaseOrder.id,
					label: request.purchaseOrder.poNumber,
					currency: request.purchaseOrder.currency,
				}
			: null,
	);
	const [orders, setOrders] = useState<SelectedOrder[]>(
		request?.orders.map((order) => ({
			id: order.id,
			number: order.contractNumber,
			company: order.company.name,
			currency: order.currency,
			amount: order.totalAmount,
		})) ?? [],
	);
	const [contractReference, setContractReference] = useState(
		request?.contractReference ?? "",
	);
	const [purchaserName, setPurchaserName] = useState<string | null>(
		request ? (request.purchaserName ?? "") : null,
	);
	const [currency, setCurrency] = useState(request?.currency ?? "USD");
	const [applyDate, setApplyDate] = useState(
		request?.applyDate ?? defaultApplyDate,
	);
	const [dueDate, setDueDate] = useState(request?.dueDate ?? "");
	const [ownerId, setOwnerId] = useState<string | null>(
		request?.owner?.id ?? null,
	);
	const [chosenApprover, setChosenApprover] = useState<string | null>(
		request ? (request.approver?.id ?? "none") : null,
	);
	const [payeeOpen, setPayeeOpen] = useState(false);
	const [purchaseQuery, setPurchaseQuery] = useState("");
	const [salesQuery, setSalesQuery] = useState("");
	const [browseContracts, setBrowseContracts] = useState(false);
	const [file, setFile] = useState<File | null>(null);
	const [message, setMessage] = useState("");
	const [amount, setAmount] = useState(request?.amount ?? "");
	const payeeKeyword = payee.trim().slice(0, 200);
	const salesKeyword = salesQuery.trim();
	const purchaseKeyword = purchaseQuery.trim().slice(0, 200);
	const payeeQuery = useDeferredValue(payeeKeyword);
	const deferredSales = useDeferredValue(salesKeyword);
	const deferredPurchase = useDeferredValue(purchaseKeyword);
	const options = useQuery(
		trpc.paymentRequests.options.queryOptions({ salesQuery: "" }),
	);
	const payees = useQuery({
		...trpc.paymentRequests.options.queryOptions({ payeeQuery }),
		enabled: payeeOpen && payeeQuery === payeeKeyword,
	});
	const salesSearch = useQuery({
		...trpc.paymentRequests.options.queryOptions({ salesQuery: deferredSales }),
		enabled: !!deferredSales && deferredSales === salesKeyword,
	});
	const purchaseSearch = useQuery({
		...trpc.paymentRequests.options.queryOptions({
			purchaseQuery: deferredPurchase,
		}),
		enabled: !!deferredPurchase && deferredPurchase === purchaseKeyword,
	});
	const data = options.data;
	const salesLookup = salesKeyword ? salesSearch : options;
	const purchaseLookup = purchaseKeyword ? purchaseSearch : options;
	const me = data?.me ?? null;
	const members = data?.members ?? [];
	const purchaser = purchaserName ?? me?.name ?? "";
	const applicant = ownerId || me?.id || "";
	const purchases = (purchaseLookup.data?.purchaseOrders ?? []).map((row) => ({
		id: row.id,
		label: `${row.poNumber} · ${row.supplier?.name ?? "未选供应商"} · ${money(row.totalAmount, row.currency)}`,
		source: row,
	}));
	const payeeRows =
		payeeQuery === payeeKeyword ? (payees.data?.payees ?? []) : [];
	const payeeOptions: FreeComboOption[] = payeeRows.map((row) => ({
		key: `${row.kind}:${row.supplierId ?? row.label}`,
		label: row.label,
		detail: row.detail,
		tag: PAYEE_TAGS[row.kind],
	}));
	const purchaserOptions: FreeComboOption[] = members
		.filter((row) =>
			row.name.toLowerCase().includes(purchaser.trim().toLowerCase()),
		)
		.map((row) => ({ key: row.id, label: row.name }));
	const approvers = (data?.approvers ?? []).filter(
		(row) => row.id !== applicant,
	);
	const preferredApprovers = approvers.filter(({ name }) =>
		["刘欢", "欢"].includes(name.trim()),
	);
	const defaultApprover =
		preferredApprovers.length === 1 ? preferredApprovers[0] : approvers[0];
	const approverId =
		chosenApprover === applicant
			? "none"
			: (chosenApprover ?? defaultApprover?.id ?? "none");
	const approverChoices = [
		{ value: "none", label: "—" },
		...approvers.map((row) => ({ value: row.id, label: row.name })),
		...(request?.approver &&
		!approvers.some((row) => row.id === request.approver?.id)
			? [{ value: request.approver.id, label: request.approver.name }]
			: []),
	];
	const approverName =
		approverChoices.find(
			(row) => row.value === approverId && row.value !== "none",
		)?.label ?? null;
	const ownerChoices = [
		...members.map((row) => ({ value: row.id, label: row.name })),
		...(request?.owner && !members.some((row) => row.id === request.owner?.id)
			? [{ value: request.owner.id, label: request.owner.name }]
			: []),
	];
	const currencyOptions = currencyChoices.includes(currency)
		? currencyChoices
		: [currency, ...currencyChoices];

	function snapshot() {
		const form = formRef.current ? new FormData(formRef.current) : null;
		const field = (name: string) =>
			String(form?.get(name) ?? "").trim() || null;
		return {
			companyName: data?.companyName ?? "",
			requestNumber: request?.requestNumber ?? null,
			applyDate: applyDate || null,
			dueDate: dueDate || null,
			applicantName:
				ownerChoices.find((row) => row.value === applicant)?.label ?? null,
			payee: payee.trim() || null,
			contractReference:
				contractReference.trim() ||
				orders.map((order) => order.number).join(" ") ||
				null,
			purchaserName: purchaser.trim() || null,
			currency,
			amount: (field("amount") ?? "").replace(/,/g, ""),
			reason: field("reason"),
			notes: field("notes"),
			approverName,
		};
	}

	async function submit(form: FormData) {
		setMessage("");
		const field = (name: string) => String(form.get(name) ?? "").trim();
		if (!dateText.test(applyDate)) {
			setMessage("申请日期请按 YYYY-MM-DD 填写");
			return;
		}
		if (dueDate && !dateText.test(dueDate)) {
			setMessage("要求付款日期请按 YYYY-MM-DD 填写");
			return;
		}
		try {
			const saved = await save.mutateAsync({
				...(request ? { id: request.id, version: request.version } : {}),
				kind,
				supplierId,
				purchaseOrderId: purchase?.id ?? null,
				purchaseAmount:
					purchase && purchase.currency !== currency
						? field("purchaseAmount") || null
						: null,
				salesOrderIds: orders.map((order) => order.id),
				payee: payee.trim() || null,
				purchaserName: purchaser.trim() || null,
				contractReference: contractReference.trim() || null,
				ownerId: applicant || null,
				approverId: approverId === "none" ? null : approverId,
				currency,
				amount: field("amount").replace(/,/g, ""),
				applyDate,
				dueDate: dueDate || null,
				reason: field("reason") || null,
				notes: field("notes") || null,
			});
			let uploadFailed = "";
			if (file)
				await uploadPaymentRequestDocument(saved.id, file).catch(
					(error: unknown) => {
						uploadFailed =
							error instanceof Error ? error.message : "附件上传失败";
					},
				);
			await client.invalidateQueries(trpc.paymentRequests.pathFilter());
			if (uploadFailed)
				toast.error(
					`请款单 ${saved.requestNumber} 已保存，附件没有传上：${uploadFailed}。可在详情页重新上传`,
				);
			else
				toast.success(
					request ? "请款单已保存" : `已新建请款单 ${saved.requestNumber}`,
				);
			if (onSaved) onSaved();
			else
				router.push(url(`/payment-requests/${encodeURIComponent(saved.id)}`));
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "保存失败，请重试");
		}
	}

	const plainAmount = amount.replace(/,/g, "").trim();
	const checks = paymentRequestReadiness({
		payee,
		currency,
		amount,
		applyDate,
		contractCount: orders.length,
		hasPurchase: purchase !== null,
		hasAttachment: Boolean(file || request?.documents.length),
	});
	const RequiredStatusIcon = checks.required ? CircleCheck : Circle;

	return (
		<form
			id={formId}
			ref={formRef}
			className="flex min-w-0 flex-1 flex-col"
			onSubmit={(event) => {
				event.preventDefault();
				if (saving) return;
				const form = new FormData(event.currentTarget);
				startSaving(() => submit(form));
			}}
		>
			<FieldSet
				variant="editor"
				disabled={saving}
				className="mx-auto grid w-full min-w-0 max-w-[1120px] flex-1 content-start items-start gap-5 pb-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
			>
				<div className="flex min-w-0 flex-col gap-4">
					<Section
						title="付款信息"
						description="收款单位、货币与付款金额为必填"
					>
						<div className="grid min-w-0 gap-4 sm:grid-cols-3">
							<div className="min-w-0 sm:col-span-2">
								<FreeCombo
									label={<Label required>收款单位</Label>}
									name="payee"
									value={payee}
									required
									maxLength={300}
									onValueChange={(next) => {
										setPayee(next);
										setSupplierId(null);
									}}
									options={payeeOptions}
									showOnFocus
									onOpenChange={setPayeeOpen}
									loading={payeeQuery !== payeeKeyword || payees.isPending}
									emptyText={
										payees.isError ? "候选读取失败，仍可手填" : undefined
									}
									onPick={(option) => {
										const row = payeeRows.find(
											(item) =>
												`${item.kind}:${item.supplierId ?? item.label}` ===
												option.key,
										);
										setSupplierId(row?.supplierId ?? null);
									}}
									placeholder="搜索或手填收款单位"
									hint="支持搜索供应商、客户、物流和历史收款单位。"
								/>
							</div>
							<PurchaseSelect<PaymentRequestKind>
								label="请款类型"
								field
								value={kind}
								choices={(
									Object.keys(paymentRequestKindLabels) as PaymentRequestKind[]
								).map((value) => ({
									value,
									label: paymentRequestKindLabels[value],
								}))}
								onChange={setKind}
							/>
							<PurchaseSelect<string>
								label="货币 *"
								field
								value={currency}
								choices={currencyOptions.map((code) => ({
									value: code,
									label: currencyLabel(code),
								}))}
								onChange={setCurrency}
							/>
							<Field>
								<FieldLabel htmlFor={`${formId}-amount`}>
									<Label required>付款金额</Label>
								</FieldLabel>
								<Input
									id={`${formId}-amount`}
									name="amount"
									inputMode="decimal"
									placeholder="0.00"
									className="text-right font-mono tabular-nums"
									value={amount}
									onChange={(event) => setAmount(event.target.value)}
									required
									pattern={paymentAmountPattern.source}
									aria-describedby={
										purchase ? `${formId}-amount-help` : undefined
									}
								/>
								{purchase ? (
									<FieldDescription id={`${formId}-amount-help`}>
										同币种累计请款不能超过采购金额
									</FieldDescription>
								) : null}
							</Field>
							<DateField
								label="要求付款日期"
								name="dueDate"
								value={dueDate}
								onChange={setDueDate}
							/>
						</div>
						<Field>
							<FieldLabel htmlFor={`${formId}-reason`}>付款原因</FieldLabel>
							<Textarea
								id={`${formId}-reason`}
								name="reason"
								rows={2}
								maxLength={2000}
								defaultValue={request?.reason ?? ""}
							/>
						</Field>
					</Section>

					<Section
						title="关联合同"
						description="可关联多张已审核的销售合同"
						action={
							orders.length ? (
								<Badge variant="tag">已关联 {orders.length} 张</Badge>
							) : null
						}
					>
						<div className="flex min-w-0 flex-col gap-3">
							<Field>
								<FieldLabel htmlFor={`${formId}-sales`}>
									按合同号或客户名搜索
								</FieldLabel>
								<Input
									id={`${formId}-sales`}
									type="search"
									value={salesQuery}
									maxLength={200}
									onChange={(event) => setSalesQuery(event.target.value)}
									onKeyDown={(event) => {
										if (event.key === "Enter" && !event.nativeEvent.isComposing)
											event.preventDefault();
									}}
									placeholder="输入合同号（如 SC2605004）或客户名"
								/>
							</Field>
							<SelectedOrders
								rows={orders}
								onRemove={(id) =>
									setOrders((current) => current.filter((row) => row.id !== id))
								}
							/>
							{!salesKeyword ? (
								<Button
									type="button"
									size="sm"
									variant="outline"
									aria-expanded={browseContracts}
									onClick={() => setBrowseContracts((open) => !open)}
								>
									{browseContracts ? "收起可关联合同" : "浏览可关联合同"}
								</Button>
							) : null}
							{salesKeyword || browseContracts ? (
								<SalesResults
									rows={salesLookup.data?.salesOrders ?? []}
									loading={
										deferredSales !== salesKeyword || salesLookup.isPending
									}
									error={deferredSales === salesKeyword && salesLookup.isError}
									hasMore={salesLookup.data?.hasMoreSalesOrders ?? false}
									selected={orders}
									onToggle={(row) =>
										setOrders((current) =>
											current.some((item) => item.id === row.id)
												? current.filter((item) => item.id !== row.id)
												: current.length >= MAX_LINKED_CONTRACTS
													? current
													: [
															...current,
															{
																id: row.id,
																number: row.contractNumber,
																company: row.company.name,
																currency: row.currency,
																amount: row.totalAmount,
															},
														],
										)
									}
								/>
							) : null}
						</div>
						<details
							className="min-w-0 border-t pt-3"
							open={
								request?.purchaseOrder || request?.contractReference
									? true
									: undefined
							}
						>
							<summary className="cursor-pointer text-muted-foreground text-sm">
								采购单与其他事项
								<span className="ml-2">
									<Badge variant="outline">选填</Badge>
								</span>
							</summary>
							<div className="mt-3 grid min-w-0 gap-4 md:grid-cols-2">
								<FinanceLookup
									label="关联采购单"
									value={purchase}
									options={purchases}
									onSearch={setPurchaseQuery}
									loading={
										deferredPurchase !== purchaseKeyword ||
										purchaseLookup.isPending
									}
									error={
										deferredPurchase === purchaseKeyword &&
										purchaseLookup.isError
									}
									clearable
									placeholder="可不关联采购单"
									onChange={(next) => {
										const source = purchases.find(
											(row) => row.id === next?.id,
										)?.source;
										setPurchase(
											next && source
												? { ...next, currency: source.currency }
												: null,
										);
										if (source?.supplierId) {
											setSupplierId(source.supplierId);
											if (!payee.trim() && source.supplier?.name)
												setPayee(source.supplier.name);
										}
										if (source) setCurrency(source.currency);
									}}
								/>
								{purchase && purchase.currency !== currency && (
									<Field key={`${purchase.id}-${currency}`}>
										<FieldLabel htmlFor={`${formId}-purchase-amount`}>
											采购单抵扣金额（{purchase.currency}）
										</FieldLabel>
										<Input
											id={`${formId}-purchase-amount`}
											name="purchaseAmount"
											inputMode="decimal"
											required={currency !== "CNY"}
											placeholder={
												currency === "CNY"
													? "留空按采购单锁定汇率折算"
													: undefined
											}
											defaultValue={
												purchase.id === request?.purchaseOrder?.id &&
												currency === request.currency
													? (request.purchaseAmount ?? "")
													: ""
											}
										/>
									</Field>
								)}
								<Field>
									<FieldLabel htmlFor={`${formId}-contract-note`}>
										合同号或事项说明（选填）
									</FieldLabel>
									<Input
										id={`${formId}-contract-note`}
										name="contractReference"
										value={contractReference}
										onChange={(event) =>
											setContractReference(event.target.value)
										}
										maxLength={500}
										placeholder="例如快递费、使馆认证"
									/>
								</Field>
							</div>
						</details>
					</Section>

					<Section
						title="申请与审核"
						description="提交审批时会重新校验审核人资格"
					>
						<div className="grid min-w-0 gap-4 sm:grid-cols-2">
							{data?.canChangeOwner ? (
								<PurchaseSelect<string>
									label="申请人"
									field
									value={applicant}
									choices={ownerChoices}
									onChange={(next) => next && setOwnerId(next)}
								/>
							) : (
								<Field>
									<FieldLabel htmlFor={`${formId}-owner`}>申请人</FieldLabel>
									<Input
										id={`${formId}-owner`}
										value={
											ownerChoices.find((row) => row.value === applicant)
												?.label ?? ""
										}
										readOnly
										title="仅所有者或管理员可以修改申请人"
									/>
								</Field>
							)}
							<DateField
								label={<Label required>申请日期</Label>}
								name="applyDate"
								value={applyDate}
								onChange={setApplyDate}
								required
							/>
							<FreeCombo
								label="采购人"
								name="purchaserName"
								value={purchaser}
								maxLength={100}
								onValueChange={setPurchaserName}
								options={purchaserOptions}
								placeholder="可与申请人不同"
								emptyText="没有匹配的同事，可直接手写"
							/>
							<PurchaseSelect<string>
								label="审核人"
								field
								value={approverId}
								choices={approverChoices}
								onChange={(next) => next && setChosenApprover(next)}
							/>
						</div>
						<p className="text-muted-foreground text-xs">
							{data?.canChangeOwner
								? "申请人即这张请款单的负责人。"
								: "申请人默认是建单人，仅所有者或管理员可修改。"}
						</p>
					</Section>

					<Section title="备注与附件" description="更多附件可在详情页添加">
						<Field>
							<FieldLabel htmlFor={`${formId}-notes`}>备注</FieldLabel>
							<Textarea
								id={`${formId}-notes`}
								name="notes"
								rows={3}
								maxLength={5000}
								defaultValue={request?.notes ?? ""}
							/>
						</Field>
						<PaymentRequestAttachment
							file={file}
							onChange={setFile}
							disabled={saving}
						/>
					</Section>
				</div>

				<PaymentRequestSidebar
					request={request}
					amount={plainAmount}
					currency={currency}
					payee={payee.trim()}
					dueDate={dueDate}
					contractCount={orders.length}
					approverName={approverName}
					checks={checks}
				/>
			</FieldSet>
			<footer className="sticky -bottom-4 z-10 -mx-4 -mb-4 border-t bg-card px-4 py-3">
				<div className="mx-auto grid w-full max-w-[1120px] gap-2">
					{message ? <FinanceError message={message} /> : null}
					<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
						<p
							role="status"
							className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground text-xs"
						>
							<RequiredStatusIcon
								aria-hidden
								className={checks.required ? "size-4 text-primary" : "size-4"}
							/>
							<span>{checks.required ? "必填项已就绪" : "必填项待补齐"}</span>
							<span>· 已关联 {orders.length} 张合同</span>
							<span>· 未保存也可打印预览</span>
						</p>
						<div className="ml-auto flex flex-wrap justify-end gap-2">
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={saving}
								onClick={() => (onCancel ? onCancel() : router.back())}
							>
								取消
							</Button>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={saving}
								onClick={() => {
									const next = snapshot();
									if (!next.amount) {
										setMessage("请先填写「付款金额」再打印");
										return;
									}
									setMessage("");
									printing.print(next);
								}}
							>
								打印 / 预览
							</Button>
							<Button type="submit" size="sm" disabled={saving}>
								{saving ? "正在保存" : "保存请款单"}
							</Button>
						</div>
					</div>
				</div>
			</footer>
			<PaymentPrintSheet data={printing.data} />
		</form>
	);
}

function SelectedOrders({
	rows,
	onRemove,
}: {
	rows: SelectedOrder[];
	onRemove: (id: string) => void;
}) {
	if (!rows.length) return null;
	const totals = linkedContractTotals(rows);
	return (
		<div className="min-w-0 rounded-lg border border-primary/30 bg-primary/5">
			<div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-primary/20 px-3 py-2 font-medium text-sm">
				<span>已关联合同（{rows.length} 张）</span>
				<div className="flex flex-wrap items-baseline gap-x-2">
					<span>合同总额</span>
					{totals.map(({ currency, amount }) => (
						<span
							key={currency}
							className="break-all font-mono text-xs tabular-nums"
						>
							{money(amount, currency)}
						</span>
					))}
				</div>
			</div>
			<ul className="divide-y divide-primary/10">
				{rows.map((row) => (
					<li
						key={row.id}
						className="grid min-w-0 grid-cols-[6rem_minmax(0,1fr)_4.5rem] items-center gap-x-3 gap-y-1 px-3 py-1.5 text-sm sm:grid-cols-[6rem_minmax(0,1fr)_auto_4.5rem]"
					>
						<span className="break-all font-mono text-xs">{row.number}</span>
						<span className="col-span-2 min-w-0 truncate sm:col-span-1">
							{row.company}
						</span>
						<span className="col-span-2 break-all text-right font-mono text-xs tabular-nums sm:col-span-1">
							{money(row.amount, row.currency)}
						</span>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							className="justify-self-end"
							aria-label={`移除 ${row.number}`}
							onClick={() => onRemove(row.id)}
						>
							移除
						</Button>
					</li>
				))}
			</ul>
		</div>
	);
}

function SalesResults({
	rows,
	loading,
	error,
	hasMore,
	selected,
	onToggle,
}: {
	rows: SalesChoice[];
	loading: boolean;
	error: boolean;
	hasMore: boolean;
	selected: SelectedOrder[];
	onToggle: (row: SalesChoice) => void;
}) {
	if (error)
		return <p className="text-destructive text-sm">合同读取失败，请重试</p>;
	if (loading) return <p className="text-muted-foreground text-sm">搜索中…</p>;
	if (!rows.length)
		return (
			<p className="text-muted-foreground text-sm">
				没有匹配的合同，换个关键词试试
			</p>
		);
	return (
		<div className="min-w-0 rounded-lg border">
			<div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-muted-foreground text-xs">
				<span>{rows.length} 条结果</span>
				{hasMore ? (
					<span className="text-amber-700 dark:text-amber-400">
						只显示前 {rows.length} 条，可输入更具体的关键词
					</span>
				) : null}
				{selected.length >= MAX_LINKED_CONTRACTS ? (
					<span>最多可关联 {MAX_LINKED_CONTRACTS} 张合同</span>
				) : null}
			</div>
			<ul className="max-h-80 divide-y overflow-y-auto">
				{rows.map((row) => {
					const linked = selected.some((item) => item.id === row.id);
					return (
						<li
							key={row.id}
							className="grid min-w-0 grid-cols-[6rem_minmax(0,1fr)_4.5rem] items-center gap-x-3 gap-y-1 px-3 py-2 text-sm sm:grid-cols-[6rem_minmax(0,1fr)_auto_auto_4.5rem]"
						>
							<span className="break-all font-mono text-xs">
								{row.contractNumber}
							</span>
							<span className="col-span-2 min-w-0 truncate sm:col-span-1">
								{row.company.name}
							</span>
							<span className="text-muted-foreground text-xs tabular-nums">
								{row.orderDate ? (
									<time dateTime={row.orderDate}>{row.orderDate}</time>
								) : null}
							</span>
							<span className="break-all text-right font-mono text-xs tabular-nums">
								{money(row.totalAmount, row.currency)}
							</span>
							<Button
								type="button"
								size="xs"
								variant={linked ? "secondary" : "outline"}
								className="justify-self-end"
								aria-pressed={linked}
								aria-label={`${linked ? "取消关联" : "关联"} ${row.contractNumber}`}
								disabled={!linked && selected.length >= MAX_LINKED_CONTRACTS}
								onClick={() => onToggle(row)}
							>
								{linked ? "✓ 已关联" : "＋ 关联"}
							</Button>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
