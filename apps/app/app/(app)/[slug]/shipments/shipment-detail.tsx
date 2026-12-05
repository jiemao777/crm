"use client";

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
import { ListEmpty } from "@crm/ui/components/list-workspace";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, type ReactNode, useState } from "react";
import { OrderDocumentGenerate } from "@/components/crm/order-document-generate";
import { OrderDocuments } from "@/components/crm/order-documents";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { ShipmentEditor } from "./shipment-editor";
import { type ShippingKey, shipmentActions } from "./shipping-copy";
import {
	formText,
	LoadingShipping,
	ShipmentMethod,
	ShipmentStatus,
	ShippingAccessNotice,
	ShippingError,
	ShippingField,
	shipmentDateKey,
	useShippingAccess,
	useShippingCopy,
} from "./shipping-ui";

type Shipment = RouterOutputs["shipments"]["detail"];
type Action = (typeof shipmentActions)[number];

export function ShipmentDetail({ id }: { id: string }) {
	const copy = useShippingCopy();
	const access = useShippingAccess("shipment");
	const trpc = useTRPC();
	const detail = useQuery({
		...trpc.shipments.detail.queryOptions({ id }),
		enabled: access.read,
	});
	const [editing, setEditing] = useState(false);
	const [action, setAction] = useState<Action>();
	if (!access.read) return <ShippingAccessNotice access={access} />;
	if (detail.isError)
		return (
			<ShippingError message={detail.error.message} retry={detail.refetch} />
		);
	if (detail.isPending) return <LoadingShipping />;

	const shipment = detail.data;
	const current = !shipment.legacySource;
	const actions = current ? shipment.allowedActions : [];
	if (editing && actions.includes("edit")) {
		return (
			<ShipmentEditor
				shipment={shipment}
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
						<h2 className="break-all font-semibold text-base">
							{shipment.legacyNumber ?? shipment.shipmentNumber}
						</h2>
						{current ? (
							<ShipmentStatus status={shipment.status} />
						) : (
							<Badge variant="outline">{copy("historicalReadOnly")}</Badge>
						)}
					</div>
					<div className="flex flex-wrap gap-2">
						{actions.includes("edit") ? (
							<Button variant="outline" onClick={() => setEditing(true)}>
								{copy("edit")}
							</Button>
						) : null}
						{shipmentActions
							.filter((value) => actions.includes(value))
							.map((value) => (
								<Button
									key={value}
									variant={value === "cancel" ? "outline" : "default"}
									onClick={() => setAction(value)}
								>
									{copy(value)}
								</Button>
							))}
					</div>
				</div>
				<ShipmentFields shipment={shipment} />
			</Card>
			<ShipmentLines shipment={shipment} />
			<ShipmentDocuments shipment={shipment} />
			<ShipmentHistory shipment={shipment} />
			{action && actions.includes(action) ? (
				<ShipmentTransition
					key={action}
					shipment={shipment}
					action={action}
					close={() => setAction(undefined)}
				/>
			) : null}
		</div>
	);
}

function ShipmentFields({ shipment }: { shipment: Shipment }) {
	const copy = useShippingCopy();
	const url = useWorkspaceUrl();
	const logistics = useShippingAccess("logistics");
	const { locale } = useLanguage();
	const format = new Intl.DateTimeFormat(locale, {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "UTC",
	});
	const time = (value?: string | null) =>
		value ? `${format.format(new Date(value))} UTC` : undefined;
	const carrier = shipment.logisticsCompany;
	const fields: [ShippingKey, ReactNode][] = [
		["company", shipment.company?.name],
		["shipmentDate", shipmentDateKey(shipment.shipmentDate)],
		[
			"shipmentType",
			<ShipmentMethod key="method" method={shipment.shipmentType} />,
		],
		[
			"logistics",
			carrier && logistics.read ? (
				<Button key="carrier" variant="link" asChild>
					<Link href={url(`/logistics/${encodeURIComponent(carrier.id)}`)}>
						{carrier.name}
					</Link>
				</Button>
			) : (
				carrier?.name
			),
		],
		["etd", shipmentDateKey(shipment.etd)],
		["eta", shipmentDateKey(shipment.eta)],
		["actualShipped", time(shipment.actualShippedAt)],
		["deliveredAt", time(shipment.deliveredAt)],
		["portOfLoading", shipment.portOfLoading],
		["portOfDischarge", shipment.portOfDischarge],
		["trackingNo", shipment.trackingNo],
		["containerNo", shipment.containerNo],
		["bookingNo", shipment.bookingNo],
		["vessel", shipment.vessel],
		["voyage", shipment.voyage],
		["carrier", shipment.carrier],
		["billOfLadingNo", shipment.billOfLadingNo],
		["customsDeclarationNo", shipment.customsDeclarationNo],
		["notes", shipment.notes],
	];
	return (
		<dl className="grid min-w-0 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
			{fields
				.filter(([, value]) => value != null && value !== "")
				.map(([label, value]) => (
					<div key={label} className="min-w-0">
						<dt className="text-muted-foreground text-xs">{copy(label)}</dt>
						<dd className="break-words whitespace-pre-line text-sm">{value}</dd>
					</div>
				))}
		</dl>
	);
}

function ShipmentLines({ shipment }: { shipment: Shipment }) {
	const copy = useShippingCopy();
	const url = useWorkspaceUrl();
	return (
		<Card variant="workspace">
			<CardHeader>
				<CardTitle>
					<h2>{copy("lines")}</h2>
				</CardTitle>
			</CardHeader>
			{shipment.items.length ? (
				<SimpleTable
					variant="list"
					columns={(
						[
							"orderNumber",
							"productName",
							"specification",
							"quantity",
							"cartonCount",
							"unitsPerCarton",
							"netWeight",
							"grossWeight",
							"volume",
							"hsCode",
							"notes",
						] as const
					).map((key) => ({ header: copy(key) }))}
				>
					{shipment.items.map((line) => (
						<SimpleTableRow key={line.id}>
							<TableCell>
								{line.orderId && line.orderNumber ? (
									<Button asChild variant="link">
										<Link
											href={url(`/orders/${encodeURIComponent(line.orderId)}`)}
										>
											{line.orderNumber}
										</Link>
									</Button>
								) : (
									(line.orderNumber ?? "—")
								)}
							</TableCell>
							<TableCell>{line.productName}</TableCell>
							<TableCell>{line.specification ?? "—"}</TableCell>
							<TableCell>
								{[line.quantity, line.unit].filter(Boolean).join(" ")}
							</TableCell>
							<TableCell>{line.cartonCount ?? "—"}</TableCell>
							<TableCell>{line.unitsPerCarton ?? "—"}</TableCell>
							<TableCell>{line.netWeight ?? "—"}</TableCell>
							<TableCell>{line.grossWeight ?? "—"}</TableCell>
							<TableCell>{line.volume ?? "—"}</TableCell>
							<TableCell>{line.hsCode ?? "—"}</TableCell>
							<TableCell>{line.notes ?? "—"}</TableCell>
						</SimpleTableRow>
					))}
				</SimpleTable>
			) : (
				<ListEmpty title={copy("noLines")} />
			)}
		</Card>
	);
}

function ShipmentDocuments({ shipment }: { shipment: Shipment }) {
	const copy = useShippingCopy();
	const company = shipment.company;
	if (!company || shipment.legacySource) return null;
	const orders = new Map<string, string>();
	for (const line of shipment.items) {
		if (line.orderId && line.orderNumber)
			orders.set(line.orderId, line.orderNumber);
	}
	if (!orders.size) return null;

	return (
		<Card variant="workspace">
			<CardHeader>
				<CardTitle>
					<h2>{copy("documents")}</h2>
				</CardTitle>
			</CardHeader>
			{[...orders].map(([orderId, orderNumber]) => (
				<section key={orderId} className="flex min-w-0 flex-col gap-2">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3 className="font-medium text-sm">{orderNumber}</h3>
						{shipment.status !== "CANCELLED" ? (
							<OrderDocumentGenerate
								companyId={company.id}
								orderId={orderId}
								shipmentId={shipment.id}
							/>
						) : null}
					</div>
					<OrderDocuments
						companyId={company.id}
						orderId={orderId}
						publicPool={false}
						shipmentId={shipment.id}
					/>
				</section>
			))}
		</Card>
	);
}

function ShipmentHistory({ shipment }: { shipment: Shipment }) {
	const copy = useShippingCopy();
	const { locale } = useLanguage();
	const format = new Intl.DateTimeFormat(locale, {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "UTC",
	});
	return (
		<Card variant="workspace">
			<CardHeader>
				<CardTitle>
					<h2>{copy("history")}</h2>
				</CardTitle>
			</CardHeader>
			{shipment.history.length ? (
				<SimpleTable
					variant="list"
					columns={(
						["historyTime", "status", "historyActor", "notes"] as const
					).map((key) => ({ header: copy(key) }))}
				>
					{shipment.history.map((record) => (
						<SimpleTableRow key={record.id}>
							<TableCell>
								<time dateTime={String(record.changedAt)}>
									{format.format(new Date(record.changedAt))} UTC
								</time>
							</TableCell>
							<TableCell>
								<div className="flex flex-wrap items-center gap-2">
									{record.fromStatus ? (
										<>
											<ShipmentStatus status={record.fromStatus} />
											<span aria-hidden="true">→</span>
										</>
									) : null}
									<ShipmentStatus status={record.toStatus} />
								</div>
							</TableCell>
							<TableCell>{record.actor?.name ?? "—"}</TableCell>
							<TableCell>{record.note ?? "—"}</TableCell>
						</SimpleTableRow>
					))}
				</SimpleTable>
			) : (
				<ListEmpty title={copy("noHistory")} />
			)}
		</Card>
	);
}

function ShipmentTransition({
	shipment,
	action,
	close,
}: {
	shipment: Shipment;
	action: Action;
	close: () => void;
}) {
	const copy = useShippingCopy();
	const { t } = useLanguage();
	const trpc = useTRPC();
	const client = useQueryClient();
	const transition = useMutation(trpc.shipments.transition.mutationOptions());
	const [version] = useState(shipment.version);
	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (transition.isPending) return;
		const note = formText(new FormData(event.currentTarget), "note");
		try {
			await transition.mutateAsync({
				id: shipment.id,
				version,
				action,
				note: note ?? undefined,
			});
			await Promise.all([
				client.invalidateQueries(trpc.shipments.list.queryFilter()),
				client.invalidateQueries(
					trpc.shipments.detail.queryFilter({ id: shipment.id }),
				),
				client.invalidateQueries(trpc.shipments.options.queryFilter()),
			]);
			close();
		} catch {
			await client.invalidateQueries(
				trpc.shipments.detail.queryFilter({ id: shipment.id }),
			);
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !transition.isPending) close();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{copy(action)}</DialogTitle>
					<DialogDescription>
						{action === "cancel" ? copy("cancelHint") : shipment.shipmentNumber}
					</DialogDescription>
				</DialogHeader>
				<form className="flex flex-col gap-4" onSubmit={submit}>
					<ShippingField
						name="note"
						label={copy("notes")}
						maxLength={2000}
						multiline
					/>
					{transition.error ? (
						<ShippingError message={transition.error.message} />
					) : null}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={close}
							disabled={transition.isPending}
						>
							{t("common.cancel")}
						</Button>
						<Button
							type="submit"
							variant={action === "cancel" ? "destructive" : "default"}
							disabled={transition.isPending}
						>
							{copy(transition.isPending ? "saving" : action)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
