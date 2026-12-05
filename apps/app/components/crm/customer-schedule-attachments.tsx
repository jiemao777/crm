"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerDocumentUpload } from "./customer-document-upload";

export type ScheduleAttachment = { id: string; name: string };

export function CustomerScheduleAttachments({
	companyId,
	selected,
	onChange,
	disabled,
	uploadAllowed,
	onWorkingChange,
	remarks,
}: {
	companyId: string;
	selected: ScheduleAttachment[];
	onChange: (documents: ScheduleAttachment[]) => void;
	disabled: boolean;
	uploadAllowed: boolean;
	onWorkingChange: (working: boolean) => void;
	remarks: ReactNode;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const access = useAccess();
	const recordAccess = useRecordAccess("company", companyId);
	const id = useId();
	const [search, setSearch] = useState("");
	const [page, setPage] = useState(1);
	const readAllowed = access.can("company", "read") && recordAccess.can("read");
	const permissionKey = JSON.stringify(access.permission);
	const { queryKey, queryFn } = trpc.companies.documentList.queryOptions({
		companyId,
		q: search,
		page,
		pageSize: 20,
		folderPage: 1,
	});
	const query = useQuery({
		queryKey: [...queryKey, permissionKey],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Schedule attachment query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: readAllowed,
		staleTime: 0,
		retry: false,
	});
	const data =
		!readAllowed || query.isError || query.isFetching ? undefined : query.data;
	return (
		<Field>
			{access.permission ? (
				<CustomerDocumentUpload
					userId={access.permission.userId}
					companyId={companyId}
					folderId={null}
					publicPool={false}
					allowFolder={false}
					allowDrop
					allowed={
						uploadAllowed &&
						selected.length < 100 &&
						access.can("company", "update") &&
						recordAccess.can("update")
					}
					onWorkingChange={onWorkingChange}
					onPermissionChanged={async () => {
						await Promise.all([
							access.retry(),
							queryClient.invalidateQueries({
								queryKey: trpc.access.recordPermissions.pathKey(),
							}),
							query.refetch(),
						]);
					}}
					onUploaded={async (documents) => {
						if (documents)
							onChange([
								...selected,
								...documents.filter(
									(document) => !selected.some((row) => row.id === document.id),
								),
							]);
						const result = await query.refetch();
						if (result.isError) throw result.error;
					}}
				>
					{remarks}
				</CustomerDocumentUpload>
			) : (
				remarks
			)}
			<FieldLabel htmlFor={id}>
				{zh ? "关联客户文档作为附件" : "Attach customer documents"}
			</FieldLabel>
			<Input
				id={id}
				value={search}
				disabled={disabled || !readAllowed}
				maxLength={255}
				onChange={(event) => {
					setSearch(event.target.value);
					setPage(1);
				}}
			/>
			{selected.map((document) => (
				<div key={document.id}>
					<span>{document.name}</span>
					<Button
						type="button"
						variant="ghost"
						disabled={disabled}
						onClick={() =>
							onChange(selected.filter((row) => row.id !== document.id))
						}
					>
						{zh ? "移除关联" : "Remove attachment"}
					</Button>
				</div>
			))}
			{query.isError && (
				<p role="alert">{zh ? "文档读取失败" : "Could not load documents"}</p>
			)}
			{!readAllowed ? (
				<p role="status">
					{access.can("company", "read") ? recordAccess.reason : access.reason}
				</p>
			) : null}
			<Button
				type="button"
				variant="outline"
				disabled={disabled || !readAllowed || query.isFetching}
				onClick={() => void query.refetch()}
			>
				{zh ? "刷新文档" : "Refresh documents"}
			</Button>
			{data?.rows.map((document) => {
				const checked = selected.some((row) => row.id === document.id);
				return (
					<Field key={document.id} orientation="horizontal">
						<Checkbox
							id={`${id}-${document.id}`}
							checked={checked}
							disabled={
								disabled ||
								query.isFetching ||
								(!checked && selected.length >= 100)
							}
							onCheckedChange={(value) => {
								if (value === true && !checked && selected.length < 100)
									onChange([
										...selected,
										{ id: document.id, name: document.name },
									]);
								else if (value === false)
									onChange(selected.filter((row) => row.id !== document.id));
							}}
						/>
						<FieldLabel htmlFor={`${id}-${document.id}`}>
							{document.name}
						</FieldLabel>
					</Field>
				);
			})}
			{data && !data.rows.length && (
				<p>{zh ? "没有可用文档" : "No documents available"}</p>
			)}
			<Button
				type="button"
				variant="outline"
				disabled={disabled || !readAllowed || query.isFetching || page <= 1}
				onClick={() => setPage(page - 1)}
			>
				{zh ? "上一页" : "Previous page"}
			</Button>
			<Button
				type="button"
				variant="outline"
				disabled={
					disabled || query.isFetching || !data || page * 20 >= data.total
				}
				onClick={() => setPage(page + 1)}
			>
				{zh ? "下一页" : "Next page"}
			</Button>
		</Field>
	);
}
