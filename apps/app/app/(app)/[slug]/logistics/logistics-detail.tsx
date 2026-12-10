"use client";

import {
	logisticsKindLabel,
	partnerDocumentLabel,
} from "@crm/db/partner-field-options";
import { PartnerBankNumber } from "@/components/partner-bank-number";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Card, CardHeader, CardTitle } from "@crm/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FumengTradeAttachments } from "@/components/crm/fumeng-trade-attachments";
import { useLanguage } from "@/lib/i18n";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	LoadingShipping,
	ShippingAccessNotice,
	ShippingError,
	useShippingAccess,
	useShippingCopy,
} from "../shipments/shipping-ui";
import { LogisticsEditor } from "./logistics-editor";

type Logistics = RouterOutputs["shipments"]["logisticsDetail"];
const profileFields = [
	"shortName",
	"englishName",
	"kind",
	"contactPerson",
	"phone",
	"email",
	"fax",
	"website",
	"countryCode",
	"province",
	"city",
	"postcode",
	"taxNumber",
	"address",
	"advantages",
	"settlementCurrency",
	"notes",
] as const;

export function LogisticsDetail({ id }: { id: string }) {
	const copy = useShippingCopy();
	const access = useShippingAccess("logistics");
	const trpc = useTRPC();
	const details = useQuery({
		...trpc.shipments.logisticsDetail.queryOptions({ id }),
		enabled: access.read,
	});
	const [editing, setEditing] = useState(false);
	const [deleting, setDeleting] = useState(false);
	if (!access.read) return <ShippingAccessNotice access={access} />;
	if (details.isError)
		return (
			<ShippingError message={details.error.message} retry={details.refetch} />
		);
	if (details.isPending) return <LoadingShipping />;

	const company = details.data;
	const historical = Boolean(company.legacySource);
	if (editing && company.canUpdate && !historical) {
		return (
			<LogisticsEditor
				company={company}
				onCancel={() => setEditing(false)}
				onSaved={() => setEditing(false)}
			/>
		);
	}
	return (
		<div className="flex min-w-0 flex-col gap-4">
			<Card variant="workspace">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						<h2 className="break-words font-semibold text-base">
							{company.name}
						</h2>
						<Badge variant={historical ? "outline" : "secondary"}>
							{copy(
								historical
									? "historicalReadOnly"
									: company.active
										? "active"
										: "inactive",
							)}
						</Badge>
					</div>
					{historical ? null : (
						<div className="flex flex-wrap gap-2">
							{company.canUpdate ? (
								<Button variant="outline" onClick={() => setEditing(true)}>
									{copy("edit")}
								</Button>
							) : null}
							{company.canDelete ? (
								<Button variant="outline" onClick={() => setDeleting(true)}>
									{copy("deleteLogistics")}
								</Button>
							) : null}
						</div>
					)}
				</div>
				<dl className="grid min-w-0 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
					<div className="min-w-0">
						<dt className="text-muted-foreground text-xs">{copy("code")}</dt>
						<dd className="break-words text-sm">
							{company.legacyNumber ?? company.code}
						</dd>
					</div>
					<div className="min-w-0">
						<dt className="text-muted-foreground text-xs">创建人</dt>
						<dd className="break-words text-sm">
							{company.createdBy?.name || "—"}
						</dd>
					</div>
					{profileFields
						.filter((key) => company[key])
						.map((key) => (
							<div key={key} className="min-w-0">
								<dt className="text-muted-foreground text-xs">{copy(key)}</dt>
								<dd className="break-words whitespace-pre-line text-sm">
									{key === "kind"
										? logisticsKindLabel(company.kind ?? "")
										: company[key]}
								</dd>
							</div>
						))}
				</dl>
			</Card>
			<HistoricalLogisticsInfo company={company} />
			{historical ? (
				<FumengTradeAttachments parent="logistics" id={company.id} />
			) : null}
			{deleting && company.canDelete && !historical ? (
				<DeleteLogistics company={company} close={() => setDeleting(false)} />
			) : null}
		</div>
	);
}

function HistoricalLogisticsInfo({ company }: { company: Logistics }) {
	const client = useTRPCClient();
	const copy = useShippingCopy();
	return (
		<>
			{!!company.documents.length && (
				<Card variant="workspace">
					<CardTitle>
						<h2>附件</h2>
					</CardTitle>
					{company.documents.map((doc) => (
						<p key={doc.id}>
							{partnerDocumentLabel(doc.documentType)} ·{" "}
							<a
								href={"/api/partner-attachments/" + encodeURIComponent(doc.id)}
								download
							>
								{doc.name}
							</a>
						</p>
					))}
				</Card>
			)}
			{company.contacts.length ? (
				<Card variant="workspace">
					<CardHeader>
						<CardTitle>
							<h2>{copy("logisticsContacts")}</h2>
						</CardTitle>
					</CardHeader>
					<SimpleTable
						variant="list"
						columns={(
							[
								"contactPerson",
								"position",
								"department",
								"phone",
								"mobile",
								"email",
								"notes",
							] as const
						).map((key) => ({ header: copy(key) }))}
					>
						{company.contacts.map((contact) => (
							<SimpleTableRow key={contact.id}>
								<TableCell>{contact.name}</TableCell>
								<TableCell>{contact.position ?? "—"}</TableCell>
								<TableCell>{contact.department ?? "—"}</TableCell>
								<TableCell>
									{[contact.phone, contact.phone2]
										.filter(Boolean)
										.join(" / ") || "—"}
								</TableCell>
								<TableCell>{contact.mobile ?? "—"}</TableCell>
								<TableCell>{contact.email ?? "—"}</TableCell>
								<TableCell>{contact.notes ?? "—"}</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				</Card>
			) : null}
			{company.bankAccounts.length ? (
				<Card variant="workspace">
					<CardHeader>
						<CardTitle>
							<h2>{copy("bankAccounts")}</h2>
						</CardTitle>
					</CardHeader>
					<SimpleTable
						variant="list"
						columns={(
							[
								"bankName",
								"accountName",
								"accountNumber",
								"bankBranch",
								"swiftCode",
								"bankCurrency",
							] as const
						).map((key) => ({ header: copy(key) }))}
					>
						{company.bankAccounts.map((account) => (
							<SimpleTableRow key={account.id}>
								<TableCell>{account.bankName ?? "—"}</TableCell>
								<TableCell>{account.accountName ?? "—"}</TableCell>
								<TableCell>
									<PartnerBankNumber
										masked={account.maskedAccountNo ?? "—"}
										canReveal={company.canRevealBankNumber}
										reveal={async () =>
											(
												await client.shipments.logisticsBankNumber.query({
													logisticsCompanyId: company.id,
													id: account.id,
												})
											).number
										}
									/>
								</TableCell>
								<TableCell>{account.branch ?? "—"}</TableCell>
								<TableCell>{account.swiftCode ?? "—"}</TableCell>
								<TableCell>{account.currency ?? "—"}</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				</Card>
			) : null}
		</>
	);
}

function DeleteLogistics({
	company,
	close,
}: {
	company: Logistics;
	close: () => void;
}) {
	const copy = useShippingCopy();
	const { t } = useLanguage();
	const router = useRouter();
	const url = useWorkspaceUrl();
	const trpc = useTRPC();
	const client = useQueryClient();
	const remove = useMutation(trpc.shipments.logisticsDelete.mutationOptions());
	const [version] = useState(company.version);
	async function confirm() {
		if (remove.isPending) return;
		try {
			const result = await remove.mutateAsync({ id: company.id, version });
			if ("reviewPending" in result) toast.success("已提交档案审核");
			await client.invalidateQueries(trpc.partnerReviews.list.queryFilter());
			await Promise.all([
				client.invalidateQueries(trpc.shipments.logisticsList.queryFilter()),
				client.invalidateQueries(trpc.shipments.options.queryFilter()),
			]);
			router.replace(url("/logistics"));
		} catch {
			await client.invalidateQueries(
				trpc.shipments.logisticsDetail.queryFilter({ id: company.id }),
			);
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !remove.isPending) close();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{copy("deleteLogistics")}</DialogTitle>
					<DialogDescription>{copy("deleteHint")}</DialogDescription>
				</DialogHeader>
				{remove.error ? <ShippingError message={remove.error.message} /> : null}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						onClick={close}
						disabled={remove.isPending}
					>
						{t("common.cancel")}
					</Button>
					<Button
						type="button"
						variant="destructive"
						onClick={() => void confirm()}
						disabled={remove.isPending}
					>
						{copy(remove.isPending ? "saving" : "deleteLogistics")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
