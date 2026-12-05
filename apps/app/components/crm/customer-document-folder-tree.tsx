"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { DocumentFolderBranch } from "@crm/ui/components/document-folder-branch";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

type Props = {
	companyId: string;
	publicPool: boolean;
	permissionKey: string;
	selected: string | null | undefined;
	disabled: boolean;
	hideAll?: boolean;
	onSelect: (id: string | null | undefined) => void;
};

export function CustomerDocumentFolderTree(props: Props) {
	const { language } = useLanguage();
	return (
		<nav
			aria-label={
				language !== "en"
					? localizeUiText(language, "文档目录树")
					: "Document folder tree"
			}
		>
			{!props.hideAll ? (
				<Button
					variant={props.selected === undefined ? "secondary" : "ghost"}
					disabled={props.disabled}
					onClick={() => props.onSelect(undefined)}
				>
					{language !== "en"
						? localizeUiText(language, "全部文档")
						: "All documents"}
				</Button>
			) : null}
			<Button
				variant={props.selected === null ? "secondary" : "ghost"}
				disabled={props.disabled}
				onClick={() => props.onSelect(null)}
			>
				{language !== "en" ? localizeUiText(language, "根目录") : "Root folder"}
			</Button>
			<FolderChildren {...props} parentId={null} ancestors={[]} />
		</nav>
	);
}

function FolderChildren(
	props: Props & { parentId: string | null; ancestors: string[] },
) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [page, setPage] = useState(1);
	const options = (
		props.publicPool
			? trpc.customerPool.documentList
			: trpc.companies.documentList
	).queryOptions({
		companyId: props.companyId,
		folderId: props.parentId,
		folderPage: page,
		page: 1,
		pageSize: 1,
	});
	const query = useQuery({
		queryKey: [...options.queryKey, props.permissionKey],
		queryFn: (context) => {
			if (typeof options.queryFn !== "function")
				throw new Error("Customer folder query is unavailable");
			return options.queryFn({ ...context, queryKey: options.queryKey });
		},
		staleTime: 0,
	});
	if (query.error)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{query.error.message}
					<Button variant="outline" onClick={() => void query.refetch()}>
						{zh ? localizeUiText(language, "重试目录") : "Retry folders"}
					</Button>
				</AlertDescription>
			</Alert>
		);
	if (!query.data)
		return (
			<p>{zh ? localizeUiText(language, "正在读取目录") : "Loading folders"}</p>
		);
	const data = query.data;
	return (
		<>
			<ul>
				{data.folders.map((folder) => (
					<FolderNode key={folder.id} {...props} folder={folder} />
				))}
			</ul>
			{!data.folders.length ? (
				<p>{zh ? localizeUiText(language, "暂无子文件夹") : "No subfolders"}</p>
			) : null}
			{data.folderTotal > data.folderPageSize ? (
				<>
					<p>
						{zh
							? localizeUiText(language, {
									parts: ["共 ", " 个文件夹，第 ", " 页"],
									values: [data.folderTotal, page],
								})
							: `${data.folderTotal} folders, page ${page}`}
					</p>
					<Button
						variant="outline"
						disabled={props.disabled || query.isFetching || page <= 1}
						onClick={() => setPage((value) => value - 1)}
					>
						{zh ? localizeUiText(language, "上一页文件夹") : "Previous folders"}
					</Button>
					<Button
						variant="outline"
						disabled={
							props.disabled ||
							query.isFetching ||
							page * data.folderPageSize >= data.folderTotal
						}
						onClick={() => setPage((value) => value + 1)}
					>
						{zh ? localizeUiText(language, "下一页文件夹") : "Next folders"}
					</Button>
				</>
			) : null}
		</>
	);
}

function FolderNode(
	props: Props & {
		ancestors: string[];
		folder: { id: string; name: string; parentId: string | null };
	},
) {
	const [expanded, setExpanded] = useState(false);
	const { language } = useLanguage();
	if (props.ancestors.includes(props.folder.id) || props.ancestors.length >= 32)
		return (
			<li>
				{language !== "en"
					? localizeUiText(language, "文件夹层级无效")
					: "Invalid folder hierarchy"}
			</li>
		);
	return (
		<DocumentFolderBranch
			name={props.folder.name}
			selected={props.selected === props.folder.id}
			disabled={props.disabled}
			expanded={expanded}
			onSelect={() => props.onSelect(props.folder.id)}
			onExpandedChange={setExpanded}
		>
			{expanded ? (
				<FolderChildren
					{...props}
					parentId={props.folder.id}
					ancestors={[...props.ancestors, props.folder.id]}
				/>
			) : null}
		</DocumentFolderBranch>
	);
}
