"use client";

import Add from "@carbon/icons-react/es/Add";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { Spinner } from "@crm/ui/components/spinner";
import { TableCell } from "@crm/ui/components/table";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { DetailSheetPanel } from "@/components/detail-sheet";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import {
	type SalesCatalogChoice,
	SalesCatalogProduct,
} from "../sales-catalog-product";

const SAMPLE_STATUSES = [
	{ value: "REQUESTED", key: "sample.status.requested" },
	{ value: "PREPARING", key: "sample.status.preparing" },
	{ value: "SHIPPED", key: "sample.status.shipped" },
	{ value: "DELIVERED", key: "sample.status.delivered" },
	{ value: "APPROVED", key: "sample.status.approved" },
	{ value: "REJECTED", key: "sample.status.rejected" },
] as const satisfies readonly { value: string; key: TranslationKey }[];

type Sample = RouterOutputs["deals"]["samples"][number];
type FreightPayer = "COMPANY" | "CUSTOMER" | "SHARED";
const freightLabels = {
	COMPANY: "我方承担",
	CUSTOMER: "客户承担",
	SHARED: "双方分摊",
};
type SampleLine = {
	key: string;
	productName: string;
	catalog: SalesCatalogChoice | null;
	specification: string;
	unit: string;
	quantity: string;
	unitPrice: string;
	notes: string;
};

function sampleExtras(sample?: Sample) {
	return {
		sampleDate: sample?.sampleDate?.slice(0, 10) ?? "",
		freightPayer: sample?.freightPayer ?? ("" as FreightPayer | ""),
		sampleCost: sample?.sampleCost ?? "",
		currency: sample?.currency ?? "",
		customerFeedback: sample?.customerFeedback ?? "",
		feedbackDate: sample?.feedbackDate?.slice(0, 10) ?? "",
		lines: (sample?.items ?? []).map((item) => ({
			key: item.id,
			productName: item.productName,
			catalog: item.productId
				? { id: item.productId, name: item.productName, code: "" }
				: null,
			specification: item.specification ?? "",
			unit: item.unit ?? "",
			quantity: String(item.quantity),
			unitPrice: item.unitPrice ?? "",
			notes: item.notes ?? "",
		})) as SampleLine[],
	};
}

type SampleExtras = ReturnType<typeof sampleExtras>;

function samplePayload(draft: SampleExtras) {
	return {
		sampleDate: draft.sampleDate || null,
		freightPayer: draft.freightPayer || null,
		sampleCost: draft.sampleCost.trim() || null,
		currency: draft.currency.trim().toUpperCase() || null,
		customerFeedback: draft.customerFeedback.trim() || null,
		feedbackDate: draft.feedbackDate || null,
		items: draft.lines.map((line) => ({
			productName: line.productName.trim(),
			productId: line.catalog?.id ?? null,
			specification: line.specification.trim() || null,
			unit: line.unit.trim() || null,
			quantity: Number(line.quantity),
			unitPrice: line.unitPrice.trim() || null,
			notes: line.notes.trim() || null,
		})),
	};
}

function sampleValid(draft: SampleExtras) {
	return (
		(!draft.sampleCost.trim() ||
			(/^\d{1,14}(?:\.\d{1,4})?$/.test(draft.sampleCost.trim()) &&
				/^[A-Z]{3}$/i.test(draft.currency.trim()))) &&
		draft.lines.every(
			(line) =>
				line.productName.trim() &&
				Number(line.quantity) > 0 &&
				/^\d{1,14}(?:\.\d{1,4})?$/.test(line.quantity) &&
				(!line.unitPrice.trim() ||
					/^\d{1,12}(?:\.\d{1,6})?$/.test(line.unitPrice.trim())),
		)
	);
}

export function SamplesPanel({ dealId }: { dealId: string }) {
	const { t } = useLanguage();
	const sampleColumns = [
		{ header: t("sample.product") },
		{ header: t("sample.status"), width: "8rem" },
		{ header: t("sample.qty"), width: "4rem" },
		{ header: t("sample.tracking") },
		{ header: "", width: "9rem" },
	];
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [adding, setAdding] = useState(false);
	const [product, setProduct] = useState("");
	const [variant, setVariant] = useState("");
	const [quantity, setQuantity] = useState("1");
	const [shipTo, setShipTo] = useState("");
	const [courier, setCourier] = useState("");
	const [trackingNo, setTrackingNo] = useState("");
	const [extra, setExtra] = useState(() => sampleExtras());
	const [editing, setEditing] = useState<Sample | null>(null);

	const samples = useQuery(trpc.deals.samples.queryOptions({ id: dealId }));

	const invalidate = () =>
		queryClient.invalidateQueries({
			queryKey: trpc.deals.samples.pathKey(),
		});

	const create = useMutation(
		trpc.deals.createSample.mutationOptions({
			onSuccess: () => {
				toast.success(t("sample.added"));
				setAdding(false);
				setProduct("");
				setVariant("");
				setQuantity("1");
				setShipTo("");
				setCourier("");
				setTrackingNo("");
				setExtra(sampleExtras());
				void invalidate();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const update = useMutation(
		trpc.deals.updateSample.mutationOptions({
			onSuccess: () => {
				toast.success(t("sample.updated"));
				void invalidate();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const remove = useMutation(
		trpc.deals.deleteSample.mutationOptions({
			onSuccess: () => {
				toast.success(t("sample.removed"));
				void invalidate();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const rows = samples.data ?? [];

	return (
		<DetailSheetPanel>
			<div className="flex items-center justify-between">
				<h3 className="font-medium text-sm">{t("sample.title")}</h3>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={() => setAdding((value) => !value)}
				>
					<Icon icon={Add} data-icon="inline-start" />
					{t("sample.add")}
				</Button>
			</div>

			{editing && (
				<SampleEdit
					key={editing.id}
					sample={editing}
					saving={update.isPending}
					onCancel={() => setEditing(null)}
					onSave={(data) => {
						update.mutate(
							{ id: editing.id, data },
							{ onSuccess: () => setEditing(null) },
						);
					}}
				/>
			)}
			{adding ? (
				<div className="rounded-md border p-3">
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="sample-product">
								{t("sample.product")}
							</FieldLabel>
							<Input
								id="sample-product"
								value={product}
								onChange={(event) => setProduct(event.target.value)}
								placeholder="Borosilicate glass jar"
								required
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="sample-variant">
								{t("sample.variant")}
							</FieldLabel>
							<Input
								id="sample-variant"
								value={variant}
								onChange={(event) => setVariant(event.target.value)}
								placeholder="500ml / bamboo lid / pink sleeve"
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="sample-quantity">
								{t("sample.quantity")}
							</FieldLabel>
							<Input
								id="sample-quantity"
								type="number"
								min={1}
								value={quantity}
								onChange={(event) => setQuantity(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="sample-ship-to">
								{t("sample.shipTo")}
							</FieldLabel>
							<Input
								id="sample-ship-to"
								value={shipTo}
								onChange={(event) => setShipTo(event.target.value)}
								placeholder="Australia"
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="sample-courier">
								{t("sample.courier")}
							</FieldLabel>
							<Input
								id="sample-courier"
								value={courier}
								onChange={(event) => setCourier(event.target.value)}
								placeholder="DHL / FedEx"
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="sample-tracking">
								{t("sample.tracking")}
							</FieldLabel>
							<Input
								id="sample-tracking"
								value={trackingNo}
								onChange={(event) => setTrackingNo(event.target.value)}
								placeholder="DHL tracking number"
							/>
						</Field>
					</FieldGroup>
					<SampleExtraFields value={extra} onChange={setExtra} />
					<div className="mt-3 flex items-center gap-2">
						<Button
							type="button"
							size="sm"
							disabled={
								!product.trim() || create.isPending || !sampleValid(extra)
							}
							onClick={() => {
								create.mutate({
									...samplePayload(extra),
									dealId,
									product,
									variant: variant || null,
									quantity: Number.parseInt(quantity, 10) || 1,
									shipTo: shipTo || null,
									courier: courier || null,
									trackingNo: trackingNo || null,
								});
							}}
						>
							{create.isPending ? <Spinner data-icon="inline-start" /> : null}
							{t("common.add")}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={() => setAdding(false)}
						>
							{t("common.cancel")}
						</Button>
					</div>
				</div>
			) : null}

			{samples.isPending ? (
				<p className="text-muted-foreground text-sm">{t("sample.loading")}</p>
			) : rows.length === 0 ? (
				<p className="text-muted-foreground text-sm">{t("sample.empty")}</p>
			) : (
				<SimpleTable columns={sampleColumns}>
					{rows.map((sample) => (
						<SimpleTableRow key={sample.id}>
							<TableCell className="font-medium">
								{sample.product}
								{sample.variant ? ` · ${sample.variant}` : ""}
								{sample.freightPayer && (
									<span className="block text-muted-foreground text-xs">
										{freightLabels[sample.freightPayer]}
									</span>
								)}
								{sample.items.length > 0 && (
									<span className="block text-muted-foreground text-xs">
										{sample.items.length} 项样品明细
									</span>
								)}
							</TableCell>
							<TableCell>
								<Select
									value={sample.status}
									onValueChange={(value) =>
										update.mutate({
											id: sample.id,
											data: { status: value as never },
										})
									}
								>
									<SelectTrigger className="h-7 w-28 text-xs">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{SAMPLE_STATUSES.map((item) => (
											<SelectItem key={item.value} value={item.value}>
												{t(item.key)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</TableCell>
							<TableCell>{sample.quantity}</TableCell>
							<TableCell className="text-muted-foreground text-xs">
								{sample.trackingNo || "—"}
							</TableCell>
							<TableCell>
								<Button
									type="button"
									size="sm"
									variant="ghost"
									onClick={() => setEditing(sample)}
								>
									详情
								</Button>
								<Button
									type="button"
									size="sm"
									variant="ghost"
									onClick={() => remove.mutate({ id: sample.id })}
								>
									{t("sample.remove")}
								</Button>
							</TableCell>
						</SimpleTableRow>
					))}
				</SimpleTable>
			)}
		</DetailSheetPanel>
	);
}

function SampleEdit({
	sample,
	saving,
	onSave,
	onCancel,
}: {
	sample: Sample;
	saving: boolean;
	onSave: (value: ReturnType<typeof samplePayload>) => void;
	onCancel: () => void;
}) {
	const [draft, setDraft] = useState(() => sampleExtras(sample));
	return (
		<div className="rounded-md border p-3">
			<h4 className="font-medium text-sm">{sample.product}</h4>
			<SampleExtraFields value={draft} onChange={setDraft} />
			<div className="mt-3 flex gap-2">
				<Button
					type="button"
					size="sm"
					disabled={saving || !sampleValid(draft)}
					onClick={() => onSave(samplePayload(draft))}
				>
					保存样品
				</Button>
				<Button type="button" size="sm" variant="ghost" onClick={onCancel}>
					取消
				</Button>
			</div>
		</div>
	);
}

function SampleExtraFields({
	value,
	onChange,
}: {
	value: SampleExtras;
	onChange: (draft: SampleExtras) => void;
}) {
	const id = useId();
	const updateLine = (line: SampleLine, data: Partial<SampleLine>) =>
		onChange({
			...value,
			lines: value.lines.map((row) =>
				row.key === line.key ? { ...row, ...data } : row,
			),
		});
	return (
		<FieldGroup className="mt-4 gap-3">
			<Field>
				<FieldLabel htmlFor={`${id}-date`}>寄样日期</FieldLabel>
				<Input
					id={`${id}-date`}
					type="date"
					value={value.sampleDate}
					onChange={(event) =>
						onChange({ ...value, sampleDate: event.target.value })
					}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-freight`}>运费承担方</FieldLabel>
				<select
					id={`${id}-freight`}
					className="h-8 rounded-md border bg-background px-2 text-sm"
					value={value.freightPayer}
					onChange={(event) => {
						const payer = event.target.value;
						if (
							payer === "" ||
							payer === "COMPANY" ||
							payer === "CUSTOMER" ||
							payer === "SHARED"
						)
							onChange({ ...value, freightPayer: payer });
					}}
				>
					<option value="">未填写</option>
					{Object.entries(freightLabels).map(([key, label]) => (
						<option key={key} value={key}>
							{label}
						</option>
					))}
				</select>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-cost`}>样品费用</FieldLabel>
				<Input
					id={`${id}-cost`}
					inputMode="decimal"
					value={value.sampleCost}
					onChange={(event) =>
						onChange({ ...value, sampleCost: event.target.value })
					}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-currency`}>费用币种</FieldLabel>
				<Input
					id={`${id}-currency`}
					value={value.currency}
					maxLength={3}
					onChange={(event) =>
						onChange({ ...value, currency: event.target.value.toUpperCase() })
					}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-feedback`}>客户反馈</FieldLabel>
				<Textarea
					id={`${id}-feedback`}
					value={value.customerFeedback}
					maxLength={2000}
					onChange={(event) =>
						onChange({ ...value, customerFeedback: event.target.value })
					}
					rows={2}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-feedback-date`}>反馈日期</FieldLabel>
				<Input
					id={`${id}-feedback-date`}
					type="date"
					value={value.feedbackDate}
					onChange={(event) =>
						onChange({ ...value, feedbackDate: event.target.value })
					}
				/>
			</Field>
			{value.lines.map((line, index) => (
				<div key={line.key} className="space-y-2 rounded-md border p-2">
					<SalesCatalogProduct
						product={line.catalog}
						onChoose={(catalog) =>
							updateLine(line, {
								catalog,
								productName: line.productName || catalog?.name || "",
							})
						}
					/>
					{(
						[
							["productName", "名称"],
							["specification", "规格"],
							["unit", "单位"],
							["quantity", "数量"],
							["unitPrice", "单价"],
							["notes", "备注"],
						] as const
					).map(([key, label]) => (
						<Input
							key={key}
							aria-label={`样品明细 ${index + 1} ${label}`}
							placeholder={label}
							value={line[key]}
							onChange={(event) =>
								updateLine(line, { [key]: event.target.value })
							}
						/>
					))}
					<Button
						type="button"
						size="sm"
						variant="ghost"
						onClick={() =>
							onChange({
								...value,
								lines: value.lines.filter((row) => row.key !== line.key),
							})
						}
					>
						移除样品明细
					</Button>
				</div>
			))}
			<Button
				className="self-start"
				type="button"
				size="sm"
				variant="outline"
				disabled={value.lines.length >= 100}
				onClick={() =>
					onChange({
						...value,
						lines: [
							...value.lines,
							{
								key: crypto.randomUUID(),
								productName: "",
								catalog: null,
								specification: "",
								unit: "",
								quantity: "1",
								unitPrice: "",
								notes: "",
							},
						],
					})
				}
			>
				添加样品明细
			</Button>
		</FieldGroup>
	);
}
