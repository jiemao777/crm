"use client";

import { grantScopes } from "@crm/db/access-policy";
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
import { z } from "zod";
import {
	customerDocumentArchiveRequestKey,
	readCustomerDocumentArchiveRequest,
	saveCustomerDocumentArchiveRequest,
} from "@/lib/customer-document-archive-request";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerDocumentFolderTree } from "./customer-document-folder-tree";

export function CustomerDocumentMailArchive({
	companyId,
	publicPool,
	attachment,
	canDownload,
}: {
	companyId: string;
	publicPool: boolean;
	attachment: { id: string; filename: string };
	canDownload: boolean;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const cache = useQueryClient();
	const access = useAccess();
	const record = useRecordAccess("company", companyId, !publicPool);
	const permission = access.permission;
	const allowed =
		!!permission &&
		canDownload &&
		access.can("mail", "read") &&
		access.can("mail", "download") &&
		(permission.enabled
			? publicPool
				? grantScopes(permission.grants, "customer_pool", "read").includes(
						"all",
					) &&
					grantScopes(permission.grants, "customer_pool", "update").includes(
						"all",
					)
				: access.can("company", "read") &&
					access.can("company", "update") &&
					record.can("read") &&
					record.can("update")
			: permission.systemRole === "owner" || permission.systemRole === "admin");
	const [open, setOpen] = useState(false);
	const [folderId, setFolderId] = useState<string | null>(null);
	const [archived, setArchived] = useState(false);
	const [recoveryError, setRecoveryError] = useState<string | null>(null);
	const requestKey = permission
		? customerDocumentArchiveRequestKey(
				permission.userId,
				companyId,
				publicPool,
				attachment.id,
			)
		: null;
	const [requestId, setRequestId] = useState(() => crypto.randomUUID());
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
			cache.invalidateQueries({ queryKey: trpc.google.thread.pathKey() }),
		]);
	const mutation = useMutation({
		mutationFn: async () => {
			if (!allowed)
				throw new Error(
					zh
						? localizeUiText(language, "没有附件归档权限")
						: "Attachment archive permission required",
				);
			if (!requestKey)
				throw new Error("Attachment archive permission required");
			saveCustomerDocumentArchiveRequest(sessionStorage, requestKey, {
				requestId,
				folderId,
			});
			const response = await fetch(
				`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}/archive-mail`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						attachmentId: attachment.id,
						folderId,
						requestId,
					}),
				},
			);
			const body: unknown = await response.json();
			if (!response.ok) {
				const error = z.object({ message: z.string() }).safeParse(body);
				throw new Error(
					error.success
						? error.data.message
						: zh
							? localizeUiText(language, "附件归档失败")
							: "Attachment archive failed",
				);
			}
			return z
				.object({
					id: z.string(),
					name: z.string(),
					version: z.number().int().positive(),
				})
				.parse(body);
		},
		onSuccess: async () => {
			if (requestKey) {
				try {
					sessionStorage.removeItem(requestKey);
				} catch {}
			}
			setArchived(true);
			setOpen(false);
			await refresh();
		},
		onError: async () => {
			await refresh();
		},
	});
	if (!allowed) return null;
	return (
		<>
			<Button
				variant="ghost"
				disabled={archived || mutation.isPending}
				onClick={() => {
					mutation.reset();
					setRecoveryError(null);
					try {
						const pending = requestKey
							? readCustomerDocumentArchiveRequest(sessionStorage, requestKey)
							: null;
						if (pending) {
							setRequestId(pending.requestId);
							setFolderId(pending.folderId);
						}
					} catch {
						setRecoveryError(
							zh
								? localizeUiText(
										language,
										"无法恢复归档请求，请检查浏览器存储后重试",
									)
								: "Unable to recover the archive request. Check browser storage and retry.",
						);
					}
					setOpen(true);
				}}
			>
				{archived
					? zh
						? localizeUiText(language, "已归档到客户")
						: "Archived to customer"
					: zh
						? localizeUiText(language, "归档到客户")
						: "Archive to customer"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!mutation.isPending) setOpen(value);
				}}
			>
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "归档邮件附件")
								: "Archive email attachment"}
						</DialogTitle>
						<DialogDescription>
							<span className="block font-medium">{attachment.filename}</span>
							{localizeUiText(
								language,
								"确认后会将附件复制到这封邮件关联客户的文档目录，原邮件和附件仍保留。",
								"Confirm to copy the attachment to the linked customer's documents. The original email and attachment stay in the mailbox.",
							)}
						</DialogDescription>
					</DialogHeader>
					<CustomerDocumentFolderTree
						companyId={companyId}
						publicPool={publicPool}
						permissionKey={JSON.stringify(permission)}
						selected={folderId}
						disabled={mutation.isPending}
						hideAll
						onSelect={(value) => {
							if (!mutation.isPending && (value ?? null) !== folderId) {
								setFolderId(value ?? null);
								setRequestId(crypto.randomUUID());
							}
						}}
					/>
					{mutation.error || recoveryError ? (
						<Alert variant="destructive">
							<AlertDescription>
								{recoveryError ?? mutation.error?.message}
							</AlertDescription>
						</Alert>
					) : null}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={mutation.isPending}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={!allowed || mutation.isPending || !!recoveryError}
							onClick={() => {
								if (allowed && !mutation.isPending) mutation.mutate();
							}}
						>
							{mutation.isPending
								? zh
									? localizeUiText(language, "正在归档")
									: "Archiving"
								: zh
									? localizeUiText(language, "确认归档")
									: "Confirm archive"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
