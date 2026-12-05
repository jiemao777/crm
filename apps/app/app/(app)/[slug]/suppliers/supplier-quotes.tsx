"use client";

import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@crm/ui/components/accordion";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { ListEmpty } from "@crm/ui/components/list-workspace";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	type RecordField,
	RecordFields,
	RecordSheet,
	recordValues,
	type SupplierDetailRow,
} from "./supplier-form";
import { supplierPaginationLabels } from "./supplier-list";

type Quote = RouterOutputs["suppliers"]["quoteHistory"]["rows"][number];
const quoteFields = [
	["supplierProductName", "供应商产品名称"],
	["supplierSku", "供应商货号"],
	["unitPrice", "报价单价", "text", true],
	["currency", "币种代码", "text", true],
	["priceUnit", "计价单位", "text", true],
	["moq", "最小起订量"],
	["incoterm", "贸易术语"],
	["quoteDate", "报价日期", "date", true],
	["validUntil", "有效期至", "date"],
	["notes", "报价备注", "textarea"],
] as const satisfies readonly RecordField[];

const priceColumns = [
	"单价",
	"单位",
	"最小起订量",
	"贸易术语",
	"报价日期",
	"有效期至",
];

function PriceCells({ price }: { price: Quote }) {
	return (
		<>
			<TableCell>
				{price.currency} {price.unitPrice}
			</TableCell>
			<TableCell>{price.priceUnit}</TableCell>
			<TableCell>{price.moq ?? "—"}</TableCell>
			<TableCell>{price.incoterm || "—"}</TableCell>
			<TableCell>{price.quoteDate}</TableCell>
			<TableCell>{price.validUntil || "—"}</TableCell>
		</>
	);
}

export function SupplierQuoteEditor({
	supplierId,
	cancel,
	save,
}: {
	supplierId: string;
	cancel: () => void;
	save: (input: RouterInputs["suppliers"]["addQuote"]) => Promise<void>;
}) {
	const trpc = useTRPC();
	const selectId = useId();
	const [search, setSearch] = useState("");
	const [product, setProduct] = useState<{
		value: string;
		label: string;
	} | null>(null);
	const products = useQuery(
		trpc.products.list.queryOptions({ q: search, pageSize: 50 }),
	);
	const options =
		products.data?.rows.map((row) => ({
			value: row.id,
			label: `${row.code} ${row.name}`,
		})) ?? [];
	return (
		<RecordSheet
			title="新增供应商报价"
			action="追加报价"
			cancel={cancel}
			save={(data) => {
				if (!product) throw new Error("请选择产品");
				return save({
					supplierId,
					productId: product.value,
					...recordValues(
						data,
						quoteFields.map(([key]) => key),
					),
				});
			}}
		>
			<Field>
				<FieldLabel htmlFor={selectId}>产品</FieldLabel>
				<SearchableSelect
					id={selectId}
					label="产品"
					value={product?.value ?? ""}
					selectedLabel={product?.label}
					options={options}
					onSearchChange={setSearch}
					onValueChange={(id) =>
						setProduct(options.find((option) => option.value === id) ?? null)
					}
				/>
			</Field>
			{products.isError ? (
				<Alert variant="destructive">
					<AlertDescription>{products.error.message}</AlertDescription>
				</Alert>
			) : null}
			<RecordFields
				fields={quoteFields}
				values={{ quoteDate: new Date().toLocaleDateString("sv-SE") }}
			/>
		</RecordSheet>
	);
}

function QuoteHistory({
	supplierId,
	linkId,
}: {
	supplierId: string;
	linkId: string;
}) {
	const trpc = useTRPC();
	const [page, setPage] = useState(1);
	const pageSize = 20;
	const query = useQuery(
		trpc.suppliers.quoteHistory.queryOptions({
			supplierId,
			linkId,
			page,
			pageSize,
		}),
	);
	if (query.isPending) return <p role="status">正在加载报价历史…</p>;
	if (query.isError)
		return (
			<Alert variant="destructive">
				<AlertDescription>{query.error.message}</AlertDescription>
			</Alert>
		);
	if (!query.data.total) return <ListEmpty title="暂无报价历史" />;
	return (
		<>
			<SimpleTable
				columns={[...priceColumns, "来源", "备注"].map((header) => ({
					header,
				}))}
			>
				{query.data.rows.map((price) => (
					<SimpleTableRow key={price.id}>
						<PriceCells price={price} />
						<TableCell>
							{price.legacySource ? "孚盟历史" : "当前业务"}
						</TableCell>
						<TableCell>{price.notes || "—"}</TableCell>
					</SimpleTableRow>
				))}
			</SimpleTable>
			<TablePagination
				page={page}
				pageSize={pageSize}
				total={query.data.total}
				totalPages={Math.ceil(query.data.total / pageSize)}
				labels={supplierPaginationLabels}
				onPageChange={setPage}
			/>
		</>
	);
}

export function SupplierQuotes({ supplier }: { supplier: SupplierDetailRow }) {
	const [selected, setSelected] = useState<string | null>(null);
	if (supplier.products.length === 0)
		return <ListEmpty title="暂无供应商报价" />;
	return (
		<>
			<SimpleTable
				columns={[
					{ header: "产品" },
					{ header: "供应商货号" },
					...priceColumns.map((header) => ({ header })),
					{ header: "操作" },
				]}
			>
				{supplier.products.map((link) => (
					<SimpleTableRow key={link.id}>
						<TableCell>
							{link.product.code} {link.product.name}
							{link.supplierProductName ? ` / ${link.supplierProductName}` : ""}
						</TableCell>
						<TableCell>{link.supplierSku || "—"}</TableCell>
						{link.latest ? (
							<PriceCells price={link.latest} />
						) : (
							<TableCell colSpan={6}>暂无报价</TableCell>
						)}
						<TableCell>
							<Button
								variant="outline"
								size="sm"
								onClick={() =>
									setSelected(selected === link.id ? null : link.id)
								}
							>
								{selected === link.id ? "收起历史" : "报价历史"}
							</Button>
						</TableCell>
					</SimpleTableRow>
				))}
			</SimpleTable>
			{selected ? (
				<QuoteHistory
					key={selected}
					supplierId={supplier.id}
					linkId={selected}
				/>
			) : null}
		</>
	);
}

export function ProductSupplierComparison({
	productId,
}: {
	productId: string;
}) {
	const access = useAccess();
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const [section, setSection] = useState("");
	const canRead =
		access.can("supplier", "read") && access.can("supplier_quote", "read");
	const query = useQuery({
		...trpc.suppliers.comparisons.queryOptions({ productId }),
		enabled: canRead && section === "quotes",
	});
	if (!canRead) return null;
	return (
		<Accordion
			type="single"
			collapsible
			value={section}
			onValueChange={setSection}
		>
			<AccordionItem value="quotes">
				<AccordionTrigger>供应商比价</AccordionTrigger>
				<AccordionContent>
					{query.isPending ? (
						<p role="status">正在加载供应商报价…</p>
					) : query.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{query.error.message}</AlertDescription>
						</Alert>
					) : query.data.length === 0 ? (
						<ListEmpty title="暂无供应商报价" />
					) : (
						<SimpleTable
							columns={["供应商", ...priceColumns].map((header) => ({
								header,
							}))}
						>
							{query.data.map(({ id, supplier, latest }) => (
								<SimpleTableRow key={id}>
									<TableCell>
										<Button variant="link" asChild>
											<Link href={url(`/suppliers/${supplier.id}`)}>
												{supplier.name}
											</Link>
										</Button>
										{supplier.legacySource ? (
											<Badge variant="secondary">孚盟历史</Badge>
										) : null}
									</TableCell>
									<PriceCells price={latest} />
								</SimpleTableRow>
							))}
						</SimpleTable>
					)}
				</AccordionContent>
			</AccordionItem>
		</Accordion>
	);
}
