"use client";

import { type AccessAction, grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { ReadOnlyValue } from "@crm/ui/components/editable-value";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import {
	FormField,
	FormFieldLabel,
	FormGrid,
	FormLayout,
	FormSection,
} from "@crm/ui/components/form-layout";
import { Input } from "@crm/ui/components/input";
import {
	ListEmpty,
	ListFilter,
	ListSearch,
	ListToolbar,
	ListWorkspace,
} from "@crm/ui/components/list-workspace";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import {
	Sheet,
	SheetBody,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { Textarea } from "@crm/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { ProductSupplierComparison } from "../suppliers/supplier-quotes";
import {
	type BundleSelection,
	ProductBundleSelector,
} from "./product-bundle-selector";
import {
	type CategoryAttributeRows,
	categoryAttributeDraft,
	ProductCategoryAttributesEditor,
} from "./product-category-attributes-editor";
import {
	categoryPaths,
	ProductCategorySelector,
} from "./product-category-selector";
import {
	costDraft,
	ProductCostEditor,
	parseCostDraft,
} from "./product-cost-editor";
import {
	customAttributesDraft,
	ProductCustomAttributesEditor,
	parseCustomAttributesDraft,
} from "./product-custom-attributes-editor";
import {
	customsDraft,
	ProductCustomsEditor,
	parseCustomsDraft,
} from "./product-customs-editor";
import {
	logisticsDraft,
	ProductLogisticsEditor,
	parseLogisticsDraft,
} from "./product-logistics-editor";
import {
	ProductPricingEditor,
	parsePricingDraft,
	pricingDraft,
} from "./product-pricing-editor";
import {
	ProductSpecificationSelector,
	type SpecificationAxis,
} from "./product-specification-selector";
import { ProductVariantBuilder } from "./product-variant-builder";
import { ProductVariantEditor } from "./product-variant-editor";

export function ProductsCatalog() {
	const access = useAccess();
	const permission = access.permission;
	const can = (action: AccessAction) =>
		!!permission &&
		(permission.systemRole === "owner" ||
			permission.systemRole === "admin" ||
			!permission.enabled ||
			grantScopes(permission.grants, "product", action).includes("all"));
	if (access.pending) return <p>正在读取产品权限…</p>;
	if (!can("read"))
		return (
			<Alert>
				<AlertDescription>
					{access.reason}
					<Button variant="outline" onClick={() => void access.retry()}>
						重试权限
					</Button>
				</AlertDescription>
			</Alert>
		);
	return (
		<Catalog
			key={JSON.stringify(permission)}
			canEdit={can("update")}
			canEditCode={can("edit_code_update")}
			canCreate={can("create")}
			canCreateCode={can("edit_code_create")}
			canDelete={can("delete")}
			canExport={can("export")}
		/>
	);
}

function Catalog({
	canEdit,
	canEditCode,
	canCreate,
	canCreateCode,
	canDelete,
	canExport,
}: {
	canEdit: boolean;
	canEditCode: boolean;
	canCreate: boolean;
	canCreateCode: boolean;
	canDelete: boolean;
	canExport: boolean;
}) {
	const { language } = useLanguage();
	const w = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const [search, setSearch] = useState("");
	const [q, setQuery] = useState("");
	const [categoryFilter, setCategoryFilter] = useState<
		string | null | undefined
	>(undefined);
	const categoryOptions = useQuery({
		...trpc.products.categoryCatalog.queryOptions({}),
		staleTime: 0,
	});
	const categoryCounts = useQuery({
		...trpc.products.categoryCounts.queryOptions({}),
		staleTime: 0,
	});
	const removeProduct = useMutation({
		...trpc.products.remove.mutationOptions(),
		retry: false,
	});
	const [pendingDelete, setPendingDelete] = useState<{
		id: string;
		version: number;
		name: string;
	} | null>(null);
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [kind, setKind] = useState<"all" | "plain" | "multiple" | "bundle">(
		"all",
	);
	const [selected, setSelected] = useState<string | null>(null);
	const detailTrigger = useRef<HTMLElement | null>(null);
	const categoryLabels = useMemo(
		() => categoryPaths(categoryOptions.data?.nodes ?? []),
		[categoryOptions.data?.nodes],
	);
	const [creating, setCreating] = useState(false);
	const [creatingPending, setCreatingPending] = useState(false);
	const [detailPending, setDetailPending] = useState(false);
	const [multiple, setMultiple] = useState(false);
	const [bundle, setBundle] = useState(false);
	const query = useQuery({
		...trpc.products.list.queryOptions({
			q,
			kind,
			page,
			pageSize,
			...(categoryFilter !== undefined ? { categoryId: categoryFilter } : {}),
		}),
		staleTime: 0,
	});
	const searchId = useId();
	const queryClient = useQueryClient();
	function openProduct(id: string, trigger: HTMLElement | null) {
		detailTrigger.current = trigger;
		setSelected(id);
	}
	async function downloadProducts() {
		if (!canExport) return;
		const collected: string[][] = [];
		let index = 1;
		let total = Number.POSITIVE_INFINITY;
		while (collected.length < total) {
			const data = await queryClient.fetchQuery(
				trpc.products.list.queryOptions({
					q,
					kind,
					page: index,
					pageSize: 100,
					...(categoryFilter !== undefined
						? { categoryId: categoryFilter }
						: {}),
				}),
			);
			total = data.total;
			for (const row of data.rows) {
				collected.push([
					row.code,
					row.name,
					row.chineseName,
					row.model,
					row.isBundle
						? "组合产品"
						: row._count.variants > 0
							? `${row._count.variants} 个规格`
							: "无规格",
					row.categoryId
						? (categoryLabels.get(row.categoryId) ?? "")
						: "未分组",
				]);
			}
			if (data.rows.length === 0) break;
			index += 1;
		}
		const csv = [
			["产品编号", "产品名称", "中文名称", "型号", "产品规格", "分组"],
			...collected,
		]
			.map((cells) => cells.map(csvCell).join(","))
			.join("\r\n");
		const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = `产品-${new Date().toISOString().slice(0, 10)}.csv`;
		link.click();
		URL.revokeObjectURL(url);
	}
	return (
		<ListWorkspace>
			<ListToolbar>
				<ListSearch
					onSubmit={(event) => {
						event.preventDefault();
						setQuery(search.trim());
						setPage(1);
					}}
				>
					<Input
						id={searchId}
						aria-label={w("搜索产品", "Search products")}
						value={search}
						maxLength={500}
						placeholder="搜索编号、名称或型号，按回车确认"
						onChange={(event) => setSearch(event.target.value)}
					/>
				</ListSearch>
				<ListFilter>
					<SearchableSelect
						label="产品分类筛选"
						value={
							categoryFilter === undefined
								? "all"
								: categoryFilter === null
									? "ungrouped"
									: `category:${categoryFilter}`
						}
						options={[
							{
								value: "all",
								label: `全部分类（${categoryCounts.data?.total ?? "—"}）`,
							},
							{
								value: "ungrouped",
								label: `未分类（${categoryCounts.data?.categories.find((entry) => entry.categoryId === null)?.count ?? "—"}）`,
							},
							...(categoryOptions.data?.nodes ?? []).map((node) => ({
								value: `category:${node.id}`,
								label: `${categoryLabels.get(node.id)}（${categoryCounts.data?.categories.find((entry) => entry.categoryId === node.id)?.count ?? "—"}）`,
							})),
						]}
						onValueChange={(value) => {
							setCategoryFilter(
								value === "all"
									? undefined
									: value === "ungrouped"
										? null
										: value.slice(9),
							);
							setPage(1);
						}}
						disabled={categoryOptions.isPending || categoryOptions.isError}
					/>
				</ListFilter>
				<div className="ml-auto flex items-center gap-2">
					{canExport && (
						<Button
							onClick={() => void downloadProducts()}
							type="button"
							variant="outline"
						>
							{w("下载", "Download")}
						</Button>
					)}
					{canCreate && (
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button>{w("新建产品", "New product")}</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent>
								<DropdownMenuItem
									onSelect={() => {
										setMultiple(false);
										setBundle(false);
										setCreating(true);
									}}
								>
									无规格产品
								</DropdownMenuItem>
								<DropdownMenuItem
									onSelect={() => {
										setMultiple(true);
										setBundle(false);
										setCreating(true);
									}}
								>
									多规格产品
								</DropdownMenuItem>
								<DropdownMenuItem
									onSelect={() => {
										setMultiple(false);
										setBundle(true);
										setCreating(true);
									}}
								>
									组合产品
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					)}

					<Sheet
						open={creating}
						onOpenChange={(open) => {
							if (!creatingPending) setCreating(open);
						}}
					>
						<SheetContent size="workspace" showCloseButton={!creatingPending}>
							<SheetHeader>
								<SheetTitle>
									{bundle
										? "新建组合产品"
										: multiple
											? "新建多规格产品"
											: "新建产品"}
								</SheetTitle>
								<SheetDescription>
									填写产品基本信息，编号留空时自动生成
								</SheetDescription>
							</SheetHeader>
							<SheetBody>
								{creating && (
									<ProductForm
										multiple={multiple}
										bundle={bundle}
										initial={{
											code: "",
											name: "",
											chineseName: "",
											model: "",
											description: "",
											notes: "",
											link: "",
										}}
										canEdit={canCreate}
										canEditCode={canCreateCode}
										onWorking={setCreatingPending}
										onSaved={() => setCreating(false)}
									/>
								)}
							</SheetBody>
						</SheetContent>
					</Sheet>
				</div>
			</ListToolbar>
			<div className="flex min-w-0 items-start gap-4">
				<div className="flex min-w-0 flex-1 flex-col gap-3">
					<ToggleGroup
						type="single"
						size="sm"
						spacing={0}
						variant="outline"
						wrap
						value={kind}
						onValueChange={(value) => {
							if (
								value === "all" ||
								value === "plain" ||
								value === "multiple" ||
								value === "bundle"
							) {
								setKind(value);
								setPage(1);
							}
						}}
						aria-label={w("产品类型筛选", "Product type")}
					>
						{(
							[
								{ kind: "all", label: w("全部产品", "All products") },
								{ kind: "plain", label: w("无规格产品", "Standard") },
								{ kind: "multiple", label: w("多规格产品", "Variants") },
								{ kind: "bundle", label: w("组合产品", "Bundles") },
							] as const
						).map((option) => (
							<ToggleGroupItem key={option.kind} value={option.kind}>
								{option.label}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
					{query.isPending ? (
						<p>正在加载产品…</p>
					) : query.isError ? (
						<Alert>
							<AlertDescription>
								产品加载失败：{query.error.message}
								<Button variant="outline" onClick={() => void query.refetch()}>
									重试
								</Button>
							</AlertDescription>
						</Alert>
					) : (
						<>
							<SimpleTable
								variant="list"
								columns={[
									{ header: w("产品图片", "Image") },
									{ header: w("产品名称", "Product name") },
									{ header: w("产品编号", "Product code") },
									{ header: w("中文名称", "Chinese name") },
									{ header: w("型号", "Model") },
									{ header: w("产品规格", "Specification") },
									{ header: w("操作", "Actions") },
								]}
							>
								{query.data.rows.length === 0 ? (
									<SimpleTableRow>
										<TableCell colSpan={7}>
											<ListEmpty
												title={
													q ||
													kind !== "all" ||
													categoryFilter !== undefined ||
													page > 1
														? w("没有符合条件的产品", "No matching products")
														: w("暂无产品", "No products yet")
												}
												description={
													q ||
													kind !== "all" ||
													categoryFilter !== undefined ||
													page > 1
														? w(
																"可以调整搜索或分类条件",
																"Try another search or category",
															)
														: w(
																"当前可见范围内还没有产品",
																"There are no products in your current scope",
															)
												}
											/>
										</TableCell>
									</SimpleTableRow>
								) : (
									query.data.rows.map((product) => (
										<SimpleTableRow
											key={product.id}
											clickable
											onClick={(event) =>
												openProduct(
													product.id,
													event.currentTarget.querySelector("button"),
												)
											}
										>
											<TableCell>
												{product.thumbnail ? (
													<img
														alt=""
														className="size-9 rounded object-cover"
														src={productImageUrl(product.thumbnail, 120)}
													/>
												) : (
													<span className="text-muted-foreground">—</span>
												)}
											</TableCell>
											<TableCell>
												<Button
													variant="ghost"
													aria-label={`查看产品 ${product.name}`}
													onClick={(event) => {
														event.stopPropagation();
														openProduct(product.id, event.currentTarget);
													}}
												>
													{product.name}
												</Button>
											</TableCell>
											<TableCell>{product.code}</TableCell>
											<TableCell>{product.chineseName || "—"}</TableCell>
											<TableCell>{product.model || "—"}</TableCell>
											<TableCell>
												{product.isBundle
													? "组合产品"
													: product._count.variants > 0
														? `${product._count.variants} 个规格`
														: "无规格"}
											</TableCell>
											<TableCell>
												<div className="flex items-center gap-1">
													<Button
														onClick={(event) => {
															event.stopPropagation();
															openProduct(product.id, event.currentTarget);
														}}
														size="sm"
														type="button"
														variant="ghost"
													>
														{canEdit ? "编辑" : "查看"}
													</Button>
													{canDelete && (
														<DropdownMenu>
															<DropdownMenuTrigger asChild>
																<Button
																	aria-label={`更多操作 ${product.name}`}
																	onClick={(event) => event.stopPropagation()}
																	size="sm"
																	type="button"
																	variant="ghost"
																>
																	更多
																</Button>
															</DropdownMenuTrigger>
															<DropdownMenuContent align="end">
																<DropdownMenuItem
																	onSelect={() =>
																		setPendingDelete({
																			id: product.id,
																			version: product.version,
																			name: product.name,
																		})
																	}
																>
																	删除
																</DropdownMenuItem>
															</DropdownMenuContent>
														</DropdownMenu>
													)}
												</div>
											</TableCell>
										</SimpleTableRow>
									))
								)}
							</SimpleTable>
							<div className="border-t pt-3">
								<TablePagination
									variant="pages"
									page={page}
									pageSize={pageSize}
									total={query.data.total}
									totalPages={Math.max(
										1,
										Math.ceil(query.data.total / pageSize),
									)}
									loading={query.isFetching}
									onPageChange={setPage}
									onPageSizeChange={(size) => {
										setPageSize(size);
										setPage(1);
									}}
									labels={{
										total: (value) => w(`共 ${value} 条`, `${value} total`),
										perPage: (size) => w(`${size} 条/页`, `${size} / page`),
										pageSize: w("每页条数", "Rows per page"),
										jump: w("跳至", "Go to"),
										page: w("页", "Page"),
										previous: w("上一页", "Previous"),
										next: w("下一页", "Next"),
									}}
								/>
							</div>
						</>
					)}
				</div>
			</div>
			<Sheet
				open={selected !== null}
				onOpenChange={(open) => {
					if (!open && !detailPending) setSelected(null);
				}}
			>
				<SheetContent
					size="workspace"
					showCloseButton={!detailPending}
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						if (detailTrigger.current?.isConnected)
							detailTrigger.current.focus();
						else document.getElementById(searchId)?.focus();
					}}
				>
					<SheetHeader>
						<SheetTitle>产品基本信息</SheetTitle>
						<SheetDescription>查看产品资料与基本信息</SheetDescription>
					</SheetHeader>
					<SheetBody>
						{selected && (
							<ProductDetail
								key={selected}
								id={selected}
								canEdit={canEdit}
								canEditCode={canEditCode}
								canDelete={canDelete}
								onWorking={setDetailPending}
								onSaved={() => setSelected(null)}
								onDeleted={() => setSelected(null)}
							/>
						)}
					</SheetBody>
				</SheetContent>
			</Sheet>
			<AlertDialog
				open={pendingDelete !== null}
				onOpenChange={(open) => {
					if (!open) setPendingDelete(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>删除这个产品？</AlertDialogTitle>
						<AlertDialogDescription>
							{pendingDelete?.name ?? ""} 的产品信息和图片都会移除，无法恢复。
						</AlertDialogDescription>
					</AlertDialogHeader>
					{removeProduct.isError && (
						<Alert>
							<AlertDescription>
								删除失败：{removeProduct.error?.message}
							</AlertDescription>
						</Alert>
					)}
					<AlertDialogFooter>
						<AlertDialogCancel disabled={removeProduct.isPending}>
							取消
						</AlertDialogCancel>
						<AlertDialogAction
							disabled={removeProduct.isPending}
							onClick={async (event) => {
								event.preventDefault();
								if (!pendingDelete) return;
								try {
									await removeProduct.mutateAsync({
										id: pendingDelete.id,
										version: pendingDelete.version,
									});
									setPendingDelete(null);
									void queryClient.invalidateQueries({
										queryKey: trpc.products.list.queryKey(),
									});
									void queryClient.invalidateQueries({
										queryKey: trpc.products.categoryCounts.queryKey(),
									});
								} catch {
									return;
								}
							}}
						>
							{removeProduct.isPending ? "正在删除…" : "确认删除"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</ListWorkspace>
	);
}

function csvCell(value: string): string {
	const text = String(value ?? "");
	return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

type BasicInformation = {
	code: string;
	name: string;
	chineseName: string;
	model: string;
	description: string;
	notes: string;
	link: string;
};

function ProductDetail({
	id,
	canEdit,
	canEditCode,
	canDelete = false,
	onSaved,
	onDeleted,
	onWorking,
}: {
	id: string;
	canEdit: boolean;
	canEditCode: boolean;
	canDelete?: boolean;
	onSaved: () => void;
	onDeleted?: () => void;
	onWorking: (pending: boolean) => void;
}) {
	const trpc = useTRPC();
	const [basicDirty, setBasicDirty] = useState(false);
	const [basicRevision, setBasicRevision] = useState(0);
	const [basicBusy, setBasicBusy] = useState(false);
	const [variantBusy, setVariantBusy] = useState(false);
	const [editingVariant, setEditingVariant] = useState<string | null>(null);
	const [editorRevision, setEditorRevision] = useState(0);
	const query = useQuery({
		...trpc.products.detail.queryOptions({ id }),
		staleTime: 0,
		refetchOnWindowFocus: false,
	});
	const toggleVariant = useMutation({
		...trpc.products.updateVariant.mutationOptions(),
		retry: false,
		onMutate: () => {
			onWorking(true);
			return undefined;
		},
		onSettled: () => {
			onWorking(false);
		},
		onSuccess: async () => {
			await query.refetch();
		},
	});
	if (query.isPending) return <p>正在加载产品详情…</p>;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>
					详情读取失败：{query.error.message}
					<Button variant="outline" onClick={() => void query.refetch()}>
						重试
					</Button>
				</AlertDescription>
			</Alert>
		);
	return (
		<FieldGroup>
			<ProductForm
				key={`${id}:${query.data.version}:${basicRevision}`}
				id={id}
				version={query.data.version}
				initial={query.data}
				initialPricing={query.data.pricing}
				initialCost={query.data.cost}
				initialLogistics={query.data.logistics}
				initialCustoms={query.data.customs}
				initialCustomAttributes={query.data.customAttributes}
				initialCategoryId={query.data.categoryId}
				initialCategoryAttributes={query.data.categoryAttributes}
				initialImages={query.data.images}
				canEdit={
					canEdit &&
					!variantBusy &&
					!toggleVariant.isPending &&
					editingVariant === null
				}
				canEditCode={canEditCode}
				canDelete={canDelete}
				onDeleted={onDeleted}
				onDirty={() => setBasicDirty(true)}
				onSaved={() => {
					if (!variantBusy && !toggleVariant.isPending) onSaved();
				}}
				onWorking={(pending) => {
					setBasicBusy(pending);
					onWorking(pending);
				}}
				closeDisabled={variantBusy || toggleVariant.isPending}
				onReload={() =>
					void query.refetch().then((result) => {
						if (!result.isError) {
							setBasicRevision((revision) => revision + 1);
							setBasicDirty(false);
						}
					})
				}
			/>
			{!query.data.isBundle && (
				<Field>
					<FieldLabel>规格明细</FieldLabel>
					{basicDirty && (
						<p>基本信息有未保存的修改，请先保存后再更改规格状态。</p>
					)}
					{toggleVariant.isError && (
						<Alert>
							<AlertDescription>
								规格状态保存未确认：{toggleVariant.error.message}
								<Button
									variant="outline"
									disabled={basicDirty || query.isFetching}
									onClick={async () => {
										const result = await query.refetch();
										if (!result.isError) toggleVariant.reset();
									}}
								>
									重新加载规格明细
								</Button>
							</AlertDescription>
						</Alert>
					)}
					<p>共 {query.data.variants?.length ?? 0} 个规格组合</p>
					<SimpleTable
						columns={[
							{ header: "序号" },
							{ header: "规格" },
							{ header: "备注" },
							{ header: "描述" },
							{ header: "含税成本价" },
							{ header: "状态" },
							...(canEdit ? [{ header: "操作" }] : []),
						]}
					>
						{(query.data.variants ?? []).length === 0 ? (
							<SimpleTableRow>
								<TableCell colSpan={canEdit ? 7 : 6}>暂无规格明细</TableCell>
							</SimpleTableRow>
						) : (
							query.data.variants.map((variant) => (
								<SimpleTableRow key={variant.id}>
									<TableCell>{variant.position + 1}</TableCell>
									<TableCell>
										{variant.selections
											.map(
												(selection) =>
													`${selection.specification.name}：${selection.value.name}`,
											)
											.join(" / ")}
									</TableCell>
									<TableCell>{variant.notes || "—"}</TableCell>
									<TableCell>{variant.description || "—"}</TableCell>
									<TableCell>
										{variant.costPrice == null
											? "—"
											: `${variant.costPrice} ${variant.costCurrency ?? ""}`}
									</TableCell>
									<TableCell>
										{canEdit && (
											<Checkbox
												aria-label={`启用规格 ${variant.position + 1}`}
												checked={variant.enabled}
												disabled={
													basicDirty ||
													basicBusy ||
													editingVariant !== null ||
													toggleVariant.isPending ||
													toggleVariant.isError ||
													query.isFetching
												}
												onCheckedChange={(checked) => {
													if (typeof checked === "boolean")
														toggleVariant.mutate({
															productId: id,
															productVersion: query.data.version,
															id: variant.id,
															version: variant.version,
															enabled: checked,
														});
												}}
											/>
										)}
										{variant.enabled ? "启用" : "停用"}
									</TableCell>
									{canEdit && (
										<TableCell>
											<Button
												variant="outline"
												disabled={
													basicDirty ||
													basicBusy ||
													toggleVariant.isPending ||
													toggleVariant.isError ||
													editingVariant !== null ||
													query.isFetching
												}
												onClick={() => setEditingVariant(variant.id)}
											>
												编辑规格 {variant.position + 1}
											</Button>
										</TableCell>
									)}
								</SimpleTableRow>
							))
						)}
					</SimpleTable>
					{canEdit &&
						query.data.variants
							.filter((variant) => variant.id === editingVariant)
							.map((variant) => (
								<ProductVariantEditor
									key={`${variant.id}:${query.data.version}:${variant.version}:${editorRevision}`}
									productId={id}
									productVersion={query.data.version}
									variant={variant}
									onWorking={(pending) => {
										setVariantBusy(pending);
										onWorking(pending);
									}}
									onSaved={async () => {
										const result = await query.refetch();
										if (!result.isError) setEditingVariant(null);
									}}
									onReload={async () => {
										const result = await query.refetch();
										if (!result.isError)
											setEditorRevision((value) => value + 1);
									}}
									onClose={() => setEditingVariant(null)}
								/>
							))}
				</Field>
			)}
			{query.data.isBundle && (
				<Field>
					<FieldLabel>子产品</FieldLabel>
					<SimpleTable
						columns={[
							{ header: "序号" },
							{ header: "产品编号" },
							{ header: "产品名称" },
							{ header: "类型" },
							{ header: "规格（当前）" },
							{ header: "含税成本价（创建时）" },
						]}
					>
						{(query.data.bundleItems ?? []).map((item) => (
							<SimpleTableRow key={item.id}>
								<TableCell>{item.position + 1}</TableCell>
								<TableCell>{item.codeSnapshot}</TableCell>
								<TableCell>{item.nameSnapshot}</TableCell>
								<TableCell>
									{item.childVariantId ? "产品规格" : "无规格产品"}
								</TableCell>
								<TableCell>
									{item.variant?.selections
										.map(
											(selection) =>
												`${selection.specification.name}：${selection.value.name}`,
										)
										.join(" / ") || "—"}
								</TableCell>
								<TableCell>
									{item.costPriceSnapshot == null
										? "—"
										: `${item.costPriceSnapshot} ${item.costCurrencySnapshot ?? ""}`}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				</Field>
			)}
			{canEdit &&
				!query.data.isBundle &&
				(query.data.variants?.length ?? 0) === 0 && (
					<ProductVariantBuilder
						productId={id}
						version={query.data.version}
						disabled={basicDirty || basicBusy}
						busy={basicBusy}
						onWorking={(pending) => {
							setVariantBusy(pending);
							onWorking(pending);
						}}
						onSaved={() => query.refetch()}
					/>
				)}
			<ProductSupplierComparison productId={id} />
		</FieldGroup>
	);
}

function ProductForm({
	initialPricing = null,
	initialCost = null,
	initialLogistics = null,
	initialCustoms = null,
	initialCustomAttributes = [],
	initialCategoryId = null,
	initialCategoryAttributes = [],
	initialImages = [],
	id,
	version = 1,
	initial,
	canEdit,
	canEditCode,
	canDelete = false,
	onDeleted,
	onSaved,
	onReload,
	onDirty,
	onWorking,
	multiple = false,
	bundle = false,
	closeDisabled = false,
}: {
	id?: string;
	version?: number;
	initial: BasicInformation;
	initialPricing?: Parameters<typeof pricingDraft>[0];
	initialCost?: Parameters<typeof costDraft>[0];
	initialLogistics?: Parameters<typeof logisticsDraft>[0];
	initialCustoms?: Parameters<typeof customsDraft>[0];
	initialCustomAttributes?: Parameters<typeof customAttributesDraft>[0];
	initialCategoryId?: string | null;
	initialCategoryAttributes?: CategoryAttributeRows;
	initialImages?: { id: string; src: string }[];
	canEdit: boolean;
	canEditCode: boolean;
	canDelete?: boolean;
	onDeleted?: () => void;
	onSaved: () => void;
	onReload?: () => void;
	onDirty?: () => void;
	onWorking?: (pending: boolean) => void;
	multiple?: boolean;
	bundle?: boolean;
	closeDisabled?: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [images, setImages] =
		useState<{ id: string; src: string }[]>(initialImages);
	const [categoryId, setCategoryId] = useState(initialCategoryId);
	const [categoryAttributes, setCategoryAttributes] = useState(
		initialCategoryAttributes,
	);
	const [categoryAttributesChanged, setCategoryAttributesChanged] =
		useState(false);
	const categories = useQuery({
		...trpc.products.categoryCatalog.queryOptions({}),
		staleTime: 0,
	});
	const selectedCategory = categories.data?.nodes.find(
		(node) => node.id === categoryId,
	);
	const retiredAttributes = selectedCategory
		? categoryAttributes.filter(
				(row) => !selectedCategory.attributeNames.includes(row.name),
			)
		: [];
	const categoryAttributeRows = selectedCategory
		? categoryAttributeDraft(
				selectedCategory.attributeNames,
				categoryAttributes,
			)
		: categoryAttributes;
	const [axes, setAxes] = useState<SpecificationAxis[]>([]);
	const [children, setChildren] = useState<BundleSelection[]>([]);
	const [priceDraft, setPriceDraft] = useState(() =>
		pricingDraft(initialPricing),
	);
	const price = parsePricingDraft(priceDraft);
	const [costFields, setCostFields] = useState(() => costDraft(initialCost));
	const cost = parseCostDraft(costFields);
	const [logisticsFields, setLogisticsFields] = useState(() =>
		logisticsDraft(initialLogistics),
	);
	const logistics = parseLogisticsDraft(logisticsFields);
	const [customsFields, setCustomsFields] = useState(() =>
		customsDraft(initialCustoms),
	);
	const customs = parseCustomsDraft(customsFields);
	const [attributeFields, setAttributeFields] = useState(() =>
		customAttributesDraft(initialCustomAttributes),
	);
	const attributes = parseCustomAttributesDraft(attributeFields);
	const [previewPage, setPreviewPage] = useState(1);
	const combinationCount = axes.length
		? axes.reduce((count, axis) => count * axis.valueIds.length, 1)
		: 0;
	const preview = useQuery({
		...trpc.products.previewVariants.queryOptions({ axes }),
		enabled:
			multiple &&
			combinationCount > 0 &&
			combinationCount <= 1000 &&
			axes.length <= 32,
		staleTime: 0,
	});
	const [information, setInformation] = useState<BasicInformation>({
		code: initial.code,
		name: initial.name,
		chineseName: initial.chineseName,
		model: initial.model,
		description: initial.description,
		notes: initial.notes,
		link: initial.link,
	});
	const update = useMutation({
		...trpc.products.update.mutationOptions(),
		retry: false,
	});
	const create = useMutation({
		...trpc.products.create.mutationOptions(),
		retry: false,
	});
	const saving = update.isPending || create.isPending;
	const saveFailed = update.isError || create.isError;
	const saveError = update.error ?? create.error;
	const remove = useMutation({
		...trpc.products.remove.mutationOptions(),
		retry: false,
	});
	const [deleteOpen, setDeleteOpen] = useState(false);
	const updateConflicted =
		!!id && update.isError && update.error.data?.code === "CONFLICT";
	const requiresPreview =
		(multiple || bundle) &&
		create.isError &&
		create.error.data?.code === "CONFLICT";
	const fieldId = useId();
	const fields = [
		{ key: "code", label: "产品编号", max: 100 },
		{ key: "name", label: "产品名称", max: 500 },
		{ key: "chineseName", label: "中文名称", max: 500 },
		{ key: "model", label: "型号", max: 500 },
		{ key: "description", label: "描述", max: 20000 },
		{ key: "notes", label: "备注", max: 20000 },
		{ key: "link", label: "产品链接", max: 2048 },
	] as const;
	return (
		<form
			onChange={onDirty}
			onSubmit={async (event) => {
				event.preventDefault();
				if (
					!canEdit ||
					saving ||
					!price.success ||
					!cost.success ||
					!logistics.success ||
					!customs.success ||
					!attributes.success ||
					(categoryAttributesChanged && retiredAttributes.length > 0) ||
					requiresPreview ||
					updateConflicted ||
					(bundle && children.length === 0) ||
					(multiple &&
						(!preview.data ||
							preview.isFetching ||
							preview.isError ||
							combinationCount === 0 ||
							combinationCount > 1000 ||
							axes.length > 32))
				)
					return;
				const { code, ...rest } = information;
				onWorking?.(true);
				try {
					if (id)
						await update.mutateAsync({
							mode: "update",
							...(categoryId !== initialCategoryId ? { categoryId } : {}),
							...(categoryAttributesChanged ? { categoryAttributes } : {}),
							id,
							version,
							information: { ...rest, ...(canEditCode ? { code } : {}) },
							pricing: price.data,
							cost: cost.data,
							logistics: logistics.data,
							customs: customs.data,
							customAttributes: attributes.data,
							images,
						});
					else
						await create.mutateAsync({
							mode: "create",
							categoryId,
							categoryAttributes,
							cost: cost.data,
							logistics: logistics.data,
							customs: customs.data,
							customAttributes: attributes.data,
							images,
							pricing: price.data,
							information: { ...rest, ...(canEditCode ? { code } : {}) },
							...(bundle
								? {
										children: children.map((item) =>
											item.kind === "product"
												? {
														kind: item.kind,
														productId: item.productId,
														productVersion: item.productVersion,
													}
												: {
														kind: item.kind,
														productId: item.productId,
														productVersion: item.productVersion,
														variantId: item.variantId,
														variantVersion: item.variantVersion,
													},
										),
									}
								: {}),
							...(multiple
								? {
										axes: axes.map((axis) => ({
											...axis,
											specificationVersion:
												preview.data?.rows[0]?.find(
													(value) =>
														value.specificationId === axis.specificationId,
												)?.specificationVersion ?? 0,
										})),
									}
								: {}),
						});
					void client.invalidateQueries({
						queryKey: trpc.products.list.queryKey(),
					});
					if (id)
						void client.invalidateQueries({
							queryKey: trpc.products.detail.queryKey({ id }),
						});
					onSaved();
				} catch {
					return;
				} finally {
					onWorking?.(false);
				}
			}}
		>
			<FormLayout>
				<FormSection title="产品图片">
					<ProductImageEditor
						disabled={!canEdit || saving || updateConflicted}
						images={images}
						onChange={(next) => {
							setImages(next);
							onDirty?.();
						}}
					/>
				</FormSection>
				<FormSection title="基本信息">
					<FormGrid>
						{categories.isPending ? (
							<p>正在加载产品分类…</p>
						) : categories.isError ? (
							<Alert>
								<AlertDescription>
									分类加载失败：{categories.error.message}
									<Button
										type="button"
										variant="outline"
										disabled={saving}
										onClick={() => void categories.refetch()}
									>
										重新加载分类
									</Button>
								</AlertDescription>
							</Alert>
						) : (
							<ProductCategorySelector
								nodes={categories.data.nodes}
								value={categoryId}
								disabled={!canEdit || saving || updateConflicted}
								onChange={(value) => {
									setCategoryId(value);
									setCategoryAttributes((previous) =>
										categoryAttributeDraft(
											categories.data.nodes.find((node) => node.id === value)
												?.attributeNames ?? [],
											previous,
										),
									);
									setCategoryAttributesChanged(true);
									onDirty?.();
								}}
							/>
						)}
						{fields.map((field) => (
							<FormField
								key={field.key}
								span={
									field.key === "description" ||
									field.key === "notes" ||
									field.key === "link"
										? "full"
										: "auto"
								}
							>
								<FormFieldLabel
									required={
										field.key === "name" || (field.key === "code" && !!id)
									}
									htmlFor={`${fieldId}-${field.key}`}
								>
									{field.label}
								</FormFieldLabel>
								{!canEdit || (field.key === "code" && !canEditCode) ? (
									<ReadOnlyValue id={`${fieldId}-${field.key}`}>
										{information[field.key]}
									</ReadOnlyValue>
								) : field.key === "description" || field.key === "notes" ? (
									<Textarea
										id={`${fieldId}-${field.key}`}
										value={information[field.key]}
										maxLength={field.max}
										disabled={!canEdit || saving}
										onChange={(event) =>
											setInformation((value) => ({
												...value,
												[field.key]: event.target.value,
											}))
										}
									/>
								) : (
									<Input
										id={`${fieldId}-${field.key}`}
										type={field.key === "link" ? "url" : "text"}
										value={information[field.key]}
										maxLength={field.max}
										required={
											field.key === "name" || (field.key === "code" && !!id)
										}
										placeholder={
											field.key === "code" && !id ? "留空时自动生成" : undefined
										}
										disabled={
											!canEdit ||
											(field.key === "code" && !canEditCode) ||
											saving
										}
										onChange={(event) =>
											setInformation((value) => ({
												...value,
												[field.key]: event.target.value,
											}))
										}
									/>
								)}
							</FormField>
						))}
					</FormGrid>
				</FormSection>
				{retiredAttributes.length > 0 && (
					<Alert>
						<AlertDescription>
							分类模板已更新，以下原属性仍保留：
							{retiredAttributes.map((row) => (
								<p key={row.name}>
									{row.name}：{row.value}
								</p>
							))}
							应用当前模板会移除这些原属性。修改分类属性后，请先应用当前模板再保存。
							<Button
								type="button"
								variant="outline"
								disabled={!canEdit || saving || updateConflicted}
								onClick={() => {
									setCategoryAttributes(categoryAttributeRows);
									setCategoryAttributesChanged(true);
									onDirty?.();
								}}
							>
								应用当前模板
							</Button>
						</AlertDescription>
					</Alert>
				)}
				{categoryAttributeRows.length > 0 && (
					<ProductCategoryAttributesEditor
						rows={categoryAttributeRows}
						choices={selectedCategory?.attributeChoices}
						disabled={!canEdit || saving || updateConflicted}
						onChange={(rows) => {
							setCategoryAttributes([...rows, ...retiredAttributes]);
							setCategoryAttributesChanged(true);
							onDirty?.();
						}}
					/>
				)}
				<ProductCostEditor
					draft={costFields}
					disabled={!canEdit || saving}
					onChange={(draft) => {
						setCostFields(draft);
						onDirty?.();
					}}
				/>
				<ProductLogisticsEditor
					draft={logisticsFields}
					disabled={!canEdit || saving}
					onChange={(draft) => {
						setLogisticsFields(draft);
						onDirty?.();
					}}
				/>
				<ProductCustomsEditor
					draft={customsFields}
					disabled={!canEdit || saving}
					onChange={(draft) => {
						setCustomsFields(draft);
						onDirty?.();
					}}
				/>
				<ProductCustomAttributesEditor
					draft={attributeFields}
					disabled={!canEdit || saving}
					onChange={(draft) => {
						setAttributeFields(draft);
						onDirty?.();
					}}
				/>
				<ProductPricingEditor
					draft={priceDraft}
					disabled={!canEdit || saving}
					onChange={(draft) => {
						setPriceDraft(draft);
						onDirty?.();
					}}
				/>
				{bundle && (
					<ProductBundleSelector
						selected={children}
						conflicted={requiresPreview}
						onRevalidated={() => create.reset()}
						disabled={saving}
						onChange={setChildren}
					/>
				)}
				{multiple && (
					<>
						<ProductSpecificationSelector
							axes={axes}
							disabled={saving}
							onChange={(next) => {
								setAxes(next);
								setPreviewPage(1);
							}}
						/>
						{combinationCount === 0 ? (
							<p>请选择规格值，最多 1000 个 SKU。</p>
						) : combinationCount > 1000 || axes.length > 32 ? (
							<Alert>
								<AlertDescription>
									规格组合超出支持范围，请减少所选规格值。
								</AlertDescription>
							</Alert>
						) : preview.isPending ? (
							<p>正在预览规格组合…</p>
						) : preview.isError ? (
							<Alert>
								<AlertDescription>
									规格预览失败：{preview.error.message}
									<Button
										type="button"
										variant="outline"
										onClick={() => void preview.refetch()}
									>
										重新预览
									</Button>
								</AlertDescription>
							</Alert>
						) : (
							preview.data && (
								<Field>
									<FieldLabel>规格明细预览（{preview.data.total}）</FieldLabel>
									<SimpleTable
										columns={[{ header: "序号" }, { header: "规格" }]}
									>
										{preview.data.rows
											.slice((previewPage - 1) * 50, previewPage * 50)
											.map((row, index) => (
												<SimpleTableRow
													key={row.map((value) => value.valueId).join(":")}
												>
													<TableCell>
														{(previewPage - 1) * 50 + index + 1}
													</TableCell>
													<TableCell>
														{row
															.map(
																(value) =>
																	`${value.specificationName}：${value.valueName}`,
															)
															.join(" / ")}
													</TableCell>
												</SimpleTableRow>
											))}
									</SimpleTable>
									<Button
										type="button"
										variant="outline"
										disabled={previewPage === 1 || saving}
										onClick={() => setPreviewPage((value) => value - 1)}
									>
										上一页
									</Button>
									<span>第 {previewPage} 页</span>
									<Button
										type="button"
										variant="outline"
										disabled={previewPage * 50 >= preview.data.total || saving}
										onClick={() => setPreviewPage((value) => value + 1)}
									>
										下一页
									</Button>
								</Field>
							)
						)}
					</>
				)}
				{saveFailed && (
					<Alert>
						<AlertDescription>
							保存失败：{saveError?.message}
							{multiple && saveError?.data?.code === "CONFLICT" && (
								<Button
									type="button"
									variant="outline"
									disabled={saving || preview.isFetching}
									onClick={async () => {
										const result = await preview.refetch();
										if (!result.isError) create.reset();
									}}
								>
									重新预览规格
								</Button>
							)}
							{onReload && saveError?.data?.code === "CONFLICT" && (
								<>
									<p>
										重新加载将放弃当前未保存的分类、分类属性、基本信息、价格、成本、物流、报关和自定义属性修改。
									</p>
									<Button
										type="button"
										variant="outline"
										disabled={saving}
										onClick={onReload}
									>
										重新加载产品
									</Button>
								</>
							)}
						</AlertDescription>
					</Alert>
				)}
				<SheetFooter>
					{id && canDelete && (
						<Button
							className="mr-auto"
							disabled={saving || remove.isPending}
							onClick={() => setDeleteOpen(true)}
							type="button"
							variant="outline"
						>
							删除产品
						</Button>
					)}
					{canEdit && (
						<Button
							type="submit"
							disabled={
								saving ||
								requiresPreview ||
								updateConflicted ||
								!price.success ||
								!cost.success ||
								!logistics.success ||
								!customs.success ||
								!attributes.success ||
								(categoryAttributesChanged && retiredAttributes.length > 0) ||
								(bundle && children.length === 0) ||
								(multiple &&
									(!preview.data ||
										preview.isFetching ||
										preview.isError ||
										combinationCount === 0 ||
										combinationCount > 1000 ||
										axes.length > 32))
							}
						>
							{saving ? "正在保存…" : "保存"}
						</Button>
					)}
					<Button
						type="button"
						variant="outline"
						disabled={saving || closeDisabled}
						onClick={onSaved}
					>
						关闭
					</Button>
				</SheetFooter>
				{id && canDelete && (
					<AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
						<AlertDialogContent>
							<AlertDialogHeader>
								<AlertDialogTitle>删除这个产品？</AlertDialogTitle>
								<AlertDialogDescription>
									删除后产品信息与图片都会移除，无法恢复。
								</AlertDialogDescription>
							</AlertDialogHeader>
							{remove.isError && (
								<Alert>
									<AlertDescription>
										删除失败：{remove.error?.message}
									</AlertDescription>
								</Alert>
							)}
							<AlertDialogFooter>
								<AlertDialogCancel disabled={remove.isPending}>
									取消
								</AlertDialogCancel>
								<AlertDialogAction
									disabled={remove.isPending}
									onClick={async (event) => {
										event.preventDefault();
										try {
											await remove.mutateAsync({ id, version });
											void client.invalidateQueries({
												queryKey: trpc.products.list.queryKey(),
											});
											setDeleteOpen(false);
											onDeleted?.();
										} catch {
											return;
										}
									}}
								>
									{remove.isPending ? "正在删除…" : "确认删除"}
								</AlertDialogAction>
							</AlertDialogFooter>
						</AlertDialogContent>
					</AlertDialog>
				)}
			</FormLayout>
		</form>
	);
}

function productImageUrl(src: string, width: number): string {
	if (src.startsWith("/api/product-images/"))
		return `${src}?variant=${width <= 240 ? "thumb" : "full"}`;
	try {
		if (new URL(src).hostname.endsWith("aliyuncs.com"))
			return `${src}${src.includes("?") ? "&" : "?"}x-oss-process=image/resize,w_${width}`;
	} catch {
		return src;
	}
	return src;
}

async function encodeProductImage(
	bitmap: ImageBitmap,
	width: number,
	height: number,
	quality: number,
): Promise<Blob> {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("当前浏览器不支持图片处理");
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, width, height);
	context.drawImage(bitmap, 0, 0, width, height);
	return await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) resolve(blob);
				else reject(new Error("图片编码失败"));
			},
			"image/jpeg",
			quality,
		);
	});
}

async function uploadProductImageFile(
	file: File,
): Promise<{ id: string; src: string }> {
	const bitmap = await createImageBitmap(file);
	try {
		const scale = Math.min(1, 1200 / bitmap.width);
		const fullWidth = Math.max(1, Math.round(bitmap.width * scale));
		const fullHeight = Math.max(1, Math.round(bitmap.height * scale));
		const full = await encodeProductImage(bitmap, fullWidth, fullHeight, 0.85);
		const thumbWidth = Math.min(160, fullWidth);
		const thumbHeight = Math.max(
			1,
			Math.round((fullHeight / fullWidth) * thumbWidth),
		);
		const thumb = await encodeProductImage(
			bitmap,
			thumbWidth,
			thumbHeight,
			0.8,
		);
		const body = new FormData();
		body.set("file", full, "image.jpg");
		body.set("thumb", thumb, "thumb.jpg");
		const response = await fetch("/api/product-images", {
			method: "POST",
			body,
			credentials: "same-origin",
		});
		if (!response.ok) throw new Error(`图片上传失败（${response.status}）`);
		const data = (await response.json()) as { id?: unknown; src?: unknown };
		if (typeof data.id !== "string" || typeof data.src !== "string")
			throw new Error("图片上传返回无效");
		return { id: data.id, src: data.src };
	} finally {
		bitmap.close?.();
	}
}

function ProductImageEditor({
	images,
	disabled,
	onChange,
}: {
	images: { id: string; src: string }[];
	disabled: boolean;
	onChange: (next: { id: string; src: string }[]) => void;
}) {
	const inputId = useId();
	const [uploading, setUploading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	function moveImage(index: number, delta: number) {
		const target = index + delta;
		if (target < 0 || target >= images.length) return;
		const next = [...images];
		const [picked] = next.splice(index, 1);
		if (!picked) return;
		next.splice(target, 0, picked);
		onChange(next);
	}

	function makeMainImage(index: number) {
		if (index === 0) return;
		const next = [...images];
		const [picked] = next.splice(index, 1);
		if (!picked) return;
		next.unshift(picked);
		onChange(next);
	}

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center gap-2">
				{images.map((image, index) => (
					<div
						className="relative size-24 overflow-hidden rounded-md border"
						key={image.id}
					>
						<img
							alt=""
							className="size-full object-cover"
							src={productImageUrl(image.src, 240)}
						/>
						{index === 0 && (
							<span className="absolute top-1 left-1 rounded bg-black/60 px-1 text-[10px] text-white">
								主图
							</span>
						)}
						<button
							aria-label="移除图片"
							className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-black/60 text-white text-xs"
							disabled={disabled}
							onClick={() =>
								onChange(images.filter((item) => item.id !== image.id))
							}
							type="button"
						>
							×
						</button>
						<div className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/50 py-0.5 text-white text-xs">
							<button
								aria-label="前移一位"
								className="px-1 disabled:opacity-30"
								disabled={disabled || index === 0}
								onClick={() => moveImage(index, -1)}
								type="button"
							>
								◀
							</button>
							<button
								aria-label="设为主图"
								className="px-1 disabled:opacity-30"
								disabled={disabled || index === 0}
								onClick={() => makeMainImage(index)}
								type="button"
							>
								★
							</button>
							<button
								aria-label="后移一位"
								className="px-1 disabled:opacity-30"
								disabled={disabled || index === images.length - 1}
								onClick={() => moveImage(index, 1)}
								type="button"
							>
								▶
							</button>
						</div>
					</div>
				))}
				<label
					className="flex size-24 cursor-pointer items-center justify-center rounded-md border border-dashed text-muted-foreground text-xs"
					htmlFor={inputId}
				>
					{uploading ? "上传中…" : "添加图片"}
				</label>
				<input
					accept="image/jpeg,image/png,image/webp"
					className="hidden"
					disabled={disabled || uploading}
					id={inputId}
					multiple
					type="file"
					onChange={async (event) => {
						const files = [...(event.target.files ?? [])];
						event.target.value = "";
						if (files.length === 0) return;
						setUploading(true);
						setError(null);
						try {
							const uploaded: { id: string; src: string }[] = [];
							for (const file of files)
								uploaded.push(await uploadProductImageFile(file));
							onChange([...images, ...uploaded]);
						} catch (uploadError) {
							setError(
								uploadError instanceof Error
									? uploadError.message
									: "图片上传失败",
							);
						} finally {
							setUploading(false);
						}
					}}
				/>
			</div>
			{error && <p className="text-destructive text-xs">{error}</p>}
		</div>
	);
}
