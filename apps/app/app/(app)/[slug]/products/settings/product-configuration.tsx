"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	ListFooter,
	ListSearch,
	ListSummary,
} from "@crm/ui/components/list-workspace";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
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
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Specification = {
	id: string;
	name: string;
	version: number;
	group: { id: string; name: string } | null;
	values: { id: string; name: string; position: number }[];
};

export function ProductConfiguration() {
	const { language } = useLanguage();
	const w = (zh: string, en: string) => localizeUiText(language, zh, en);
	const access = useAccess();
	const permission = access.permission;
	const manage =
		!!permission &&
		(permission.systemRole === "owner" ||
			permission.systemRole === "admin" ||
			!permission.enabled ||
			grantScopes(permission.grants, "product", "manage").includes("all"));
	if (access.pending)
		return (
			<p>
				{w("正在读取产品设置权限…", "Loading product settings permissions…")}
			</p>
		);
	if (!manage)
		return (
			<Alert>
				<AlertDescription>
					{access.reason}
					<Button variant="outline" onClick={() => void access.retry()}>
						{w("重试权限", "Retry permissions")}
					</Button>
				</AlertDescription>
			</Alert>
		);
	return (
		<Tabs
			className="min-w-0 gap-4"
			key={JSON.stringify(permission)}
			defaultValue="specifications"
		>
			<SettingsTabs
				aria-label={w("产品设置", "Product settings")}
				previousLabel={w("向左滚动标签", "Scroll tabs left")}
				nextLabel={w("向右滚动标签", "Scroll tabs right")}
			>
				<TabsTrigger value="specifications">
					{w("产品规格设置", "Specifications")}
				</TabsTrigger>
				<TabsTrigger value="groups">
					{w("规格分组管理", "Specification groups")}
				</TabsTrigger>
			</SettingsTabs>
			<TabsContent value="specifications" className="min-w-0">
				<SpecificationList />
			</TabsContent>
			<TabsContent value="groups" className="min-w-0">
				<SpecificationGroupList />
			</TabsContent>
		</Tabs>
	);
}

function SpecificationList() {
	const { language } = useLanguage();
	const w = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const [page, setPage] = useState(1);
	const [q, setQuery] = useState("");
	const [search, setSearch] = useState("");
	const [open, setOpen] = useState(false);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [valuesId, setValuesId] = useState<string | null>(null);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const [deleting, setDeleting] = useState<{
		id: string;
		name: string;
		version: number;
		count: number;
	} | null>(null);
	const client = useQueryClient();
	const remove = useMutation(
		trpc.products.deleteSpecification.mutationOptions(),
	);
	const query = useQuery({
		...trpc.products.specifications.queryOptions({ q, page, pageSize: 20 }),
		staleTime: 0,
	});
	const selected = query.data?.rows.find((row) => row.id === selectedId);
	const values = query.data?.rows.find((row) => row.id === valuesId);
	const id = useId();
	return (
		<div className="grid min-w-0 gap-4">
			<SettingsActionBar
				actions={
					<Button
						onClick={(event) => {
							rememberTrigger(event.currentTarget);
							setSelectedId(null);
							setOpen(true);
						}}
					>
						{w("新建规格", "New specification")}
					</Button>
				}
			>
				<ListSearch
					onSubmit={(event) => {
						event.preventDefault();
						setQuery(search.trim());
						setPage(1);
					}}
				>
					<Input
						aria-label={w("搜索规格类型", "Search specifications")}
						placeholder={w("搜索规格类型", "Search specifications")}
						id={id}
						value={search}
						maxLength={500}
						onChange={(event) => setSearch(event.target.value)}
					/>
					<Button type="submit">{w("搜索", "Search")}</Button>
				</ListSearch>
			</SettingsActionBar>
			{query.isPending ? (
				<p>{w("正在加载规格…", "Loading specifications…")}</p>
			) : query.isError ? (
				<Alert>
					<AlertDescription>
						{w("规格读取失败：", "Unable to load specifications: ")}
						{query.error.message}
						<Button variant="outline" onClick={() => void query.refetch()}>
							重试
						</Button>
					</AlertDescription>
				</Alert>
			) : (
				<>
					<ListSummary>
						{w("规格类型总数", "Total specifications")}: {query.data.total}
					</ListSummary>
					<SimpleTable
						density="settings"
						columns={[
							{ header: w("规格分组", "Group") },
							{ header: w("规格类型", "Specification") },
							{ header: w("规格值", "Values") },
							{ header: w("操作", "Actions"), align: "right" },
						]}
					>
						{query.data.rows.length === 0 ? (
							<SimpleTableRow>
								<TableCell colSpan={4}>
									<SettingsEmpty>
										{q || page > 1
											? w("没有符合条件的规格", "No matching specifications")
											: w("暂无规格", "No specifications yet")}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						) : (
							query.data.rows.map((row) => (
								<SimpleTableRow key={row.id}>
									<TableCell>
										{row.group?.name ?? w("未分组", "Ungrouped")}
									</TableCell>
									<TableCell>{row.name}</TableCell>
									<TableCell className="whitespace-normal wrap-anywhere">
										{row.values.map((value) => value.name).join("、")}
									</TableCell>
									<TableCell className="text-right">
										<SettingsRowActions>
											<Button
												variant="link"
												size="sm"
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													setSelectedId(row.id);
													setOpen(true);
												}}
											>
												{w("编辑", "Edit")} {row.name}
											</Button>
											<Button
												variant="link"
												size="sm"
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													setValuesId(row.id);
												}}
											>
												{w("规格值", "Values")} {row.name}
											</Button>
											<Button
												variant="destructive-link"
												size="sm"
												disabled={remove.isPending}
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													remove.reset();
													setDeleting({
														id: row.id,
														name: row.name,
														version: row.version,
														count: row.values.length,
													});
												}}
											>
												{w("删除规格类型", "Delete specification")} {row.name}
											</Button>
										</SettingsRowActions>
									</TableCell>
								</SimpleTableRow>
							))
						)}
					</SimpleTable>
					<ListFooter summary={`${w("页码", "Page")} ${page}`}>
						<Button
							variant="outline"
							disabled={page === 1 || query.isFetching}
							onClick={() => setPage((value) => value - 1)}
						>
							{w("上一页", "Previous")}
						</Button>
						<Button
							variant="outline"
							disabled={page * 20 >= query.data.total || query.isFetching}
							onClick={() => setPage((value) => value + 1)}
						>
							{w("下一页", "Next")}
						</Button>
					</ListFooter>
				</>
			)}
			<AlertDialog
				open={!!deleting}
				onOpenChange={(visible) => {
					if (!visible && !remove.isPending) setDeleting(null);
				}}
			>
				<AlertDialogContent onCloseAutoFocus={restoreFocus}>
					<AlertDialogHeader>
						<AlertDialogTitle>删除规格类型？</AlertDialogTitle>
						<AlertDialogDescription>
							确认删除“{deleting?.name}”及其全部 {deleting?.count}{" "}
							个规格值。此操作无法撤销。
						</AlertDialogDescription>
					</AlertDialogHeader>
					{remove.isError && (
						<Alert>
							<AlertDescription>
								删除失败：{remove.error.message}
								<Button
									variant="outline"
									disabled={remove.isPending}
									onClick={() => {
										setDeleting(null);
										void query.refetch();
									}}
								>
									重新读取规格
								</Button>
							</AlertDescription>
						</Alert>
					)}
					<AlertDialogFooter>
						<Button
							variant="outline"
							disabled={remove.isPending}
							onClick={() => setDeleting(null)}
						>
							取消删除类型
						</Button>
						<Button
							variant="destructive"
							disabled={remove.isPending}
							onClick={async () => {
								if (!deleting || remove.isPending) return;
								try {
									await remove.mutateAsync({
										id: deleting.id,
										version: deleting.version,
									});
									setDeleting(null);
									setPage(1);
									void client.invalidateQueries({
										queryKey: trpc.products.specifications.queryKey(),
									});
								} catch {
									return;
								}
							}}
						>
							确认删除类型
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
			<Sheet open={open} onOpenChange={setOpen}>
				<SheetContent size="lg" onCloseAutoFocus={restoreFocus}>
					<SheetHeader>
						<SheetTitle>
							{selectedId ? "编辑产品规格" : "添加产品规格"}
						</SheetTitle>
						<SheetDescription>
							规格类型跨分组不能重名；规格值按填写顺序保存
						</SheetDescription>
					</SheetHeader>
					<SheetBody>
						{open && (!selectedId || selected) ? (
							<CreateSpecification
								key={selected ? `${selected.id}:${selected.version}` : "create"}
								existing={selected}
								onReload={() => void query.refetch()}
								onClose={() => setOpen(false)}
							/>
						) : (
							open && (
								<Alert>
									<AlertDescription>
										规格已不在当前列表，请关闭后重新查找。
									</AlertDescription>
								</Alert>
							)
						)}
					</SheetBody>
				</SheetContent>
			</Sheet>
			<Sheet
				open={!!valuesId}
				onOpenChange={(visible) => {
					if (!visible) setValuesId(null);
				}}
			>
				<SheetContent size="lg" onCloseAutoFocus={restoreFocus}>
					<SheetHeader>
						<SheetTitle>规格值改名</SheetTitle>
						<SheetDescription>
							改名保留原规格值和顺序，每次保存一个值。
						</SheetDescription>
					</SheetHeader>
					<SheetBody>
						{query.isError ? (
							<Alert>
								<AlertDescription>
									读取失败：{query.error.message}
									<Button
										variant="outline"
										onClick={() => void query.refetch()}
									>
										重试
									</Button>
								</AlertDescription>
							</Alert>
						) : values ? (
							<SpecificationValues
								key={`${values.id}:${values.version}`}
								specification={values}
								onReload={() => void query.refetch()}
							/>
						) : (
							<p>规格已不在当前列表，请关闭后重新查找。</p>
						)}
					</SheetBody>
				</SheetContent>
			</Sheet>
		</div>
	);
}

function SpecificationValues({
	specification,
	onReload,
}: {
	specification: Specification;
	onReload: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [valueId, setValueId] = useState<string | null>(null);
	const [adding, setAdding] = useState(false);
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const [name, setName] = useState("");
	const id = useId();
	const update = useMutation(
		trpc.products.updateSpecificationValue.mutationOptions(),
	);
	const create = useMutation(
		trpc.products.createSpecificationValue.mutationOptions(),
	);
	const mutation = adding ? create : update;
	const remove = useMutation(
		trpc.products.deleteSpecificationValue.mutationOptions(),
	);
	return (
		<FieldGroup>
			<Button
				variant="outline"
				disabled={
					mutation.isPending ||
					remove.isPending ||
					!!deletingId ||
					!!valueId ||
					adding ||
					specification.values.length >= 200
				}
				onClick={() => {
					create.reset();
					setName("");
					setAdding(true);
				}}
			>
				追加规格值
			</Button>
			{specification.values.map((value) => (
				<Field key={value.id}>
					<p>
						{value.position + 1}. {value.name}
					</p>
					<Button
						variant="outline"
						disabled={
							mutation.isPending ||
							remove.isPending ||
							!!deletingId ||
							!!valueId ||
							adding
						}
						onClick={() => {
							mutation.reset();
							setValueId(value.id);
							setName(value.name);
						}}
					>
						改名规格值 {value.name}
					</Button>
					<Button
						variant="destructive"
						disabled={
							mutation.isPending ||
							remove.isPending ||
							!!valueId ||
							adding ||
							!!deletingId ||
							specification.values.length <= 1
						}
						onClick={(event) => {
							rememberTrigger(event.currentTarget);
							remove.reset();
							setDeletingId(value.id);
						}}
					>
						删除规格值 {value.name}
					</Button>
				</Field>
			))}
			<AlertDialog
				open={!!deletingId}
				onOpenChange={(visible) => {
					if (!visible && !remove.isPending) setDeletingId(null);
				}}
			>
				<AlertDialogContent onCloseAutoFocus={restoreFocus}>
					<AlertDialogHeader>
						<AlertDialogTitle>删除规格值？</AlertDialogTitle>
						<AlertDialogDescription>
							确认删除“
							{
								specification.values.find((value) => value.id === deletingId)
									?.name
							}
							”。其余规格值将保留原有顺序。
						</AlertDialogDescription>
					</AlertDialogHeader>
					{remove.isError && (
						<Alert>
							<AlertDescription>
								删除失败：{remove.error.message}
								<Button
									variant="outline"
									disabled={remove.isPending}
									onClick={onReload}
								>
									重新读取规格值
								</Button>
							</AlertDescription>
						</Alert>
					)}
					<AlertDialogFooter>
						<Button
							variant="outline"
							disabled={remove.isPending}
							onClick={() => setDeletingId(null)}
						>
							取消删除规格值
						</Button>
						<Button
							variant="destructive"
							disabled={remove.isPending}
							onClick={async () => {
								if (!deletingId || remove.isPending) return;
								try {
									await remove.mutateAsync({
										id: specification.id,
										version: specification.version,
										valueId: deletingId,
									});
									setDeletingId(null);
									void client.invalidateQueries({
										queryKey: trpc.products.specifications.queryKey(),
									});
								} catch {
									return;
								}
							}}
						>
							确认删除规格值
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
			{(valueId || adding) && (
				<form
					onSubmit={async (event) => {
						event.preventDefault();
						if (mutation.isPending) return;
						try {
							if (adding)
								await create.mutateAsync({
									id: specification.id,
									version: specification.version,
									name,
								});
							else if (valueId)
								await update.mutateAsync({
									id: specification.id,
									version: specification.version,
									valueId,
									name,
								});
							setValueId(null);
							setAdding(false);
							void client.invalidateQueries({
								queryKey: trpc.products.specifications.queryKey(),
							});
						} catch {
							return;
						}
					}}
				>
					<Field>
						<FieldLabel htmlFor={id}>
							{adding ? "追加的规格值名称" : "新的规格值名称"}
						</FieldLabel>
						<Input
							id={id}
							required
							maxLength={200}
							value={name}
							disabled={mutation.isPending}
							onChange={(event) => setName(event.target.value)}
						/>
						{mutation.isError && (
							<Alert>
								<AlertDescription>
									保存失败：{mutation.error.message}
									<Button type="button" variant="outline" onClick={onReload}>
										重新读取规格值
									</Button>
								</AlertDescription>
							</Alert>
						)}
						<Button type="submit" disabled={mutation.isPending}>
							保存规格值
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={mutation.isPending}
							onClick={() => {
								setValueId(null);
								setAdding(false);
								mutation.reset();
							}}
						>
							{adding ? "取消追加" : "取消改名"}
						</Button>
					</Field>
				</form>
			)}
		</FieldGroup>
	);
}

function CreateSpecification({
	onClose,
	onReload,
	existing,
}: {
	onClose: () => void;
	onReload: () => void;
	existing?: Specification;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [name, setName] = useState(existing?.name ?? "");
	const [groupId, setGroupId] = useState(existing?.group?.id ?? "ungrouped");
	const [values, setValues] = useState<{ id: string; name: string }[]>(
		existing?.values ?? [{ id: "initial", name: "" }],
	);
	const id = useId();
	const groups = useInfiniteQuery({
		queryKey: [...trpc.products.specificationGroups.queryKey(), "selector"],
		initialPageParam: 1,
		queryFn: ({ pageParam }) =>
			client.fetchQuery(
				trpc.products.specificationGroups.queryOptions({
					page: pageParam,
					pageSize: 100,
					q: "",
				}),
			),
		getNextPageParam: (last, _pages, lastParam) =>
			lastParam * 100 < last.total ? lastParam + 1 : undefined,
		staleTime: 0,
	});
	const create = useMutation(
		trpc.products.createSpecification.mutationOptions(),
	);
	const update = useMutation(
		trpc.products.updateSpecification.mutationOptions(),
	);
	const mutation = existing ? update : create;
	return (
		<form
			onSubmit={async (event) => {
				event.preventDefault();
				if (mutation.isPending) return;
				try {
					if (existing)
						await update.mutateAsync({
							id: existing.id,
							version: existing.version,
							name,
							groupId: groupId === "ungrouped" ? null : groupId,
						});
					else
						await create.mutateAsync({
							name,
							groupId: groupId === "ungrouped" ? null : groupId,
							values: values.map((value) => value.name),
						});
					void client.invalidateQueries({
						queryKey: trpc.products.specifications.queryKey(),
					});
					onClose();
				} catch {
					return;
				}
			}}
		>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={`${id}-group`}>规格分组</FieldLabel>
					<Select
						value={groupId}
						onValueChange={setGroupId}
						disabled={mutation.isPending}
					>
						<SelectTrigger id={`${id}-group`}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="ungrouped">未分组</SelectItem>
							{existing?.group &&
								!groups.data?.pages.some((page) =>
									page.rows.some((group) => group.id === existing.group?.id),
								) && (
									<SelectItem value={existing.group.id}>
										{existing.group.name}
									</SelectItem>
								)}
							{groups.data?.pages
								.flatMap((page) => page.rows)
								.map((group) => (
									<SelectItem key={group.id} value={group.id}>
										{group.name}
									</SelectItem>
								))}
						</SelectContent>
					</Select>
					{groups.isPending && <p>正在加载规格分组…</p>}
					{groups.isError && (
						<Alert>
							<AlertDescription>
								分组读取失败：{groups.error.message}
								<Button
									type="button"
									variant="outline"
									onClick={() => void groups.refetch()}
								>
									重试分组
								</Button>
							</AlertDescription>
						</Alert>
					)}
					{groups.hasNextPage && (
						<Button
							type="button"
							variant="outline"
							disabled={groups.isFetchingNextPage}
							onClick={() => void groups.fetchNextPage()}
						>
							加载更多规格分组
						</Button>
					)}
				</Field>
				<Field>
					<FieldLabel htmlFor={`${id}-name`}>规格类型 *</FieldLabel>
					<Input
						id={`${id}-name`}
						required
						maxLength={200}
						value={name}
						disabled={mutation.isPending}
						onChange={(event) => setName(event.target.value)}
					/>
				</Field>
				{values.map((value, index) => (
					<Field key={value.id}>
						<FieldLabel htmlFor={`${id}-${value.id}`}>
							规格值 {index + 1} *
						</FieldLabel>
						<Input
							id={`${id}-${value.id}`}
							required
							maxLength={200}
							value={value.name}
							disabled={mutation.isPending || !!existing}
							onChange={(event) =>
								setValues((rows) =>
									rows.map((row) =>
										row.id === value.id
											? { ...row, name: event.target.value }
											: row,
									),
								)
							}
						/>
						<Button
							type="button"
							variant="outline"
							disabled={mutation.isPending || !!existing || values.length === 1}
							onClick={() =>
								setValues((rows) => rows.filter((row) => row.id !== value.id))
							}
						>
							移除规格值 {index + 1}
						</Button>
					</Field>
				))}
				<Button
					type="button"
					variant="outline"
					disabled={mutation.isPending || !!existing || values.length >= 200}
					onClick={() =>
						setValues((rows) => [
							...rows,
							{ id: crypto.randomUUID(), name: "" },
						])
					}
				>
					添加规格值
				</Button>
				{existing && <p>当前可编辑规格类型和分组，规格值保持原内容与顺序。</p>}
				{mutation.isError && (
					<Alert>
						<AlertDescription>
							保存失败：{mutation.error.message}
							{existing && (
								<Button type="button" variant="outline" onClick={onReload}>
									重新读取规格
								</Button>
							)}
						</AlertDescription>
					</Alert>
				)}
				<SheetFooter>
					<Button type="submit" disabled={mutation.isPending}>
						{mutation.isPending ? "正在保存…" : "保存"}
					</Button>
					<Button
						type="button"
						variant="outline"
						disabled={mutation.isPending}
						onClick={onClose}
					>
						取消
					</Button>
				</SheetFooter>
			</FieldGroup>
		</form>
	);
}

function SpecificationGroupList() {
	const { language } = useLanguage();
	const w = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const client = useQueryClient();
	const [page, setPage] = useState(1);
	const [name, setName] = useState("");
	const id = useId();
	const query = useQuery({
		...trpc.products.specificationGroups.queryOptions({
			page,
			pageSize: 20,
			q: "",
		}),
		staleTime: 0,
	});
	const mutation = useMutation(
		trpc.products.createSpecificationGroup.mutationOptions(),
	);
	return (
		<div className="grid min-w-0 gap-4">
			<form
				onSubmit={async (event) => {
					event.preventDefault();
					if (mutation.isPending) return;
					try {
						await mutation.mutateAsync({ name });
						setName("");
						setPage(1);
						void client.invalidateQueries({
							queryKey: trpc.products.specificationGroups.queryKey(),
						});
					} catch {
						return;
					}
				}}
			>
				<SettingsActionBar
					actions={
						<Button type="submit" disabled={mutation.isPending}>
							{w("创建分组", "Create group")}
						</Button>
					}
				>
					<Field>
						<FieldLabel htmlFor={id}>
							{w("新建规格分组", "New specification group")}
						</FieldLabel>
						<Input
							id={id}
							required
							maxLength={200}
							value={name}
							disabled={mutation.isPending}
							onChange={(event) => setName(event.target.value)}
						/>
					</Field>
				</SettingsActionBar>
				{mutation.isError && (
					<Alert>
						<AlertDescription>
							{w("创建失败：", "Unable to create group: ")}
							{mutation.error.message}
						</AlertDescription>
					</Alert>
				)}
			</form>
			{query.isPending ? (
				<p>{w("正在读取规格分组…", "Loading specification groups…")}</p>
			) : query.isError ? (
				<Alert>
					<AlertDescription>
						{w("分组读取失败：", "Unable to load groups: ")}
						{query.error.message}
						<Button variant="outline" onClick={() => void query.refetch()}>
							重试
						</Button>
					</AlertDescription>
				</Alert>
			) : (
				<>
					<ListSummary>
						{w("自定义规格分组总数", "Total custom specification groups")}:{" "}
						{query.data.total}
					</ListSummary>
					<SimpleTable
						density="settings"
						columns={[
							{ header: w("规格分组", "Group") },
							{ header: w("操作", "Actions"), align: "right" },
						]}
					>
						{page === 1 && (
							<SimpleTableRow>
								<TableCell>{w("未分组", "Ungrouped")}</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button variant="link" size="sm" disabled>
											{w("编辑未分组", "Edit ungrouped")}
										</Button>
										<Button variant="destructive-link" size="sm" disabled>
											{w("删除未分组", "Delete ungrouped")}
										</Button>
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						)}
						{query.data.rows.length === 0 ? (
							<SimpleTableRow>
								<TableCell colSpan={2}>
									<SettingsEmpty>
										{w(
											"暂无自定义规格分组",
											"No custom specification groups yet",
										)}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						) : (
							query.data.rows.map((row) => (
								<SpecificationGroupRow
									key={`${row.id}:${row.version}`}
									group={row}
									onReload={() => void query.refetch()}
									onDeleted={() => setPage(1)}
								/>
							))
						)}
					</SimpleTable>
					<ListFooter summary={`${w("页码", "Page")} ${page}`}>
						<Button
							variant="outline"
							disabled={page === 1 || query.isFetching}
							onClick={() => setPage((value) => value - 1)}
						>
							{w("上一页", "Previous")}
						</Button>
						<Button
							variant="outline"
							disabled={page * 20 >= query.data.total || query.isFetching}
							onClick={() => setPage((value) => value + 1)}
						>
							{w("下一页", "Next")}
						</Button>
					</ListFooter>
				</>
			)}
		</div>
	);
}

function SpecificationGroupRow({
	group,
	onReload,
	onDeleted,
}: {
	group: { id: string; name: string; version: number };
	onReload: () => void;
	onDeleted: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [editing, setEditing] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const [name, setName] = useState(group.name);
	const id = useId();
	const update = useMutation(
		trpc.products.updateSpecificationGroup.mutationOptions(),
	);
	const remove = useMutation(
		trpc.products.deleteSpecificationGroup.mutationOptions(),
	);
	const pending = update.isPending || remove.isPending;
	const error = update.error ?? remove.error;
	const refresh = () => {
		void client.invalidateQueries({
			queryKey: trpc.products.specificationGroups.queryKey(),
		});
		void client.invalidateQueries({
			queryKey: trpc.products.specifications.queryKey(),
		});
	};
	return (
		<SimpleTableRow>
			<TableCell>
				{editing ? (
					<form
						onSubmit={async (event) => {
							event.preventDefault();
							if (pending) return;
							try {
								await update.mutateAsync({
									id: group.id,
									version: group.version,
									name,
								});
								setEditing(false);
								refresh();
							} catch {
								return;
							}
						}}
					>
						<Field>
							<FieldLabel htmlFor={id}>分组名称</FieldLabel>
							<Input
								id={id}
								value={name}
								required
								maxLength={200}
								disabled={pending}
								onChange={(event) => setName(event.target.value)}
							/>
							<Button type="submit" disabled={pending}>
								保存改名
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={pending}
								onClick={() => {
									setName(group.name);
									setEditing(false);
									update.reset();
								}}
							>
								取消改名
							</Button>
						</Field>
					</form>
				) : (
					group.name
				)}
				{error && (
					<Alert>
						<AlertDescription>
							操作失败：{error.message}
							<Button variant="outline" disabled={pending} onClick={onReload}>
								重新读取分组
							</Button>
						</AlertDescription>
					</Alert>
				)}
			</TableCell>
			<TableCell className="text-right">
				<SettingsRowActions>
					<Button
						variant="link"
						size="sm"
						disabled={pending || editing}
						onClick={() => {
							remove.reset();
							setEditing(true);
						}}
					>
						改名 {group.name}
					</Button>
					<Button
						variant="destructive-link"
						size="sm"
						disabled={pending || editing}
						onClick={(event) => {
							rememberTrigger(event.currentTarget);
							update.reset();
							remove.reset();
							setConfirming(true);
						}}
					>
						删除 {group.name}
					</Button>
				</SettingsRowActions>
				<AlertDialog
					open={confirming}
					onOpenChange={(visible) => {
						if (!pending) setConfirming(visible);
					}}
				>
					<AlertDialogContent onCloseAutoFocus={restoreFocus}>
						<AlertDialogHeader>
							<AlertDialogTitle>删除规格分组？</AlertDialogTitle>
							<AlertDialogDescription>
								确认删除“{group.name}”。仍有规格的分组不能删除。
							</AlertDialogDescription>
						</AlertDialogHeader>
						{remove.isError && (
							<Alert>
								<AlertDescription>
									删除失败：{remove.error.message}
								</AlertDescription>
							</Alert>
						)}
						<AlertDialogFooter>
							<Button
								variant="outline"
								disabled={pending}
								onClick={() => setConfirming(false)}
							>
								取消删除
							</Button>
							<Button
								variant="destructive"
								disabled={pending}
								onClick={async () => {
									if (pending) return;
									try {
										await remove.mutateAsync({
											id: group.id,
											version: group.version,
										});
										setConfirming(false);
										onDeleted();
										refresh();
									} catch {
										return;
									}
								}}
							>
								确认删除
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</TableCell>
		</SimpleTableRow>
	);
}
