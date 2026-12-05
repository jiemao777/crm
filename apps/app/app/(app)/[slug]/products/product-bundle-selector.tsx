"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";

export type BundleSelection = {
	productId: string;
	productVersion: number;
	name: string;
	code: string;
} & (
	| { kind: "product" }
	| {
			kind: "variant";
			variantId: string;
			variantVersion: number;
			specification: string;
	  }
);

export function ProductBundleSelector({
	selected,
	disabled,
	onChange,
	conflicted = false,
	onRevalidated,
}: {
	selected: BundleSelection[];
	disabled: boolean;
	onChange: (items: BundleSelection[]) => void;
	conflicted?: boolean;
	onRevalidated?: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [refreshing, setRefreshing] = useState(false);
	const [refreshError, setRefreshError] = useState<string | null>(null);
	disabled = disabled || refreshing;
	const searchId = useId();
	const [search, setSearch] = useState("");
	const [q, setQuery] = useState("");
	const [kind, setKind] = useState<"children" | "plain" | "multiple">(
		"children",
	);
	const [page, setPage] = useState(1);
	const [expanded, setExpanded] = useState<string | null>(null);
	const query = useQuery(
		trpc.products.list.queryOptions({ q, kind, page, pageSize: 20 }),
	);
	const change = (item: BundleSelection, checked: boolean) => {
		const matches = (other: BundleSelection) =>
			other.productId === item.productId &&
			(item.kind === "product"
				? other.kind === "product"
				: other.kind === "variant" && other.variantId === item.variantId);
		if (disabled) return;
		onChange(
			checked
				? [...selected.filter((other) => !matches(other)), item]
				: selected.filter((other) => !matches(other)),
		);
	};
	return (
		<FieldGroup>
			<FieldLabel>选择子产品</FieldLabel>
			{conflicted && (
				<Alert>
					<AlertDescription>
						子项已变更。重新确认将采用当前名称、规格与版本，原表单内容保留。
						{refreshError && <p>{refreshError}</p>}
						<Button
							type="button"
							disabled={disabled || selected.length === 0}
							onClick={async () => {
								setRefreshing(true);
								setRefreshError(null);
								try {
									const products = new Map<
										string,
										{
											version: number;
											name: string;
											code: string;
											isBundle: boolean;
											variants: {
												id: string;
												enabled: boolean;
												version: number;
												selections: {
													specification: { name: string };
													value: { name: string };
												}[];
											}[];
										}
									>();
									for (const productId of new Set(
										selected.map((item) => item.productId),
									)) {
										const product = await client.fetchQuery({
											...trpc.products.detail.queryOptions({ id: productId }),
											staleTime: 0,
										});
										products.set(productId, product);
									}
									const refreshed = selected.map((item): BundleSelection => {
										const product = products.get(item.productId);
										if (!product) throw new Error("子产品读取不完整，请重试");
										if (product.isBundle)
											throw new Error(
												`${item.name} 已成为组合产品，请移除该子项`,
											);
										const common = {
											...item,
											productVersion: product.version,
											name: product.name,
											code: product.code,
										};
										if (item.kind === "product") {
											if (product.variants.length)
												throw new Error(
													`${item.name} 已有规格，请移除后重新选择规格`,
												);
											return { ...common, kind: "product" };
										}
										const variant = product.variants.find(
											(row: { id: string }) => row.id === item.variantId,
										);
										if (!variant?.enabled)
											throw new Error(
												`${item.name} 的规格已删除或停用，请移除该子项`,
											);
										return {
											...common,
											kind: "variant",
											variantId: variant.id,
											variantVersion: variant.version,
											specification: variant.selections
												.map(
													(row: {
														specification: { name: string };
														value: { name: string };
													}) => `${row.specification.name}：${row.value.name}`,
												)
												.join(" / "),
										};
									});
									onChange(refreshed);
									onRevalidated?.();
								} catch (error) {
									setRefreshError(
										error instanceof Error ? error.message : "重新读取子项失败",
									);
								} finally {
									setRefreshing(false);
								}
							}}
						>
							{refreshing ? "正在读取子项…" : "重新确认已选子项"}
						</Button>
					</AlertDescription>
				</Alert>
			)}
			<Field>
				<FieldLabel htmlFor={searchId}>搜索子产品</FieldLabel>
				<Input
					id={searchId}
					value={search}
					disabled={disabled}
					onChange={(event) => setSearch(event.target.value)}
				/>
				<Button
					type="button"
					disabled={disabled}
					onClick={() => {
						setQuery(search.trim());
						setPage(1);
					}}
				>
					搜索
				</Button>
			</Field>
			{(
				[
					{ kind: "children", label: "全部" },
					{ kind: "plain", label: "无规格产品" },
					{ kind: "multiple", label: "多规格产品" },
				] as const
			).map((option) => (
				<Button
					key={option.kind}
					type="button"
					variant={kind === option.kind ? "secondary" : "outline"}
					disabled={disabled}
					onClick={() => {
						setKind(option.kind);
						setPage(1);
					}}
					aria-pressed={kind === option.kind}
				>
					{option.label}
				</Button>
			))}
			{query.isPending ? (
				<p>正在加载子产品…</p>
			) : query.isError ? (
				<Alert>
					<AlertDescription>
						子产品读取失败：{query.error.message}
						<Button
							type="button"
							disabled={disabled || query.isFetching}
							onClick={() => void query.refetch()}
						>
							重试
						</Button>
					</AlertDescription>
				</Alert>
			) : (
				<>
					{query.data.rows.length === 0 && <p>暂无匹配子产品</p>}
					{query.data.rows.map((product) => (
						<Field key={product.id}>
							{product._count.variants === 0 ? (
								<Checkbox
									aria-label={`选择子产品 ${product.name}`}
									disabled={
										disabled ||
										(selected.length >= 1000 &&
											!selected.some((item) => item.productId === product.id))
									}
									checked={selected.some(
										(item) =>
											item.kind === "product" && item.productId === product.id,
									)}
									onCheckedChange={(checked) => {
										if (typeof checked === "boolean")
											change(
												{
													kind: "product",
													productId: product.id,
													productVersion: product.version,
													name: product.name,
													code: product.code,
												},
												checked,
											);
									}}
								/>
							) : (
								<Button
									type="button"
									variant="outline"
									disabled={disabled}
									onClick={() =>
										setExpanded(expanded === product.id ? null : product.id)
									}
								>
									{expanded === product.id ? "收起" : "选择规格"} {product.name}
								</Button>
							)}
							<FieldLabel>
								{product.code} · {product.name}
							</FieldLabel>
							{expanded === product.id && (
								<VariantChoices
									productId={product.id}
									selected={selected}
									disabled={disabled}
									onChange={change}
								/>
							)}
						</Field>
					))}
					<Button
						type="button"
						disabled={disabled || query.isFetching || page === 1}
						onClick={() => setPage(page - 1)}
					>
						上一页
					</Button>
					<p>
						第 {page} 页，共 {query.data.total} 个产品
					</p>
					<Button
						type="button"
						disabled={
							disabled || query.isFetching || page * 20 >= query.data.total
						}
						onClick={() => setPage(page + 1)}
					>
						下一页
					</Button>
				</>
			)}
			<FieldLabel>已选子产品（{selected.length}）</FieldLabel>
			{selected.map((item) => (
				<Field
					key={`${item.productId}:${item.kind === "variant" ? item.variantId : "plain"}`}
				>
					<p>
						{item.code} · {item.name}
						{item.kind === "variant" ? ` · ${item.specification}` : ""}
					</p>
					<Button
						type="button"
						variant="outline"
						disabled={disabled}
						onClick={() => change(item, false)}
					>
						移除 {item.name}
						{item.kind === "variant" ? ` ${item.specification}` : ""}
					</Button>
				</Field>
			))}
		</FieldGroup>
	);
}

function VariantChoices({
	productId,
	selected,
	disabled,
	onChange,
}: {
	productId: string;
	selected: BundleSelection[];
	disabled: boolean;
	onChange: (item: BundleSelection, checked: boolean) => void;
}) {
	const trpc = useTRPC();
	const query = useQuery({
		...trpc.products.detail.queryOptions({ id: productId }),
		staleTime: 0,
		refetchOnWindowFocus: false,
	});
	if (query.isPending) return <p>正在读取规格…</p>;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>
					规格读取失败：{query.error.message}
					<Button
						type="button"
						disabled={disabled || query.isFetching}
						onClick={() => void query.refetch()}
					>
						重试规格
					</Button>
				</AlertDescription>
			</Alert>
		);
	if (query.data.isBundle) return <p>组合产品不能作为子产品</p>;
	return (
		<FieldGroup>
			{query.data.variants.map((variant) => {
				const specification = variant.selections
					.map(
						(selection) =>
							`${selection.specification.name}：${selection.value.name}`,
					)
					.join(" / ");
				const checked = selected.some(
					(item) =>
						item.kind === "variant" &&
						item.variantId === variant.id &&
						item.productId === productId,
				);
				return (
					<Field key={variant.id}>
						<Checkbox
							aria-label={`选择规格 ${specification}`}
							checked={checked}
							disabled={
								disabled ||
								!variant.enabled ||
								(selected.length >= 1000 && !checked)
							}
							onCheckedChange={(value) => {
								if (typeof value === "boolean")
									onChange(
										{
											kind: "variant",
											productId,
											productVersion: query.data.version,
											variantId: variant.id,
											variantVersion: variant.version,
											name: query.data.name,
											code: query.data.code,
											specification,
										},
										value,
									);
							}}
						/>
						<FieldLabel>
							{specification}
							{variant.enabled ? "" : "（停用）"}
						</FieldLabel>
					</Field>
				);
			})}
		</FieldGroup>
	);
}
