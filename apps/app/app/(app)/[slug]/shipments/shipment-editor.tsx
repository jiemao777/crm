"use client";

import { Button } from "@crm/ui/components/button";
import { Card, CardHeader, CardTitle } from "@crm/ui/components/card";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { ListEmpty, ListToolbar } from "@crm/ui/components/list-workspace";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type FormEvent, useDeferredValue, useId, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { shipmentMethods } from "./shipping-copy";
import {
	formText,
	LoadingShipping,
	ShippingAccessNotice,
	ShippingError,
	ShippingField,
	ShippingSearch,
	ShippingSelect,
	shipmentDateKey,
	useShippingAccess,
	useShippingCopy,
} from "./shipping-ui";

type Shipment = RouterOutputs["shipments"]["detail"];
type Choices = RouterOutputs["shipments"]["options"]["items"];
type SaveInput = RouterInputs["shipments"]["save"];
type ShipmentType = keyof typeof shipmentMethods;
type SelectedLine = {
	id: string;
	orderNumber: string;
	productName: string;
	specification: string | null;
	unit: string | null;
	companyId: string;
	companyName: string;
	remainingQuantity?: string;
	quantity: string;
	cartonCount?: number | null;
	unitsPerCarton?: string | null;
	netWeight?: string | null;
	grossWeight?: string | null;
	volume?: string | null;
	hsCode?: string | null;
	notes?: string | null;
};

const textFields = [
	["portOfLoading", 200],
	["portOfDischarge", 200],
	["trackingNo", 120],
	["containerNo", 120],
	["bookingNo", 120],
	["vessel", 160],
	["voyage", 120],
	["carrier", 200],
	["billOfLadingNo", 120],
	["customsDeclarationNo", 120],
] as const;

function today() {
	const now = new Date();
	return [
		now.getFullYear(),
		String(now.getMonth() + 1).padStart(2, "0"),
		String(now.getDate()).padStart(2, "0"),
	].join("-");
}

function quantityValue(text: string | null) {
	if (!text || !/^\d{1,14}(?:\.\d{1,4})?$/.test(text)) return null;
	const [whole = "", fraction = ""] = text.split(".");
	return BigInt(whole + fraction.padEnd(4, "0"));
}

function draftLines(shipment?: Shipment): SelectedLine[] {
	if (!shipment?.company) return [];
	return shipment.items.flatMap((item) =>
		item.salesOrderItemId
			? [
					{
						id: item.salesOrderItemId,
						orderNumber: item.orderNumber ?? "—",
						productName: item.productName,
						specification: item.specification,
						unit: item.unit,
						companyId: shipment.company.id,
						companyName: shipment.company.name,
						quantity: item.quantity,
						cartonCount: item.cartonCount,
						unitsPerCarton: item.unitsPerCarton,
						netWeight: item.netWeight,
						grossWeight: item.grossWeight,
						volume: item.volume,
						hsCode: item.hsCode,
						notes: item.notes,
					},
				]
			: [],
	);
}

export function ShipmentEditor({
	shipment: source,
	orderId,
	onCancel,
	onSaved,
}: {
	shipment?: Shipment;
	orderId?: string;
	onCancel: () => void;
	onSaved: (id: string) => void;
}) {
	const copy = useShippingCopy();
	const trpc = useTRPC();
	const client = useQueryClient();
	const methodId = useId();
	const logisticsId = useId();
	const [shipment] = useState(source);
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [carrierSearch, setCarrierSearch] = useState("");
	const [logistics, setLogistics] = useState(
		shipment?.logisticsCompany?.id ?? "",
	);
	const [logisticsLabel, setLogisticsLabel] = useState(
		shipment?.logisticsCompany?.name,
	);
	const [shipmentType, setType] = useState<ShipmentType>(
		shipment?.shipmentType ?? "SEA",
	);
	const [selected, setSelected] = useState(() => draftLines(shipment));
	const [error, setError] = useState<string>();
	const logisticsQuery = useDeferredValue(carrierSearch);
	const options = useQuery(
		trpc.shipments.options.queryOptions({
			q: q || undefined,
			orderId,
			page,
			pageSize: 30,
			shipmentId: shipment?.id,
			logisticsQuery: logisticsQuery || undefined,
		}),
	);
	const save = useMutation(trpc.shipments.save.mutationOptions());
	const selectedCompany = selected[0];
	const items = options.data?.items ?? [];

	function addLine(line: Choices[number]) {
		setError(undefined);
		setSelected((current) => {
			if (
				current.some((item) => item.id === line.id) ||
				(current[0] && current[0].companyId !== line.companyId)
			)
				return current;
			return [...current, { ...line, quantity: "" }];
		});
	}

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (save.isPending || selected.length === 0) return;
		setError(undefined);
		const form = new FormData(event.currentTarget);
		const draft: SaveInput["items"] = [];
		for (const line of selected) {
			const value = (key: string) => formText(form, `${line.id}:${key}`);
			const quantity = quantityValue(value("quantity"));
			const max = quantityValue(
				items.find((item) => item.id === line.id)?.remainingQuantity ??
					line.remainingQuantity ??
					null,
			);
			if (
				quantity == null ||
				quantity <= BigInt(0) ||
				(max != null && quantity > max)
			) {
				setError(copy("invalidQuantity"));
				return;
			}
			const cartons = value("cartonCount");
			draft.push({
				salesOrderItemId: line.id,
				quantity: value("quantity") ?? "",
				cartonCount: cartons == null ? null : Number(cartons),
				unitsPerCarton: value("unitsPerCarton"),
				netWeight: value("netWeight"),
				grossWeight: value("grossWeight"),
				volume: value("volume"),
				hsCode: value("hsCode"),
				notes: value("notes"),
			});
		}
		try {
			const saved = await save.mutateAsync({
				id: shipment?.id,
				version: shipment?.version,
				shipmentDate: formText(form, "date") ?? "",
				shipmentType,
				logisticsCompanyId: logistics || null,
				etd: formText(form, "etd"),
				eta: formText(form, "eta"),
				portOfLoading: formText(form, "portOfLoading"),
				portOfDischarge: formText(form, "portOfDischarge"),
				trackingNo: formText(form, "trackingNo"),
				containerNo: formText(form, "containerNo"),
				bookingNo: formText(form, "bookingNo"),
				vessel: formText(form, "vessel"),
				voyage: formText(form, "voyage"),
				carrier: formText(form, "carrier"),
				billOfLadingNo: formText(form, "billOfLadingNo"),
				customsDeclarationNo: formText(form, "customsDeclarationNo"),
				notes: formText(form, "notes"),
				items: draft,
			});
			await Promise.all([
				client.invalidateQueries(trpc.shipments.list.queryFilter()),
				client.invalidateQueries(trpc.shipments.options.queryFilter()),
				client.invalidateQueries(
					trpc.shipments.detail.queryFilter({ id: saved.id }),
				),
			]);
			onSaved(saved.id);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
			void options.refetch();
		}
	}

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<Card variant="workspace">
				<CardHeader>
					<CardTitle>
						<h2>{copy("eligibleLines")}</h2>
					</CardTitle>
				</CardHeader>
				<p className="text-muted-foreground text-sm">{copy("eligibleRule")}</p>
				<ListToolbar>
					<ShippingSearch
						label={copy("searchOrders")}
						onSearch={(value) => {
							setQ(value);
							setPage(1);
						}}
					/>
					{selectedCompany ? (
						<p className="text-muted-foreground text-sm">
							{copy("company")} · {selectedCompany.companyName}
						</p>
					) : null}
				</ListToolbar>
				{options.isError ? (
					<ShippingError
						message={options.error.message}
						retry={options.refetch}
					/>
				) : options.isPending ? (
					<LoadingShipping />
				) : items.length ? (
					<SimpleTable
						variant="list"
						columns={[
							{ header: copy("orderNumber") },
							{ header: copy("company") },
							{ header: copy("productName") },
							{ header: copy("ordered") },
							{ header: copy("remaining") },
							{ srLabel: copy("addLine") },
						]}
					>
						{items.map((line) => {
							const added = selected.some(({ id }) => id === line.id);
							const differentCompany =
								selectedCompany && selectedCompany.companyId !== line.companyId;
							return (
								<SimpleTableRow key={line.id}>
									<TableCell>{line.orderNumber}</TableCell>
									<TableCell>{line.companyName}</TableCell>
									<TableCell>{line.productName}</TableCell>
									<TableCell>
										{[line.orderedQuantity, line.unit]
											.filter(Boolean)
											.join(" ")}
									</TableCell>
									<TableCell>
										{[line.remainingQuantity, line.unit]
											.filter(Boolean)
											.join(" ")}
									</TableCell>
									<TableCell>
										<Button
											type="button"
											variant="outline"
											size="sm"
											disabled={
												save.isPending || added || Boolean(differentCompany)
											}
											aria-label={`${copy(added ? "added" : "addLine")} · ${line.orderNumber} · ${line.productName}`}
											onClick={() => addLine(line)}
										>
											{copy(added ? "added" : "addLine")}
										</Button>
									</TableCell>
								</SimpleTableRow>
							);
						})}
					</SimpleTable>
				) : (
					<ListEmpty title={copy("noEligible")} />
				)}
				{selectedCompany ? (
					<p className="text-muted-foreground text-sm">{copy("sameCompany")}</p>
				) : null}
				{page > 1 || options.data?.hasMoreItems ? (
					<div className="flex items-center gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={page === 1 || options.isFetching}
							onClick={() => setPage(page - 1)}
						>
							{copy("previous")}
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={!options.data?.hasMoreItems || options.isFetching}
							onClick={() => setPage(page + 1)}
						>
							{copy("next")}
						</Button>
					</div>
				) : null}
			</Card>
			<Card variant="workspace">
				<form className="flex flex-col gap-4" onSubmit={onSubmit}>
					<CardHeader>
						<CardTitle>
							<h2>{copy(shipment ? "editShipment" : "createShipment")}</h2>
						</CardTitle>
					</CardHeader>
					<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
						<ShippingField
							name="date"
							label={copy("shipmentDate")}
							type="date"
							defaultValue={shipmentDateKey(shipment?.shipmentDate) || today()}
							required
						/>
						<Field>
							<FieldLabel htmlFor={methodId}>{copy("shipmentType")}</FieldLabel>
							<ShippingSelect
								id={methodId}
								label={copy("shipmentType")}
								value={shipmentType}
								choices={(Object.keys(shipmentMethods) as ShipmentType[]).map(
									(value) => ({ value, label: copy(shipmentMethods[value]) }),
								)}
								onChange={setType}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={logisticsId}>{copy("logistics")}</FieldLabel>
							<SearchableSelect
								id={logisticsId}
								label={copy("logistics")}
								value={logistics || "none"}
								options={[
									{ value: "none", label: copy("noCarrier") },
									...(options.data?.logisticsCompanies ?? []).map(
										({ id, name, code }) => ({
											value: id,
											label: code ? `${name} · ${code}` : name,
										}),
									),
								]}
								selectedLabel={logisticsLabel}
								onValueChange={(value) => {
									setLogistics(value === "none" ? "" : value);
									setLogisticsLabel(
										options.data?.logisticsCompanies.find(
											({ id }) => id === value,
										)?.name,
									);
								}}
								onSearchChange={setCarrierSearch}
								searchLabel={copy("searchCarrier")}
								placeholder={copy("noCarrier")}
								emptyLabel={copy("noLogistics")}
							/>
						</Field>
						<ShippingField
							name="etd"
							label={copy("etd")}
							type="date"
							defaultValue={shipmentDateKey(shipment?.etd)}
						/>
						<ShippingField
							name="eta"
							label={copy("eta")}
							type="date"
							defaultValue={shipmentDateKey(shipment?.eta)}
						/>
						{textFields.map(([key, limit]) => (
							<ShippingField
								key={key}
								name={key}
								label={copy(key)}
								defaultValue={shipment?.[key] ?? ""}
								maxLength={limit}
							/>
						))}
					</div>
					<ShippingField
						name="notes"
						label={copy("notes")}
						defaultValue={shipment?.notes ?? ""}
						maxLength={4000}
						multiline
					/>
					<CardHeader>
						<CardTitle>
							<h2>{copy("selectedLines")}</h2>
						</CardTitle>
					</CardHeader>
					{selected.length ? (
						selected.map((line) => {
							const remaining =
								items.find(({ id }) => id === line.id)?.remainingQuantity ??
								line.remainingQuantity;
							const itemField = (key: string) => `${line.id}:${key}`;
							return (
								<fieldset
									key={line.id}
									className="flex min-w-0 flex-col gap-3 border-t pt-3"
								>
									<legend className="break-words font-medium text-sm">
										{line.orderNumber} · {line.productName}
									</legend>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<p className="text-muted-foreground text-sm">
											{[
												line.specification,
												remaining ? `${copy("remaining")} ${remaining}` : null,
												line.unit,
											]
												.filter(Boolean)
												.join(" · ")}
										</p>
										<Button
											type="button"
											variant="outline"
											size="sm"
											aria-label={`${copy("removeLine")} · ${line.orderNumber} · ${line.productName}`}
											disabled={save.isPending}
											onClick={() =>
												setSelected((current) =>
													current.filter(({ id }) => id !== line.id),
												)
											}
										>
											{copy("removeLine")}
										</Button>
									</div>
									<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
										<ShippingField
											name={itemField("quantity")}
											label={copy("quantity")}
											defaultValue={line.quantity}
											inputMode="decimal"
											required
										/>
										<ShippingField
											name={itemField("cartonCount")}
											label={copy("cartonCount")}
											type="number"
											min={0}
											max={2_147_483_647}
											step={1}
											defaultValue={line.cartonCount ?? ""}
										/>
										<ShippingField
											name={itemField("unitsPerCarton")}
											label={copy("unitsPerCarton")}
											inputMode="decimal"
											defaultValue={line.unitsPerCarton ?? ""}
										/>
										<ShippingField
											name={itemField("netWeight")}
											label={copy("netWeight")}
											inputMode="decimal"
											defaultValue={line.netWeight ?? ""}
										/>
										<ShippingField
											name={itemField("grossWeight")}
											label={copy("grossWeight")}
											inputMode="decimal"
											defaultValue={line.grossWeight ?? ""}
										/>
										<ShippingField
											name={itemField("volume")}
											label={copy("volume")}
											inputMode="decimal"
											defaultValue={line.volume ?? ""}
										/>
										<ShippingField
											name={itemField("hsCode")}
											label={copy("hsCode")}
											defaultValue={line.hsCode ?? ""}
											maxLength={32}
										/>
										<ShippingField
											name={itemField("notes")}
											label={copy("notes")}
											defaultValue={line.notes ?? ""}
											maxLength={2000}
										/>
									</div>
								</fieldset>
							);
						})
					) : (
						<ListEmpty title={copy("noLines")} />
					)}
					<p className="text-muted-foreground text-sm">{copy("reserveRule")}</p>
					{error ? <ShippingError message={error} /> : null}
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={onCancel}
							disabled={save.isPending}
						>
							{copy("cancelForm")}
						</Button>
						<Button
							type="submit"
							disabled={
								save.isPending ||
								selected.length === 0 ||
								(!shipment && !options.data?.canCreate)
							}
						>
							{copy(
								save.isPending ? "saving" : shipment ? "save" : "saveDraft",
							)}
						</Button>
					</div>
				</form>
			</Card>
		</div>
	);
}

export function CreateShipment({ orderId }: { orderId?: string }) {
	const access = useShippingAccess("shipment");
	const router = useRouter();
	const url = useWorkspaceUrl();
	if (!access.read || !access.create)
		return <ShippingAccessNotice access={access} />;
	return (
		<ShipmentEditor
			orderId={orderId}
			onCancel={() => router.push(url("/shipments"))}
			onSaved={(id) =>
				router.replace(url(`/shipments/${encodeURIComponent(id)}`))
			}
		/>
	);
}
