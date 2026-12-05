"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { CustomerDocumentFolderTree } from "./customer-document-folder-tree";

export type SelectedCustomerDocument = {
	id: string;
	name: string;
	version: number;
};

export function CustomerDocumentMove({
	companyId,
	publicPool,
	permissionKey,
	selected,
	allowed,
	onMoved,
	onSelectionChanged,
}: {
	companyId: string;
	publicPool: boolean;
	permissionKey: string;
	selected: SelectedCustomerDocument[];
	allowed: boolean;
	onMoved: () => void;
	onSelectionChanged: (documents: SelectedCustomerDocument[]) => void;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const [folderId, setFolderId] = useState<string | null>(null);
	const refresh = () =>
		Promise.all([
			cache.invalidateQueries({
				queryKey: (publicPool
					? trpc.customerPool.documentList
					: trpc.companies.documentList
				).pathKey(),
			}),
			cache.invalidateQueries({ queryKey: trpc.access.me.pathKey() }),
			cache.invalidateQueries({
				queryKey: trpc.access.recordPermissions.pathKey(),
			}),
		]);
	const mutation = useMutation({
		...(publicPool
			? trpc.customerPool.documentMove
			: trpc.companies.documentMove
		).mutationOptions(),
		onSuccess: async () => {
			setOpen(false);
			onMoved();
			await refresh();
		},
		onError: async () => {
			await refresh();
		},
	});
	const refreshSelection = useMutation({
		mutationFn: async () => {
			if (!allowed || !selected.length)
				throw new Error(
					zh
						? localizeUiText(language, "没有移动权限")
						: "Move permission required",
				);
			return cache.fetchQuery({
				...(publicPool
					? trpc.customerPool.documentSelection
					: trpc.companies.documentSelection
				).queryOptions({
					companyId,
					documentIds: selected.map((document) => document.id),
				}),
				staleTime: 0,
			});
		},
		onSuccess: (documents) => {
			onSelectionChanged(documents);
			mutation.reset();
		},
		onError: async () => {
			await refresh();
		},
	});
	return (
		<>
			<Button
				variant="outline"
				disabled={!allowed || !selected.length}
				onClick={() => {
					mutation.reset();
					refreshSelection.reset();
					setFolderId(null);
					setOpen(true);
				}}
			>
				{zh ? localizeUiText(language, "移动到") : "Move to"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!mutation.isPending && !refreshSelection.isPending)
						setOpen(value);
				}}
			>
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "移动文档") : "Move documents"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["将 ", " 个文档移动到当前客户的目标目录。"],
										values: [selected.length],
									})
								: `Move ${selected.length} documents to a folder in this customer.`}
						</DialogDescription>
					</DialogHeader>
					<ul>
						{selected.map((document) => (
							<li key={document.id}>{document.name}</li>
						))}
					</ul>
					{allowed ? (
						<CustomerDocumentFolderTree
							companyId={companyId}
							publicPool={publicPool}
							permissionKey={permissionKey}
							selected={folderId}
							disabled={mutation.isPending || refreshSelection.isPending}
							hideAll
							onSelect={(value) => {
								if (value !== undefined) setFolderId(value);
							}}
						/>
					) : (
						<Alert>
							<AlertDescription>
								{zh
									? localizeUiText(language, "移动权限已失效")
									: "Move permission is unavailable"}
							</AlertDescription>
						</Alert>
					)}
					{mutation.error ? (
						<Alert variant="destructive">
							<AlertDescription>{mutation.error.message}</AlertDescription>
						</Alert>
					) : null}
					{refreshSelection.error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{refreshSelection.error.message}
							</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={
								!allowed || mutation.isPending || refreshSelection.isPending
							}
							onClick={() => refreshSelection.mutate()}
						>
							{zh
								? localizeUiText(language, "刷新所选文档")
								: "Refresh selected documents"}
						</Button>
						<Button
							variant="outline"
							disabled={mutation.isPending || refreshSelection.isPending}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								!allowed ||
								!selected.length ||
								mutation.isPending ||
								refreshSelection.isPending
							}
							onClick={() => {
								if (
									!allowed ||
									!selected.length ||
									selected.length > 200 ||
									mutation.isPending ||
									refreshSelection.isPending
								)
									return;
								mutation.mutate({
									companyId,
									folderId,
									documents: selected.map(({ id, version }) => ({
										id,
										version,
									})),
								});
							}}
						>
							{zh ? localizeUiText(language, "确认移动") : "Move documents"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
