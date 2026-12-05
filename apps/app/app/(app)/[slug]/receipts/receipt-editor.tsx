"use client";

import { Button } from "@crm/ui/components/button";
import { Card, CardHeader, CardTitle } from "@crm/ui/components/card";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useDeferredValue, useId, useRef, useState } from "react";
import { toast } from "sonner";
import {
	FinanceAccessNotice,
	FinanceError,
	FinanceLookup,
	type LookupOption,
	today,
	useFinanceAccess,
} from "@/components/finance/finance-ui";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { PurchaseInput, PurchaseSelect } from "../purchase-orders/purchase-ui";
import {
	type AllocationDraft,
	allocationRows,
	ReceiptAllocationTable,
} from "./receipt-allocations";

export function ReceiptEditor({ sampleId }: { sampleId?: string } = {}) {
	const trpc = useTRPC();
	const access = useFinanceAccess();
	const client = useQueryClient();
	const router = useRouter();
	const url = useWorkspaceUrl();
	const formId = useId();
	const create = useMutation(trpc.receipts.create.mutationOptions());
	const [selectedCompany, setCompany] = useState<LookupOption | null>(null);
	const [companyQuery, setCompanyQuery] = useState("");
	const [account, setAccount] = useState("");
	const [selectedCurrency, setCurrency] = useState("CNY");
	const requestKey = useRef<string | null>(null);
	const [draft, setDraft] = useState<AllocationDraft>({});
	const [message, setMessage] = useState("");
	const options = useQuery({
		...trpc.receipts.options.queryOptions({
			companyQuery: useDeferredValue(companyQuery.trim()).slice(0, 100),
		}),
		enabled: access.receiptCreate && access.customerRead,
	});
	const sample = useQuery({
		...trpc.receipts.sampleFeeDetail.queryOptions({ sampleId: sampleId ?? "" }),
		enabled: Boolean(sampleId) && access.receiptCreate && access.customerRead,
	});
	const company =
		sampleId && sample.data
			? { id: sample.data.companyId, label: sample.data.companyName }
			: selectedCompany;
	const currency = sample.data?.feeCurrency ?? selectedCurrency;
	if (!access.receiptCreate || !access.customerRead)
		return (
			<FinanceAccessNotice
				access={access}
				needsCustomers={access.receiptCreate}
			/>
		);
	if (sampleId && sample.isPending)
		return <p role="status">正在读取样品信息</p>;
	if (sampleId && sample.isError)
		return (
			<FinanceError message={sample.error.message} retry={sample.refetch} />
		);
	if (sampleId && (!sample.data?.canManageReceipts || !sample.data.feeCurrency))
		return (
			<FinanceError message="该样品不能登记收款，请检查样品状态、费用币种和权限" />
		);

	async function submit(form: FormData) {
		setMessage("");
		if (!company || !account) {
			setMessage("请选择客户和入账账户");
			return;
		}
		const field = (name: string) => String(form.get(name) ?? "").trim();
		try {
			if (sampleId) requestKey.current ??= crypto.randomUUID();
			const saved = await create.mutateAsync({
				companyId: company.id,
				receiptDate: field("receiptDate"),
				currency,
				amount: field("amount"),
				fundAccountId: account,
				method: field("method") || null,
				bankReference: field("bankReference") || null,
				notes: field("notes") || null,
				...(sampleId && requestKey.current
					? { sampleId, requestKey: requestKey.current }
					: {}),
				allocations: sampleId ? [] : allocationRows(draft, currency),
			});
			await Promise.all([
				client.invalidateQueries(trpc.receipts.pathFilter()),
				client.invalidateQueries(trpc.finance.pathFilter()),
				client.invalidateQueries(trpc.deals.pathFilter()),
				client.invalidateQueries(trpc.dashboard.pathFilter()),
			]);
			toast.success(`已登记收款单 ${saved.receiptNumber}`);
			router.push(url(`/receipts/${encodeURIComponent(saved.id)}`));
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "保存失败，请重试");
		}
	}

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<Card variant="workspace">
				<form
					id={formId}
					onSubmit={(event) => {
						event.preventDefault();
						if (!create.isPending)
							void submit(new FormData(event.currentTarget));
					}}
				>
					<fieldset
						disabled={create.isPending}
						className="grid min-w-0 gap-4 md:grid-cols-2"
					>
						{sampleId ? (
							<PurchaseInput
								label="客户 / 样品"
								readOnly
								value={`${company?.label ?? ""} / ${sample.data?.label ?? ""}`}
							/>
						) : (
							<FinanceLookup
								label="客户"
								value={company}
								options={(options.data?.companies ?? []).map((row) => ({
									id: row.id,
									label: row.name,
								}))}
								onSearch={setCompanyQuery}
								loading={options.isPending}
								error={options.isError}
								onChange={(next) => {
									setCompany(next);
									setDraft({});
								}}
							/>
						)}
						<PurchaseSelect<string>
							label="入账账户"
							field
							placeholder="请选择入账账户"
							value={account}
							choices={(options.data?.fundAccounts ?? []).map((row) => ({
								value: row.id,
								label: row.name,
							}))}
							onChange={setAccount}
						/>
						<PurchaseInput
							name="receiptDate"
							type="date"
							label="到账日期"
							defaultValue={today()}
							required
						/>
						<PurchaseInput
							name="currency"
							label="实收币种"
							defaultValue={currency}
							readOnly={Boolean(sampleId)}
							maxLength={3}
							required
							onBlur={(event) => {
								setCurrency(
									event.currentTarget.value.trim().toUpperCase() || "CNY",
								);
								setDraft({});
							}}
						/>
						<PurchaseInput
							name="amount"
							label="实收金额"
							inputMode="decimal"
							required
							pattern="^\d{1,12}(\.\d{1,2})?$"
						/>
						<PurchaseInput name="method" label="收款方式" maxLength={100} />
						<PurchaseInput
							name="bankReference"
							label="银行流水号"
							maxLength={200}
						/>
						<PurchaseInput
							name="notes"
							label="备注"
							multiline
							maxLength={2000}
						/>
					</fieldset>
				</form>
			</Card>
			{!sampleId && (
				<Card variant="workspace">
					<CardHeader>
						<CardTitle>核销到订单</CardTitle>
					</CardHeader>
					<p className="text-muted-foreground text-sm">
						核销金额按订单币种填写；收款币种与订单不同时，另填这张订单分摊的实收金额。未核销的余额可以稍后在收款单中继续核销。
					</p>
					{company ? (
						<ReceiptAllocationTable
							companyId={company.id}
							currency={currency}
							draft={draft}
							onChange={setDraft}
							disabled={create.isPending}
						/>
					) : (
						<p className="text-muted-foreground text-sm">先选择客户</p>
					)}
				</Card>
			)}
			{message ? <FinanceError message={message} /> : null}
			<div className="flex flex-wrap justify-end gap-2">
				<Button type="submit" form={formId} disabled={create.isPending}>
					{create.isPending ? "正在保存" : "登记收款"}
				</Button>
			</div>
		</div>
	);
}
