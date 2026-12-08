"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { DocumentFileName } from "@crm/ui/components/document-file-name";
import { Input } from "@crm/ui/components/input";
import { Label } from "@crm/ui/components/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
	AttachmentPreview,
	type AttachmentPreviewItem,
} from "@/components/attachment-preview";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerDocumentBundle } from "./customer-document-bundle";
import { CustomerDocumentFolderTree } from "./customer-document-folder-tree";
import {
	CustomerDocumentMove,
	type SelectedCustomerDocument,
} from "./customer-document-move";
import { CustomerDocumentUpload } from "./customer-document-upload";

const fileTypes = [
	["DOCUMENT", "文稿", "Documents"],
	["SPREADSHEET", "电子表格", "Spreadsheets"],
	["AUDIO", "音频", "Audio"],
	["IMAGE", "图片", "Images"],
	["VIDEO", "视频", "Video"],
	["ARCHIVE", "压缩文件", "Archives"],
	["OTHER", "其他", "Other"],
] as const;
type FileType = (typeof fileTypes)[number][0];
const documentSources = [
	["MANUAL", "手动上传", "Manual upload"],
	["MAIL", "邮件附件", "Email attachment"],
	["SALES_ORDER", "销售订单已导单据", "Sales order document"],
] as const;
type DocumentSource = (typeof documentSources)[number][0];

export function CustomerDocuments({
	companyId,
	publicPool = false,
}: {
	companyId: string;
	publicPool?: boolean;
}) {
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const permission = access.permission;
	const read = publicPool
		? !!permission &&
			(permission.enabled
				? grantScopes(permission.grants, "customer_pool", "read").includes(
						"all",
					)
				: permission.systemRole === "owner" ||
					permission.systemRole === "admin")
		: access.can("company", "read");
	if (access.pending)
		return (
			<p>
				{zh ? localizeUiText(language, "正在读取权限") : "Loading permissions"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{access.reason}
					<Button variant="outline" onClick={() => void access.retry()}>
						{zh ? localizeUiText(language, "重试权限") : "Retry permissions"}
					</Button>
				</AlertDescription>
			</Alert>
		);
	const permissionKey = JSON.stringify(permission);
	const canDelete =
		!!permission &&
		(permission.enabled
			? publicPool
				? grantScopes(
						permission.grants,
						"customer_pool",
						"delete_document",
					).includes("all")
				: access.can("company", "delete_document")
			: permission.systemRole === "owner" || permission.systemRole === "admin");
	const canDownload =
		!!permission &&
		(permission.enabled
			? publicPool
				? grantScopes(permission.grants, "customer_pool", "download").includes(
						"all",
					)
				: access.can("company", "download")
			: permission.systemRole === "owner" || permission.systemRole === "admin");
	return (
		<CustomerDocumentList
			userId={permission?.userId ?? ""}
			key={`${publicPool ? "public" : "private"}:${companyId}:${permissionKey}`}
			companyId={companyId}
			permissionKey={permissionKey}
			publicPool={publicPool}
			canDownload={canDownload}
			canDelete={canDelete}
			canUpload={
				!!permission &&
				(permission.enabled
					? publicPool
						? grantScopes(
								permission.grants,
								"customer_pool",
								"update",
							).includes("all")
						: access.can("company", "update")
					: permission.systemRole === "owner" ||
						permission.systemRole === "admin")
			}
		/>
	);
}

function CustomerDocumentList({
	userId,
	companyId,
	permissionKey,
	publicPool,
	canDownload,
	canDelete,
	canUpload,
}: {
	userId: string;
	companyId: string;
	permissionKey: string;
	publicPool: boolean;
	canDownload: boolean;
	canDelete: boolean;
	canUpload: boolean;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const access = useAccess();
	const recordAccess = useRecordAccess("company", companyId, !publicPool);
	const { language } = useLanguage();
	const zh = language !== "en";
	const [draft, setDraft] = useState("");
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [selected, setSelected] = useState<SelectedCustomerDocument[]>([]);
	const [typeDraft, setTypeDraft] = useState<FileType>();
	const [sourceDraft, setSourceDraft] = useState<DocumentSource>();
	const [startDraft, setStartDraft] = useState("");
	const [endDraft, setEndDraft] = useState("");
	const [filterError, setFilterError] = useState("");
	const [filters, setFilters] = useState<{
		fileType?: FileType;
		source?: DocumentSource;
		createdFrom?: string;
		createdBefore?: string;
	}>({});
	const [folderId, setFolderId] = useState<string | null | undefined>();
	const uploadLock = useRef(false);
	const [uploadWorking, setUploadWorking] = useState(false);
	function selectFolder(value: string | null | undefined) {
		if (uploadLock.current) return;
		setFolderId(value);
		setPage(1);
	}
	const { queryKey, queryFn } = (
		publicPool ? trpc.customerPool.documentList : trpc.companies.documentList
	).queryOptions({
		companyId,
		folderId,
		folderPage: 1,
		q: search,
		...filters,
		page,
		pageSize,
	});
	const query = useQuery({
		queryKey: [...queryKey, permissionKey],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Customer documents query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		staleTime: 0,
	});
	const data = query.error ? undefined : query.data;
	const [deleting, setDeleting] = useState<{
		id: string;
		name: string;
		version: number;
	} | null>(null);
	const allowedDelete =
		data?.storageAvailable === true &&
		canDelete &&
		(publicPool || recordAccess.can("delete_document"));
	const deletion = useMutation({
		mutationFn: async () => {
			if (!deleting || !allowedDelete)
				throw new Error(
					zh
						? localizeUiText(language, "没有删除权限")
						: "Delete permission required",
				);
			const response = await fetch(
				`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}/${encodeURIComponent(deleting.id)}`,
				{
					method: "DELETE",
					credentials: "same-origin",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ version: deleting.version }),
				},
			);
			if (response.status === 401 || response.status === 403) {
				await Promise.all([
					queryClient.invalidateQueries({ queryKey: trpc.access.me.pathKey() }),
					queryClient.invalidateQueries({
						queryKey: trpc.access.recordPermissions.pathKey(),
					}),
				]);
				throw new Error(
					zh
						? localizeUiText(language, "登录或删除权限已变化")
						: "Session or deletion permission has changed",
				);
			}
			if (response.status === 409)
				throw new Error(
					zh
						? localizeUiText(language, "文档版本或状态已变化，请刷新后重试")
						: "Document version or status changed. Refresh and retry.",
				);
			if (!response.ok)
				throw new Error(
					zh
						? localizeUiText(language, "删除未完成，请刷新文档后重试")
						: "Deletion did not complete. Refresh documents and retry.",
				);
			const result: unknown = await response.json();
			if (
				!result ||
				typeof result !== "object" ||
				!("deleted" in result) ||
				result.deleted !== true ||
				!("id" in result) ||
				result.id !== deleting.id
			)
				throw new Error(
					zh
						? localizeUiText(language, "删除结果未确认")
						: "Deletion result was not confirmed",
				);
		},
		onSuccess: async () => {
			setDeleting(null);
			setPage(1);
			await query.refetch();
		},
	});
	const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
	const allowedMove =
		!!data &&
		!query.isFetching &&
		!uploadWorking &&
		canUpload &&
		(publicPool || (recordAccess.can("read") && recordAccess.can("update")));
	const allowedDownload =
		!!data &&
		!query.isFetching &&
		!uploadWorking &&
		canDownload &&
		(publicPool || (recordAccess.can("read") && recordAccess.can("download")));
	const allowedSelection = allowedMove || allowedDownload;
	const pageSelected =
		!!data?.rows.length &&
		data.rows.every((row) => selected.some((item) => item.id === row.id));
	const pageSelectionFits =
		selected.length +
			(data?.rows.filter((row) => !selected.some((item) => item.id === row.id))
				.length ?? 0) <=
		200;
	return (
		<>
			{data?.storageAvailable === false ? (
				<Alert>
					<AlertDescription>
						{zh
							? localizeUiText(
									language,
									"文档存储尚未启用，暂时无法上传文件。请联系管理员启用。",
								)
							: "Document storage is not enabled. File uploads are unavailable. Contact your administrator to enable it."}
					</AlertDescription>
				</Alert>
			) : null}
			<div data-slot="customer-document-toolbar">
				<details data-slot="document-options" data-tool="upload">
					<summary>
						{zh ? localizeUiText(language, "上传文件") : "Upload files"}
					</summary>
					<CustomerDocumentUpload
						userId={userId}
						onWorkingChange={(working) => {
							uploadLock.current = working;
							setUploadWorking(working);
						}}
						key={`${companyId}:${folderId ?? "root"}`}
						companyId={companyId}
						folderId={folderId ?? null}
						publicPool={publicPool}
						allowed={
							data?.storageAvailable === true &&
							canUpload &&
							(publicPool || recordAccess.can("update"))
						}
						onUploaded={async () => {
							await queryClient.invalidateQueries({
								queryKey: (publicPool
									? trpc.customerPool.documentList
									: trpc.companies.documentList
								).pathKey(),
							});
							return query.refetch({ throwOnError: true });
						}}
						onPermissionChanged={() =>
							Promise.all([
								queryClient.invalidateQueries({
									queryKey: trpc.access.me.pathKey(),
								}),
								queryClient.invalidateQueries({
									queryKey: trpc.access.recordPermissions.pathKey(),
								}),
								query.refetch(),
							])
						}
					/>
				</details>
				<AlertDialog
					open={!!deleting}
					onOpenChange={(open) => {
						if (!open && !deletion.isPending) setDeleting(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>
								{zh ? localizeUiText(language, "删除文件") : "Delete file"}
							</AlertDialogTitle>
							<AlertDialogDescription>
								{zh
									? localizeUiText(language, {
											parts: ["确认删除 ", "？"],
											values: [deleting?.name ?? ""],
										})
									: `Delete ${deleting?.name ?? ""}?`}
							</AlertDialogDescription>
						</AlertDialogHeader>
						{deletion.error ? (
							<Alert variant="destructive">
								<AlertDescription>{deletion.error.message}</AlertDescription>
							</Alert>
						) : null}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={deletion.isPending}>
								{zh ? localizeUiText(language, "取消") : "Cancel"}
							</AlertDialogCancel>
							<Button
								variant="outline"
								disabled={deletion.isPending}
								onClick={async () => {
									const result = await query.refetch();
									if (result.isError || !result.data) return;
									const current = result.data.rows.find(
										(row) => row.id === deleting?.id,
									);
									setDeleting((selected) =>
										selected?.id === deleting?.id
											? (current ?? null)
											: selected,
									);
									deletion.reset();
								}}
							>
								{zh
									? localizeUiText(language, "刷新文档")
									: "Refresh documents"}
							</Button>
							<Button
								variant="destructive"
								disabled={
									!allowedDelete ||
									deletion.isPending ||
									query.isFetching ||
									query.isError
								}
								onClick={() => deletion.mutate()}
							>
								{zh ? localizeUiText(language, "确认删除") : "Delete"}
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
				{!data ? (
					<Button
						variant="outline"
						onClick={() => selectFolder(undefined)}
						disabled={uploadWorking || folderId === undefined}
					>
						{zh ? localizeUiText(language, "全部文档") : "All documents"}
					</Button>
				) : null}
				{data?.folder ? (
					<>
						<nav
							aria-label={
								zh
									? localizeUiText(language, "当前文档路径")
									: "Current document path"
							}
						>
							<Button
								variant="outline"
								disabled={uploadWorking}
								onClick={() => selectFolder(null)}
							>
								{zh ? localizeUiText(language, "根目录") : "Root folder"}
							</Button>
							{data.folderPath.map((ancestor) => (
								<Button
									key={ancestor.id}
									variant="outline"
									disabled={uploadWorking || ancestor.id === folderId}
									onClick={() => selectFolder(ancestor.id)}
								>
									{ancestor.name}
								</Button>
							))}
						</nav>
						<Button
							variant="outline"
							onClick={() => selectFolder(data.folder?.parentId ?? null)}
							disabled={uploadWorking}
						>
							{zh ? localizeUiText(language, "上级文件夹") : "Parent folder"}
						</Button>
					</>
				) : null}

				<form
					data-slot="document-search"
					onSubmit={(event) => {
						event.preventDefault();
						setSearch(draft.trim());
						setPage(1);
					}}
				>
					<Label htmlFor={`document-search-${companyId}`}>
						{zh
							? localizeUiText(language, "搜索文件名称")
							: "Search file names"}
					</Label>
					<Input
						id={`document-search-${companyId}`}
						placeholder={localizeUiText(
							language,
							"搜索文件名称",
							"Search file names",
						)}
						value={draft}
						maxLength={255}
						onChange={(event) => setDraft(event.target.value)}
					/>
					<Button type="submit" variant="outline">
						{zh ? localizeUiText(language, "搜索") : "Search"}
					</Button>
				</form>
				<details data-slot="document-options" data-tool="filter">
					<summary>
						{zh ? localizeUiText(language, "筛选文档") : "Filter documents"}
						{Object.keys(filters).length ? " · ✓" : ""}
					</summary>
					<form
						data-slot="document-filters"
						onSubmit={(event) => {
							event.preventDefault();
							if (startDraft && endDraft && startDraft > endDraft) {
								setFilterError(
									zh
										? localizeUiText(language, "开始日期不能晚于结束日期")
										: "Start date must not follow end date",
								);
								return;
							}
							const start = startDraft
								? new Date(`${startDraft}T00:00:00`)
								: undefined;
							const end = endDraft
								? new Date(`${endDraft}T00:00:00`)
								: undefined;
							if (end) end.setDate(end.getDate() + 1);
							if (
								(start && !Number.isFinite(start.getTime())) ||
								(end && !Number.isFinite(end.getTime()))
							) {
								setFilterError(
									zh ? localizeUiText(language, "日期无效") : "Invalid date",
								);
								return;
							}
							setFilterError("");
							setFilters({
								fileType: typeDraft,
								source: sourceDraft,
								createdFrom: start?.toISOString(),
								createdBefore: end?.toISOString(),
							});
							setPage(1);
						}}
					>
						<Label htmlFor={`document-source-${companyId}`}>
							{zh ? localizeUiText(language, "上传方式") : "Upload source"}
						</Label>
						<Select
							value={sourceDraft ?? "ALL"}
							onValueChange={(value) =>
								setSourceDraft(
									documentSources.find(([source]) => source === value)?.[0],
								)
							}
						>
							<SelectTrigger id={`document-source-${companyId}`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="ALL">
									{zh
										? localizeUiText(language, "全部上传方式")
										: "All upload sources"}
								</SelectItem>
								{documentSources.map(([source, cn, en]) => (
									<SelectItem key={source} value={source}>
										{zh ? cn : en}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Label htmlFor={`document-type-${companyId}`}>
							{zh ? localizeUiText(language, "文件类型") : "File type"}
						</Label>
						<Select
							value={typeDraft ?? "ALL"}
							onValueChange={(value) =>
								setTypeDraft(fileTypes.find(([type]) => type === value)?.[0])
							}
						>
							<SelectTrigger id={`document-type-${companyId}`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="ALL">
									{zh
										? localizeUiText(language, "全部文件类型")
										: "All file types"}
								</SelectItem>
								{fileTypes.map(([type, cn, en]) => (
									<SelectItem key={type} value={type}>
										{zh ? cn : en}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Label htmlFor={`document-start-${companyId}`}>
							{zh ? localizeUiText(language, "开始日期") : "Start date"}
						</Label>
						<Input
							id={`document-start-${companyId}`}
							type="date"
							value={startDraft}
							max={endDraft || undefined}
							onChange={(event) => setStartDraft(event.target.value)}
						/>
						<Label htmlFor={`document-end-${companyId}`}>
							{zh ? localizeUiText(language, "结束日期") : "End date"}
						</Label>
						<Input
							id={`document-end-${companyId}`}
							type="date"
							value={endDraft}
							min={startDraft || undefined}
							onChange={(event) => setEndDraft(event.target.value)}
						/>
						<p>
							{zh
								? localizeUiText(
										language,
										"按当前浏览器时区，包含开始和结束当天。",
									)
								: "Uses your browser time zone and includes both selected days."}
						</p>
						<Button type="submit" variant="outline">
							{zh ? localizeUiText(language, "筛选") : "Filter"}
						</Button>
						<Button
							type="button"
							variant="ghost"
							onClick={() => {
								setTypeDraft(undefined);
								setSourceDraft(undefined);
								setStartDraft("");
								setEndDraft("");
								setFilters({});
								setFilterError("");
								setPage(1);
							}}
						>
							{zh ? localizeUiText(language, "重置筛选") : "Reset filters"}
						</Button>
						{filterError ? (
							<Alert>
								<AlertDescription>{filterError}</AlertDescription>
							</Alert>
						) : null}
					</form>
				</details>
			</div>
			<div data-slot="customer-document-layout">
				{data ? (
					<aside data-slot="document-folder-sidebar">
						<CustomerDocumentFolderTree
							companyId={companyId}
							publicPool={publicPool}
							permissionKey={permissionKey}
							selected={folderId}
							disabled={uploadWorking}
							onSelect={selectFolder}
						/>
					</aside>
				) : null}
				<div data-slot="customer-document-results">
					{query.error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{query.error.message}
								<Button variant="outline" onClick={() => void query.refetch()}>
									{zh
										? localizeUiText(language, "重试文档")
										: "Retry documents"}
								</Button>
							</AlertDescription>
						</Alert>
					) : null}
					{query.isPending ? (
						<p>
							{zh
								? localizeUiText(language, "正在读取文档")
								: "Loading documents"}
						</p>
					) : null}
					{data ? (
						<>
							<div data-slot="document-bulk" hidden={!selected.length}>
								<p>
									{zh
										? localizeUiText(language, {
												parts: [
													"已选择 ",
													" 个文档（最多 200 个，可逐页选择）",
												],
												values: [selected.length],
											})
										: `${selected.length} selected (up to 200, across pages)`}
								</p>
								<Button
									variant="outline"
									disabled={!selected.length || uploadWorking}
									onClick={() => setSelected([])}
								>
									{zh
										? localizeUiText(language, "清空选择")
										: "Clear selection"}
								</Button>
								<CustomerDocumentBundle
									companyId={companyId}
									publicPool={publicPool}
									selected={selected}
									allowed={allowedDownload}
									onWorkingChanged={(working) => {
										uploadLock.current = working;
										setUploadWorking(working);
									}}
									onFailed={() => {
										setSelected([]);
										void query.refetch();
										void access.retry();
										void queryClient.invalidateQueries({
											queryKey: trpc.access.recordPermissions.queryKey({
												resource: "company",
												recordId: companyId,
											}),
										});
									}}
								/>
								<CustomerDocumentMove
									companyId={companyId}
									publicPool={publicPool}
									permissionKey={permissionKey}
									selected={selected}
									onSelectionChanged={setSelected}
									allowed={allowedMove}
									onMoved={() => {
										setSelected([]);
										setPage(1);
									}}
								/>
							</div>
							{!pageSelectionFits ? (
								<Alert>
									<AlertDescription>
										{zh
											? localizeUiText(
													language,
													"选中整页将超过 200 个文档，请逐条选择或先取消部分选择。",
												)
											: "Selecting this page would exceed 200 documents. Select individual files or remove some selections first."}
									</AlertDescription>
								</Alert>
							) : null}
							<SimpleTable
								columns={[
									{
										header: (
											<Checkbox
												aria-label={
													zh
														? localizeUiText(language, "选择当前页文档")
														: "Select documents on this page"
												}
												checked={
													pageSelected
														? true
														: data.rows.some((row) =>
																	selected.some((item) => item.id === row.id),
																)
															? "indeterminate"
															: false
												}
												disabled={
													!allowedSelection ||
													!data.rows.length ||
													(!pageSelected && !pageSelectionFits)
												}
												onCheckedChange={(checked) => {
													if (!allowedSelection) return;
													setSelected((current) =>
														checked === true
															? current.length +
																	data.rows.filter(
																		(row) =>
																			!current.some(
																				(item) => item.id === row.id,
																			),
																	).length >
																200
																? current
																: [
																		...current,
																		...data.rows
																			.filter(
																				(row) =>
																					!current.some(
																						(item) => item.id === row.id,
																					),
																			)
																			.map(({ id, name, version }) => ({
																				id,
																				name,
																				version,
																			})),
																	]
															: current.filter(
																	(item) =>
																		!data.rows.some(
																			(row) => row.id === item.id,
																		),
																),
													);
												}}
											/>
										),
									},
									{
										header: zh
											? localizeUiText(language, "文件名称")
											: "File name",
									},
									{
										header: zh
											? localizeUiText(language, "父级文件夹")
											: "Parent folder",
									},
									{
										header: zh
											? localizeUiText(language, "文件大小")
											: "File size",
									},
									{
										header: zh
											? localizeUiText(language, "上传时间")
											: "Uploaded at",
									},
									{ header: zh ? localizeUiText(language, "操作") : "Actions" },
								]}
							>
								{(() => {
									const canPreviewDocuments =
										data.storageAvailable &&
										canDownload &&
										(publicPool || recordAccess.can("download"));
									const previewItems: AttachmentPreviewItem[] =
										canPreviewDocuments
											? data.rows.map((item) => ({
													pdfSource: { kind: "customerDocument", documentId: item.id },
													filename: item.name,
													mimeType: item.contentType,
													url: `/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}/${encodeURIComponent(item.id)}`,
												}))
											: [];
									return data.rows.map((document, index) => (
									<SimpleTableRow key={document.id}>
										<TableCell>
											<Checkbox
												aria-label={
													zh
														? localizeUiText(language, {
																parts: ["选择 ", ""],
																values: [document.name],
															})
														: `Select ${document.name}`
												}
												checked={selected.some(
													(item) => item.id === document.id,
												)}
												disabled={
													!allowedSelection ||
													(selected.length >= 200 &&
														!selected.some((item) => item.id === document.id))
												}
												onCheckedChange={(checked) => {
													if (!allowedSelection) return;
													setSelected((current) =>
														checked === true
															? current.some(
																	(item) => item.id === document.id,
																) || current.length >= 200
																? current
																: [
																		...current,
																		{
																			id: document.id,
																			name: document.name,
																			version: document.version,
																		},
																	]
															: current.filter(
																	(item) => item.id !== document.id,
																),
													);
												}}
											/>
										</TableCell>
										<TableCell>
											{canPreviewDocuments ? (
												<AttachmentPreview
													filename={document.name}
													mimeType={document.contentType}
													url={`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}/${encodeURIComponent(document.id)}`}
													items={previewItems}
													initialIndex={index}
													triggerContent={
														<DocumentFileName name={document.name} />
													}
												/>
											) : (
												<DocumentFileName name={document.name} />
											)}
										</TableCell>
										<TableCell>
											{document.folder ? (
												<Button
													variant="link"
													disabled={uploadWorking}
													onClick={() => {
														if (document.folder)
															selectFolder(document.folder.id);
													}}
												>
													{document.folder.name}
												</Button>
											) : (
												"—"
											)}
										</TableCell>
										<TableCell>
											{BigInt(document.byteSize).toLocaleString(
												localeFor(language),
											)}{" "}
											B
										</TableCell>
										<TableCell>
											<time dateTime={document.createdAt}>
												{new Date(document.createdAt).toLocaleString(
													localeFor(language),
												)}
											</time>
										</TableCell>
										<TableCell>
											{allowedDelete ? (
												<Button
													variant="outline"
													disabled={deletion.isPending}
													onClick={() => {
														deletion.reset();
														setDeleting(document);
													}}
												>
													{zh ? localizeUiText(language, "删除") : "Delete"}
												</Button>
											) : null}
											{data.storageAvailable &&
											canDownload &&
											(publicPool || recordAccess.can("download")) ? (
												<Button asChild variant="link">
													<a
														href={`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}/${encodeURIComponent(document.id)}`}
														download={document.name}
													>
														{zh ? localizeUiText(language, "下载") : "Download"}
													</a>
												</Button>
											) : (
												"—"
											)}
										</TableCell>
									</SimpleTableRow>
									));
								})()}
							</SimpleTable>
							{!data.rows.length ? (
								<p>
									{zh ? localizeUiText(language, "暂无数据") : "No documents"}
								</p>
							) : null}
							<div data-slot="record-pagination">
								<p>
									{zh
										? localizeUiText(language, {
												parts: ["共 ", " 条，第 ", " / ", " 页"],
												values: [data.total, data.page, pages],
											})
										: `${data.total} documents, page ${data.page} of ${pages}`}
								</p>
								<Select
									value={String(pageSize)}
									disabled={query.isFetching || uploadWorking}
									onValueChange={(value) => {
										const size = Number(value);
										if (![20, 50, 100].includes(size)) return;
										setPageSize(size);
										setPage(1);
									}}
								>
									<SelectTrigger
										aria-label={
											zh
												? localizeUiText(language, "每页文档数")
												: "Documents per page"
										}
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{[20, 50, 100].map((size) => (
											<SelectItem key={size} value={String(size)}>
												{zh
													? localizeUiText(language, {
															parts: ["", " 条/页"],
															values: [size],
														})
													: `${size} per page`}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								<Button
									variant="outline"
									disabled={page <= 1 || query.isFetching}
									onClick={() => setPage((value) => value - 1)}
								>
									{zh
										? localizeUiText(language, "上一页文档")
										: "Previous documents"}
								</Button>
								<Button
									variant="outline"
									disabled={page >= pages || query.isFetching}
									onClick={() => setPage((value) => value + 1)}
								>
									{zh
										? localizeUiText(language, "下一页文档")
										: "Next documents"}
								</Button>
							</div>
						</>
					) : null}
				</div>
			</div>
		</>
	);
}
