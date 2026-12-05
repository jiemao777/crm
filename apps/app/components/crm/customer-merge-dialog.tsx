"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { MergeReview } from "@/app/(app)/[slug]/companies/merge-review";
import {
	CUSTOMER_MERGE_CANDIDATE_LIMIT,
	type CustomerMergeCandidate,
	toggleCustomerMergeCandidate,
} from "@/lib/customer-merge-candidates";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function CustomerMergeDialog({
	company,
}: {
	company: CustomerMergeCandidate;
}) {
	const access = useAccess();
	const record = useRecordAccess("company", company.id);
	if (
		access.pending ||
		!access.can("company", "read") ||
		!access.can("company", "merge") ||
		!record.can("read") ||
		!record.can("merge")
	)
		return null;
	return (
		<AllowedMerge
			key={JSON.stringify([company.id, access.permission])}
			company={company}
			permissionKey={JSON.stringify(access.permission)}
		/>
	);
}

function AllowedMerge({
	company,
	permissionKey,
}: {
	company: CustomerMergeCandidate;
	permissionKey: string;
}) {
	const [open, setOpen] = useState(false);
	const { language } = useLanguage();
	return (
		<>
			<Button variant="outline" size="sm" onClick={() => setOpen(true)}>
				{localizeUiText(language, "合并客户", "Merge customers")}
			</Button>
			{open ? (
				<MergeSelection
					company={company}
					permissionKey={permissionKey}
					onClose={() => setOpen(false)}
				/>
			) : null}
		</>
	);
}

function MergeSelection({
	company,
	permissionKey,
	onClose,
}: {
	company: CustomerMergeCandidate;
	permissionKey: string;
	onClose: () => void;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const router = useRouter();
	const workspaceUrl = useWorkspaceUrl();
	const id = useId();
	const [draft, setDraft] = useState("");
	const [search, setSearch] = useState({ q: "", page: 1 });
	const [selected, setSelected] = useState<CustomerMergeCandidate[]>([]);
	const [review, setReview] = useState(false);
	const [busy, setBusy] = useState(false);
	const [mainId, setMainId] = useState(company.id);
	const participants = [company, ...selected];
	const keepId = participants.some((row) => row.id === mainId)
		? mainId
		: company.id;
	const mergeIds = participants
		.filter((row) => row.id !== keepId)
		.map((row) => row.id);
	const listOptions = trpc.companies.list.queryOptions({
		...search,
		pageSize: 10,
		scope: "all",
	});
	const list = useQuery({
		...listOptions,
		queryKey: [
			[...listOptions.queryKey[0], permissionKey],
			listOptions.queryKey[1],
		],
		queryFn: (context) => {
			if (typeof listOptions.queryFn !== "function")
				throw new Error("Candidate query unavailable");
			return listOptions.queryFn({
				...context,
				queryKey: listOptions.queryKey,
			});
		},
		enabled: !review,
		retry: false,
	});
	const rows = list.isError
		? []
		: (list.data?.rows ?? []).filter((row) => row.id !== company.id);
	const ids = [
		...new Set([
			company.id,
			...selected.map((row) => row.id),
			...rows.map((row) => row.id),
		]),
	];
	const permissions = useQueries({
		queries: ids.map((recordId) => {
			const options = trpc.access.recordPermissions.queryOptions({
				resource: "company",
				recordId,
			});
			return {
				...options,
				queryKey: [
					[...options.queryKey[0], permissionKey],
					options.queryKey[1],
				] as typeof options.queryKey,
				queryFn: (
					context: Parameters<
						Exclude<typeof options.queryFn, symbol | undefined>
					>[0],
				) => {
					if (typeof options.queryFn !== "function")
						throw new Error("Record access query unavailable");
					return options.queryFn({ ...context, queryKey: options.queryKey });
				},
				retry: false,
				staleTime: 0,
				refetchInterval: 15000,
			};
		}),
	});
	const permission = (recordId: string) => permissions[ids.indexOf(recordId)];
	const readable = (recordId: string) => {
		const query = permission(recordId);
		return !query?.isError && query?.data?.read === true;
	};
	const mergeable = (recordId: string) =>
		readable(recordId) && permission(recordId)?.data?.merge === true;
	const allowed =
		mergeable(company.id) &&
		selected.length > 0 &&
		selected.every((row) => mergeable(row.id));
	const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / 10));
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) onClose();
			}}
		>
			<DialogContent size="wide" scrollable showCloseButton={!busy}>
				<DialogHeader>
					<DialogTitle>{text("合并客户", "Merge customers")}</DialogTitle>
					<DialogDescription>
						{text(
							"可搜索并选择其他可读且有合并权限的客户。下一步选择主客户，核对字段和关联数据，确认前不会修改记录。",
							"Select other readable customers with merge permission. Choose the main customer and review fields and related records next; selection does not modify records.",
						)}
					</DialogDescription>
				</DialogHeader>
				<p>
					{text("当前客户", "Current customer")}：
					{readable(company.id)
						? company.name
						: text(
								"正在核对权限或记录已不可读",
								"Checking access or record is no longer readable",
							)}
				</p>
				{review ? (
					allowed ? (
						<>
							<Field>
								<FieldLabel htmlFor={`${id}-main`}>
									{text(
										"主客户（保留客户编号和名称）",
										"Main customer (retains customer ID and name)",
									)}
								</FieldLabel>
								<Select
									value={keepId}
									disabled={busy}
									onValueChange={setMainId}
								>
									<SelectTrigger id={`${id}-main`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{participants.map((row) => (
											<SelectItem key={row.id} value={row.id}>
												{row.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<MergeReview
								key={JSON.stringify([keepId, mergeIds])}
								keepId={keepId}
								mergeIds={mergeIds}
								allowed={allowed}
								onBusy={setBusy}
								onCancel={() => setReview(false)}
								onDone={async () => {
									router.replace(
										workspaceUrl(`/companies/${encodeURIComponent(keepId)}`),
									);
									onClose();
									await cache.company();
								}}
							/>
						</>
					) : (
						<Alert>
							<AlertDescription>
								{text(
									"所选客户权限已变更或尚未确认，不能继续合并。",
									"Selected customer permissions changed or are not confirmed. Merge is unavailable.",
								)}
								<Button
									variant="outline"
									disabled={busy}
									onClick={() => setReview(false)}
								>
									{text("返回选择", "Back to selection")}
								</Button>
							</AlertDescription>
						</Alert>
					)
				) : (
					<>
						<form
							className="flex flex-wrap items-end gap-2"
							onSubmit={(event) => {
								event.preventDefault();
								setSearch({ q: draft.trim(), page: 1 });
							}}
						>
							<Field className="flex-1">
								<FieldLabel htmlFor={id}>
									{text("搜索客户", "Search customers")}
								</FieldLabel>
								<Input
									id={id}
									value={draft}
									onChange={(event) => setDraft(event.target.value)}
								/>
							</Field>
							<Button type="submit" variant="outline">
								{text("搜索", "Search")}
							</Button>
						</form>
						{list.isPending ? (
							<p role="status">
								{text("正在读取候选客户…", "Loading candidates…")}
							</p>
						) : null}
						{list.isError ? (
							<Alert>
								<AlertDescription>
									{text("候选客户读取失败", "Could not load candidates")}
									<Button
										variant="outline"
										disabled={list.isFetching}
										onClick={() => void list.refetch()}
									>
										{text("重试", "Retry")}
									</Button>
								</AlertDescription>
							</Alert>
						) : null}
						<SimpleTable
							columns={[
								{ header: text("选择", "Select") },
								{ header: text("客户名称", "Customer name") },
								{ header: text("合并权限", "Merge access") },
							]}
						>
							{rows.map((row) => (
								<SimpleTableRow key={row.id}>
									<TableCell>
										<Checkbox
											aria-label={
												readable(row.id)
													? `${text("选择", "Select")} ${row.name}`
													: text("不可选记录", "Unavailable record")
											}
											checked={selected.some((item) => item.id === row.id)}
											disabled={
												!mergeable(row.id) ||
												(selected.length >= CUSTOMER_MERGE_CANDIDATE_LIMIT &&
													!selected.some((item) => item.id === row.id))
											}
											onCheckedChange={() =>
												setSelected((previous) =>
													toggleCustomerMergeCandidate(company.id, previous, {
														id: row.id,
														name: row.name,
													}),
												)
											}
										/>
									</TableCell>
									<TableCell>{readable(row.id) ? row.name : "—"}</TableCell>
									<TableCell>
										{permission(row.id)?.isPending
											? text("正在核对", "Checking")
											: mergeable(row.id)
												? text("可合并", "Allowed")
												: text("不可合并", "Unavailable")}
									</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
						{!list.isPending && !list.isError && rows.length === 0 ? (
							<p>
								{text(
									"本页没有其他候选客户",
									"No other candidates on this page",
								)}
							</p>
						) : null}
						<div className="flex flex-wrap items-center gap-2">
							<span>
								{search.page} / {pages}
							</span>
							<Button
								variant="outline"
								disabled={search.page === 1 || list.isFetching}
								onClick={() =>
									setSearch((previous) => ({
										...previous,
										page: previous.page - 1,
									}))
								}
							>
								{text("上一页", "Previous")}
							</Button>
							<Button
								variant="outline"
								disabled={
									search.page >= pages || list.isFetching || list.isError
								}
								onClick={() =>
									setSearch((previous) => ({
										...previous,
										page: previous.page + 1,
									}))
								}
							>
								{text("下一页", "Next")}
							</Button>
						</div>
						<p>
							{text("已选其他客户", "Other customers selected")}：
							{selected.length} / {CUSTOMER_MERGE_CANDIDATE_LIMIT}
						</p>
						<ul>
							{selected.map((row) => (
								<li key={row.id}>
									{readable(row.id)
										? row.name
										: text(
												"记录不可读或权限尚未确认",
												"Record unreadable or access unconfirmed",
											)}
									<Button
										variant="ghost"
										size="sm"
										onClick={() =>
											setSelected((previous) =>
												previous.filter((item) => item.id !== row.id),
											)
										}
									>
										{text("移除", "Remove")}
									</Button>
								</li>
							))}
						</ul>
						<Button disabled={!allowed} onClick={() => setReview(true)}>
							{text("下一步：核对合并资料", "Next: review merge")}
						</Button>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}
