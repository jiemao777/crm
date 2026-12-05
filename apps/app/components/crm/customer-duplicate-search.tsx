"use client";

import { contactDisplayName } from "@crm/db/contact-display-name";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupButton,
	InputGroupInput,
} from "@crm/ui/components/input-group";
import { Label } from "@crm/ui/components/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

const fields = [
	["ALL", "全部", "All fields"],
	["NAME", "公司名称/简称", "Company name / short name"],
	["NUMBER", "客户编号", "Customer number"],
	["EMAIL", "邮箱", "Email"],
	["EMAIL_SUFFIX", "邮箱后缀", "Email suffix"],
	["CONTACT_NAME", "联系人名称", "Contact name"],
	["PHONE", "联系电话", "Phone"],
	["SOCIAL", "社交账号", "Social account"],
] as const;
const columns = [
	["number", "客户编号", "Number"],
	["stage", "客户阶段", "Stage"],
	["name", "公司名称", "Company"],
	["shortName", "简称", "Short name"],
	["contactName", "联系人名", "Contact name"],
	["email", "客户邮箱", "Contact email"],
	["phone", "客户电话", "Contact phone"],
	["social", "社交账号", "Social accounts"],
	["country", "国家地区", "Country / region"],
	["owner", "当前归属", "Current owner"],
	["previousOwner", "原跟进人", "Previous owner"],
	["source", "客户来源", "Customer source"],
	["createdAt", "创建时间", "Created at"],
] as const;
type Column = (typeof columns)[number][0];
type Search = RouterInputs["companies"]["duplicateSearch"];

export function CustomerDuplicateSearch() {
	const access = useAccess();
	const { language } = useLanguage();
	if (access.pending)
		return (
			<p>
				{language !== "en"
					? localizeUiText(language, "正在读取权限…")
					: "Loading permissions…"}
			</p>
		);
	if (
		!access.can("company", "duplicate_search") ||
		!access.can("company", "read")
	)
		return (
			<Alert>
				<AlertDescription>{access.reason}</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					{language !== "en" ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	return <SearchForm key={JSON.stringify(access.permission)} />;
}

function SearchForm() {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [field, setField] = useState<Search["field"]>("ALL");
	const [query, setQuery] = useState("");
	const searchInput = useRef<HTMLInputElement>(null);
	const queryClient = useQueryClient();
	const preferenceOptions =
		trpc.companies.duplicateSearchPreferences.queryOptions();
	const preferences = useQuery({
		...preferenceOptions,
		staleTime: 0,
		refetchOnMount: "always",
		retry: false,
	});
	const savePreferences = useMutation(
		trpc.companies.saveDuplicateSearchPreferences.mutationOptions(),
	);
	const visibleColumns = preferences.data?.visibleColumns ?? [];
	const columnOrder = preferences.data?.columnOrder ?? [];
	const [columnDraft, setColumnDraft] = useState<Column[]>([]);
	const [orderDraft, setOrderDraft] = useState<Column[]>([]);
	const [draftVersion, setDraftVersion] = useState<number | null>(null);
	const [saveError, setSaveError] = useState<string | null>(null);
	const saveLock = useRef(false);
	const confirmColumns = async () => {
		if (saveLock.current) return;
		saveLock.current = true;
		setSaveError(null);
		try {
			const saved = await savePreferences.mutateAsync({
				columnOrder: orderDraft,
				visibleColumns: columnDraft,
				version: draftVersion,
			});
			queryClient.setQueryData(preferenceOptions.queryKey, saved);
			setColumnsOpen(false);
		} catch (error) {
			setSaveError(
				error instanceof Error
					? error.message
					: zh
						? localizeUiText(language, "保存失败，请重试")
						: "Save failed. Please retry.",
			);
			await Promise.allSettled([
				preferences.refetch(),
				queryClient.invalidateQueries({ queryKey: trpc.access.me.queryKey() }),
			]);
		} finally {
			saveLock.current = false;
		}
	};
	const draggedColumn = useRef<Column | null>(null);
	const [columnsOpen, setColumnsOpen] = useState(false);
	const displayedColumns = columnOrder.flatMap((id) =>
		columns.filter((column) => column[0] === id && visibleColumns.includes(id)),
	);
	const orderedDraftColumns = orderDraft.flatMap((id) =>
		columns.filter((column) => column[0] === id),
	);
	const moveColumn = (id: Column, offset: number) =>
		setOrderDraft((current) => {
			if (saveLock.current) return current;
			const index = current.indexOf(id);
			const target = index + offset;
			if (
				id === "number" ||
				index < 1 ||
				target < 1 ||
				target >= current.length
			)
				return current;
			const next = [...current];
			const other = next[target];
			if (!other) return current;
			next[index] = other;
			next[target] = id;
			return next;
		});
	const [submitted, setSubmitted] = useState<Search | null>(null);
	const [selectedPageSize, setSelectedPageSize] = useState(20);
	const result = useQuery({
		...trpc.companies.duplicateSearch.queryOptions(
			submitted ?? { field: "ALL", query: "_", page: 0, pageSize: 20 },
		),
		enabled: submitted !== null,
		staleTime: 0,
		refetchOnMount: "always",
		retry: false,
	});
	const page = submitted?.page ?? 0;
	const pageSize = submitted?.pageSize ?? 20;
	if (preferences.isPending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取列设置…")
					: "Loading column preferences…"}
			</p>
		);
	if (preferences.isError)
		return (
			<Alert>
				<AlertDescription>{preferences.error.message}</AlertDescription>
				<Button variant="outline" onClick={() => void preferences.refetch()}>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	return (
		<>
			<h1>
				{zh
					? localizeUiText(language, "客户查重")
					: "Customer duplicate search"}
			</h1>
			<p>
				{zh
					? localizeUiText(
							language,
							"查询当前有读取权限的已建档客户，了解客户归属情况。",
						)
					: "Search registered customers you can read and check their ownership."}
			</p>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					if (
						submitted?.field === field &&
						submitted.query === query.trim() &&
						(submitted.page ?? 0) === 0 &&
						(submitted.pageSize ?? 20) === selectedPageSize
					) {
						void result.refetch();
					} else if (query.trim())
						setSubmitted({
							field,
							query: query.trim(),
							page: 0,
							pageSize: selectedPageSize,
						});
				}}
			>
				<Label htmlFor="duplicate-search-field">
					{zh ? localizeUiText(language, "搜索类型") : "Search field"}
				</Label>
				<Select
					value={field}
					onValueChange={(value) => {
						const selected = fields.find((item) => item[0] === value);
						if (selected) setField(selected[0]);
					}}
				>
					<SelectTrigger id="duplicate-search-field">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{fields.map((item) => (
							<SelectItem key={item[0]} value={item[0]}>
								{item[zh ? 1 : 2]}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Label htmlFor="duplicate-search-query">
					{zh ? localizeUiText(language, "搜索内容") : "Search term"}
				</Label>
				<InputGroup>
					<InputGroupInput
						ref={searchInput}
						id="duplicate-search-query"
						value={query}
						maxLength={300}
						onChange={(event) => setQuery(event.target.value)}
						placeholder={
							zh
								? localizeUiText(
										language,
										"公司名称/简称、客户编号、邮箱、联系人、电话、社交账号",
									)
								: "Company name, number, email, contact, phone or social account"
						}
					/>
					{query && (
						<InputGroupAddon align="inline-end">
							<InputGroupButton
								size="icon-xs"
								aria-label={
									zh
										? localizeUiText(language, "清空搜索内容")
										: "Clear search term"
								}
								onClick={() => {
									setQuery("");
									searchInput.current?.focus();
								}}
							>
								<XIcon />
							</InputGroupButton>
						</InputGroupAddon>
					)}
				</InputGroup>
				<Button type="submit" disabled={!query.trim() || result.isFetching}>
					{zh ? localizeUiText(language, "查重") : "Search"}
				</Button>
			</form>
			<Label htmlFor="duplicate-search-page-size">
				{zh ? localizeUiText(language, "每页条数") : "Results per page"}
			</Label>
			<Select
				value={String(selectedPageSize)}
				disabled={result.isFetching}
				onValueChange={(value) => {
					const size = Number(value);
					if (![10, 20, 30, 40, 50, 100].includes(size)) return;
					setSelectedPageSize(size);
					if (submitted)
						setSubmitted({ ...submitted, page: 0, pageSize: size });
				}}
			>
				<SelectTrigger id="duplicate-search-page-size">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{[10, 20, 30, 40, 50, 100].map((size) => (
						<SelectItem key={size} value={String(size)}>
							{zh
								? localizeUiText(language, {
										parts: ["", " 条/页"],
										values: [size],
									})
								: `${size} / page`}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			<Button
				variant="outline"
				onClick={() => {
					setColumnDraft([...visibleColumns]);
					setOrderDraft([...columnOrder]);
					draggedColumn.current = null;
					setDraftVersion(preferences.data.version);
					setSaveError(null);
					setColumnsOpen(true);
				}}
			>
				{zh ? localizeUiText(language, "列设置") : "Columns"}
			</Button>
			<Dialog
				open={columnsOpen}
				onOpenChange={(open) => {
					if (!saveLock.current) setColumnsOpen(open);
				}}
			>
				<DialogContent scrollable size="wide">
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "列设置") : "Columns"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"选择查重结果中显示的字段。客户编号始终显示。",
									)
								: "Choose fields shown in search results. Customer number is always shown."}
						</DialogDescription>
					</DialogHeader>
					{orderedDraftColumns.map(([id, chinese, english], index) => (
						<div key={id}>
							<Button
								variant="outline"
								aria-label={
									zh
										? localizeUiText(language, {
												parts: ["拖动", ""],
												values: [chinese],
											})
										: `Drag ${english}`
								}
								disabled={id === "number" || savePreferences.isPending}
								draggable={id !== "number" && !savePreferences.isPending}
								onDragStart={(event) => {
									if (id === "number" || saveLock.current) {
										event.preventDefault();
										return;
									}
									draggedColumn.current = id;
									event.dataTransfer.effectAllowed = "move";
									event.dataTransfer.setData("text/plain", id);
								}}
								onDragEnd={() => {
									draggedColumn.current = null;
								}}
								onDragOver={(event) => {
									if (
										!saveLock.current &&
										id !== "number" &&
										draggedColumn.current
									) {
										event.preventDefault();
										event.dataTransfer.dropEffect = "move";
									}
								}}
								onDrop={(event) => {
									event.preventDefault();
									const source = draggedColumn.current;
									draggedColumn.current = null;
									if (
										saveLock.current ||
										!source ||
										source === id ||
										id === "number"
									)
										return;
									setOrderDraft((current) => {
										const from = current.indexOf(source);
										const target = current.indexOf(id);
										if (from < 1 || target < 1) return current;
										const next = current.filter((column) => column !== source);
										next.splice(target, 0, source);
										return next;
									});
								}}
							>
								{zh ? localizeUiText(language, "拖动") : "Drag"}
							</Button>
							<Label htmlFor={`duplicate-column-${id}`}>
								<Checkbox
									id={`duplicate-column-${id}`}
									checked={columnDraft.includes(id)}
									disabled={id === "number" || savePreferences.isPending}
									onCheckedChange={(checked) =>
										setColumnDraft((current) => {
											if (saveLock.current) return current;
											return checked === true
												? [...current.filter((item) => item !== id), id]
												: current.filter((item) => item !== id);
										})
									}
								/>
								{zh ? chinese : english}
							</Label>
							<Button
								variant="outline"
								aria-label={
									zh
										? localizeUiText(language, {
												parts: ["上移", ""],
												values: [chinese],
											})
										: `Move ${english} up`
								}
								disabled={index <= 1 || savePreferences.isPending}
								onClick={() => moveColumn(id, -1)}
							>
								{zh ? localizeUiText(language, "上移") : "Up"}
							</Button>
							<Button
								variant="outline"
								aria-label={
									zh
										? localizeUiText(language, {
												parts: ["下移", ""],
												values: [chinese],
											})
										: `Move ${english} down`
								}
								disabled={
									id === "number" ||
									index === orderDraft.length - 1 ||
									savePreferences.isPending
								}
								onClick={() => moveColumn(id, 1)}
							>
								{zh ? localizeUiText(language, "下移") : "Down"}
							</Button>
						</div>
					))}
					{saveError && (
						<Alert>
							<AlertDescription>{saveError}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={savePreferences.isPending}
							onClick={() => setColumnsOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={savePreferences.isPending}
							onClick={() => void confirmColumns()}
						>
							{zh ? localizeUiText(language, "确定") : "Confirm"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			{submitted === null ? (
				<p>
					{zh
						? localizeUiText(language, "输入关键字并点击查重。")
						: "Enter a term and select Search."}
				</p>
			) : result.isPending || result.isFetching ? (
				<p>{zh ? localizeUiText(language, "正在查重…") : "Searching…"}</p>
			) : result.isError ? (
				<Alert>
					<AlertDescription>{result.error.message}</AlertDescription>
					<Button
						variant="outline"
						disabled={result.isFetching}
						onClick={() => void result.refetch()}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			) : (
				<>
					<p>
						{zh
							? localizeUiText(language, {
									parts: ["共 ", " 条"],
									values: [result.data.total],
								})
							: `${result.data.total} results`}
					</p>
					{result.data.rows.length === 0 ? (
						<p>
							{zh
								? localizeUiText(language, "未找到匹配客户。")
								: "No matching customers."}
						</p>
					) : (
						<Table>
							<TableHeader>
								<TableRow>
									{displayedColumns.map(([id, chinese, english]) => (
										<TableHead key={id}>{zh ? chinese : english}</TableHead>
									))}
								</TableRow>
							</TableHeader>
							<TableBody>
								{result.data.rows.map((row) => (
									<TableRow key={row.id}>
										{displayedColumns.map(([id]) => (
											<TableCell key={id}>
												{id === "number"
													? row.customerNumber || "—"
													: id === "stage"
														? row.customerStage?.name || "—"
														: id === "name"
															? row.name
															: id === "shortName"
																? row.shortName || "—"
																: id === "country"
																	? row.country || row.countryCode || "—"
																	: [
																				"contactName",
																				"email",
																				"phone",
																				"social",
																			].includes(id)
																		? row.contacts
																				.map((contact) =>
																					id === "contactName"
																						? contactDisplayName(contact)
																						: id === "email"
																							? contact.email
																							: id === "phone"
																								? contact.phone
																								: [
																										contact.linkedinUrl,
																										contact.twitterUrl,
																										contact.facebookUrl,
																										contact.githubUrl,
																									]
																										.filter(Boolean)
																										.join(" / "),
																				)
																				.filter(Boolean)
																				.join("；") || "—"
																		: id === "source"
																			? row.leadSource || "—"
																			: id === "previousOwner"
																				? row.previousOwnerName || "—"
																				: id === "createdAt"
																					? row.customerArchivedAt
																						? new Date(
																								row.customerArchivedAt,
																							).toLocaleString(
																								localeFor(language),
																							)
																						: "—"
																					: row.poolState === "PUBLIC"
																						? zh
																							? localizeUiText(
																									language,
																									"公海客户",
																								)
																							: "Public pool"
																						: row.owner?.name ||
																							(zh
																								? localizeUiText(
																										language,
																										"未分配",
																									)
																								: "Unassigned")}
											</TableCell>
										))}
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
					<Button
						variant="outline"
						disabled={page === 0 || result.isFetching}
						onClick={() => setSubmitted({ ...submitted, page: page - 1 })}
					>
						{zh ? localizeUiText(language, "上一页") : "Previous"}
					</Button>
					<span>
						{zh
							? localizeUiText(language, {
									parts: ["第 ", " 页"],
									values: [page + 1],
								})
							: `Page ${page + 1}`}
					</span>
					<Button
						variant="outline"
						disabled={
							(page + 1) * pageSize >= result.data.total || result.isFetching
						}
						onClick={() => setSubmitted({ ...submitted, page: page + 1 })}
					>
						{zh ? localizeUiText(language, "下一页") : "Next"}
					</Button>
				</>
			)}
		</>
	);
}
