"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { FormField, FormFieldLabel } from "@crm/ui/components/form-layout";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import { Spinner } from "@crm/ui/components/spinner";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { CreateOrderForm } from "@/components/crm/create-order-form";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function CreateOrderWorkspace({
	initialOrderDate,
}: {
	initialOrderDate: string;
}) {
	const { t } = useLanguage();
	const { can, pending, permission, retry } = useAccess();
	const workspaceUrl = useWorkspaceUrl();
	const ordersUrl = workspaceUrl("/orders");
	if (pending) {
		return (
			<div role="status" className="flex items-center gap-2">
				<Spinner />
				{t("common.loading")}
			</div>
		);
	}
	if (!can("company", "read") || !can("company", "update")) {
		return (
			<div className="flex flex-col items-start gap-3">
				<Alert>
					<AlertDescription>
						{t(
							permission ? "order.createForbidden" : "order.createAccessError",
						)}
					</AlertDescription>
				</Alert>
				<div className="flex flex-wrap gap-2">
					<Button asChild variant="outline">
						<Link href={ordersUrl}>{t("order.backToList")}</Link>
					</Button>
					{permission ? null : (
						<Button
							type="button"
							variant="outline"
							onClick={() => void retry()}
						>
							{t("common.retry")}
						</Button>
					)}
				</div>
			</div>
		);
	}
	return (
		<OrderDraft ordersUrl={ordersUrl} initialOrderDate={initialOrderDate} />
	);
}

function OrderDraft({
	ordersUrl,
	initialOrderDate,
}: {
	ordersUrl: string;
	initialOrderDate: string;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const router = useRouter();
	const [company, setCompany] = useState<{ id: string; name: string } | null>(
		null,
	);
	const [search, setSearch] = useState("");
	const deferredSearch = useDeferredValue(search);
	const companies = useQuery(
		trpc.companies.options.queryOptions({ q: deferredSearch }),
	);
	const options = search === deferredSearch ? (companies.data ?? []) : [];

	return (
		<CreateOrderForm
			presentation="page"
			initialOrderDate={initialOrderDate}
			companyId={company?.id}
			onCancel={() => router.push(ordersUrl)}
			onCreated={() => router.replace(ordersUrl)}
			customerField={(pending) => (
				<FormField>
					<FormFieldLabel htmlFor="order-customer" required>
						{t("deal.customer")}
					</FormFieldLabel>
					<SearchableSelect
						id="order-customer"
						label={t("deal.customer")}
						placeholder={t("deal.chooseCustomer")}
						searchLabel={t("order.searchCustomers")}
						emptyLabel={
							companies.error?.message ??
							(companies.isFetching
								? t("common.loading")
								: t("order.noMatchingCustomers"))
						}
						value={company?.id ?? ""}
						selectedLabel={company?.name}
						onSearchChange={setSearch}
						disabled={pending}
						options={options.map(({ id, name }) => ({
							value: id,
							label: name,
						}))}
						onValueChange={(id) => {
							const selected = options.find((option) => option.id === id);
							if (selected) setCompany(selected);
						}}
					/>
				</FormField>
			)}
		/>
	);
}
