"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useMutation } from "@tanstack/react-query";
import {
	type ReactNode,
	useId,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import {
	customerDocumentRequestToken,
	recoverCustomerDocumentRequest,
} from "@/lib/customer-document-request-recovery";
import {
	clearCustomerDocumentUploadPending,
	customerDocumentUploadPendingKey,
	saveCustomerDocumentUploadPending,
	withCustomerDocumentUploadLock,
} from "@/lib/customer-document-upload-pending";
import { customerDocumentUploadReceipt } from "@/lib/customer-document-upload-receipt";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerDocumentUpload({
	userId,
	companyId,
	folderId,
	publicPool,
	allowed,
	onUploaded,
	onWorkingChange,
	onPermissionChanged,
	allowFolder = true,
	allowDrop = false,
	children,
}: {
	userId: string;
	companyId: string;
	folderId: string | null;
	publicPool: boolean;
	allowed: boolean;
	onUploaded: (documents?: { id: string; name: string }[]) => Promise<unknown>;
	onWorkingChange: (working: boolean) => void;
	onPermissionChanged: () => Promise<unknown>;
	allowFolder?: boolean;
	allowDrop?: boolean;
	children?: ReactNode;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const picker = useRef<HTMLInputElement>(null);
	const folderPicker = useRef<HTMLInputElement>(null);
	const active = useRef<AbortController | null>(null);
	const [files, setFiles] = useState<File[]>([]);
	const [folderMode, setFolderMode] = useState(false);
	const [unconfirmed, setUnconfirmed] = useState(false);
	const pendingKey = customerDocumentUploadPendingKey(
		userId,
		companyId,
		publicPool,
		folderId,
	);
	const storedPending = useSyncExternalStore(
		(listener) => {
			window.addEventListener("storage", listener);
			window.addEventListener("customer-document-upload-pending", listener);
			return () => {
				window.removeEventListener("storage", listener);
				window.removeEventListener(
					"customer-document-upload-pending",
					listener,
				);
			};
		},
		() => {
			try {
				return window.localStorage.getItem(pendingKey);
			} catch {
				return "unavailable";
			}
		},
		() => null,
	);
	const unresolved = unconfirmed || storedPending !== null;
	const publishPending = () =>
		window.dispatchEvent(new Event("customer-document-upload-pending"));
	const [checking, setChecking] = useState(false);
	const [checkError, setCheckError] = useState<string | null>(null);
	const [refreshNeeded, setRefreshNeeded] = useState(false);
	const upload = useMutation({
		retry: false,
		mutationFn: async () =>
			withCustomerDocumentUploadLock(pendingKey, async () => {
				if (!allowed || !files.length || unresolved)
					throw new Error(
						zh
							? localizeUiText(language, "请选择文件并确认编辑权限")
							: "Select a file with edit permission",
					);
				if (files.some((file) => file.size > 64 * 1024 * 1024))
					throw new Error(
						zh
							? localizeUiText(language, "文件不能超过 64 MiB")
							: "File exceeds 64 MiB",
					);
				const body = new FormData();
				if (
					folderMode &&
					(files.length > 200 ||
						files.reduce((total, file) => total + file.size, 0) >
							256 * 1024 * 1024)
				)
					throw new Error(
						zh
							? localizeUiText(
									language,
									"每批最多 200 个文件，总大小不超过 256 MiB",
								)
							: "Up to 200 files and 256 MiB per batch",
					);
				for (const file of files) {
					if (folderMode && !file.webkitRelativePath)
						throw new Error(
							zh
								? localizeUiText(language, "浏览器未提供文件夹路径")
								: "Browser did not provide folder paths",
						);
					body.append(
						"file",
						file,
						folderMode ? file.webkitRelativePath : file.name,
					);
				}
				const query = folderId ? `?${new URLSearchParams({ folderId })}` : "";
				const requestId = crypto.randomUUID();
				const pendingId = customerDocumentRequestToken(requestId);
				saveCustomerDocumentUploadPending(
					window.localStorage,
					pendingKey,
					pendingId,
				);
				publishPending();
				let response: Response;
				try {
					response = await fetch(
						`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}${folderMode ? "/folder" : ""}${query}`,
						{
							method: "POST",
							headers: { "x-customer-upload-request": requestId },
							credentials: "same-origin",
							body,
							signal: active.current?.signal,
						},
					);
				} catch {
					setUnconfirmed(true);
					throw new Error(
						zh
							? localizeUiText(
									language,
									"上传已中止或连接中断，请刷新文档确认结果",
								)
							: "Upload stopped or disconnected. Refresh documents to confirm the result.",
					);
				}
				if (response.status === 401 || response.status === 403) {
					setUnconfirmed(true);
					await onPermissionChanged();
					throw new Error(
						zh
							? localizeUiText(language, "登录或客户编辑权限已变化")
							: "Session or customer edit permission has changed",
					);
				}
				if (!response.ok) {
					setUnconfirmed(true);
					throw new Error(
						zh
							? localizeUiText(
									language,
									"上传未确认，请刷新文档后检查结果再重试",
								)
							: "Upload unconfirmed. Refresh documents and check before retrying.",
					);
				}
				setUnconfirmed(true);
				const result: unknown = await response.json();
				const receipt = customerDocumentUploadReceipt(
					result,
					files.map((file) =>
						folderMode ? file.webkitRelativePath : file.name,
					),
					folderMode,
				);
				if (!receipt)
					throw new Error(
						zh
							? localizeUiText(language, "上传结果未确认，请刷新文档")
							: "Upload result unconfirmed. Refresh documents.",
					);
				clearCustomerDocumentUploadPending(
					window.localStorage,
					pendingKey,
					pendingId,
				);
				publishPending();
				setUnconfirmed(false);
				if (!folderMode) return receipt;
			}),
		onSuccess: async (documents) => {
			setFiles([]);
			if (picker.current) picker.current.value = "";
			if (folderPicker.current) folderPicker.current.value = "";
			try {
				await onUploaded(documents);
				setRefreshNeeded(false);
				setCheckError(null);
			} catch {
				setRefreshNeeded(true);
				setCheckError(
					zh
						? localizeUiText(
								language,
								"文件已上传，文档列表刷新失败，请重试刷新。",
							)
						: "File uploaded. Could not refresh documents; retry the refresh.",
				);
			}
		},
		onSettled: () => {
			active.current = null;
			onWorkingChange(false);
		},
	});
	const checkPending = async (stop: boolean) => {
		if (checking || active.current) return;
		setChecking(true);
		onWorkingChange(true);
		setCheckError(null);
		try {
			await withCustomerDocumentUploadLock(pendingKey, async () => {
				const documents = storedPending?.startsWith("server:")
					? await recoverCustomerDocumentRequest({
							companyId,
							folderId,
							publicPool,
							pending: storedPending,
							stop,
							zh,
							onPermissionChanged,
						})
					: undefined;
				await onUploaded(documents);
				if (storedPending !== null) {
					clearCustomerDocumentUploadPending(
						window.localStorage,
						pendingKey,
						storedPending,
					);
					publishPending();
				}
			});
			setFiles([]);
			if (picker.current) picker.current.value = "";
			if (folderPicker.current) folderPicker.current.value = "";
			setUnconfirmed(false);
			upload.reset();
		} catch (failure) {
			setCheckError(
				failure instanceof Error
					? failure.message
					: zh
						? localizeUiText(language, "文档刷新失败，请再次检查")
						: "Document refresh failed. Check again.",
			);
		} finally {
			setChecking(false);
			onWorkingChange(false);
		}
	};
	return (
		<Field
			onDragOver={(event) => {
				if (allowDrop) event.preventDefault();
			}}
			onDrop={(event) => {
				if (!allowDrop) return;
				event.preventDefault();
				if (!allowed || upload.isPending || unresolved || checking) return;
				const dropped = Array.from(event.dataTransfer.files);
				if (
					dropped.length !== 1 ||
					Array.from(event.dataTransfer.items).some(
						(item) => item.webkitGetAsEntry()?.isDirectory,
					)
				) {
					setCheckError(
						zh
							? localizeUiText(language, "请每次拖入一个文件")
							: "Drop one file at a time",
					);
					return;
				}
				setCheckError(null);
				setFiles(dropped);
				setFolderMode(false);
				if (picker.current) picker.current.value = "";
				if (folderPicker.current) folderPicker.current.value = "";
				upload.reset();
			}}
		>
			{children}
			<FieldLabel htmlFor={id}>
				{zh ? localizeUiText(language, "上传文件") : "Upload file"}
			</FieldLabel>
			<Input
				id={id}
				ref={picker}
				type="file"
				disabled={!allowed || upload.isPending || unresolved || checking}
				onChange={(event) => {
					setFiles(Array.from(event.target.files ?? []));
					setFolderMode(false);
					if (folderPicker.current) folderPicker.current.value = "";
					upload.reset();
				}}
			/>
			{allowDrop && (
				<p>
					{zh
						? localizeUiText(language, "可拖入一个文件，然后点击上传")
						: "Drop a file here, then select Upload"}
				</p>
			)}
			{allowFolder && (
				<>
					<FieldLabel htmlFor={`${id}-folder`}>
						{zh ? localizeUiText(language, "上传文件夹") : "Upload folder"}
					</FieldLabel>
					<Input
						id={`${id}-folder`}
						ref={folderPicker}
						type="file"
						multiple
						{...{ webkitdirectory: "" }}
						disabled={!allowed || upload.isPending || unresolved || checking}
						onChange={(event) => {
							setFiles(Array.from(event.target.files ?? []));
							setFolderMode(true);
							if (picker.current) picker.current.value = "";
							upload.reset();
						}}
					/>
				</>
			)}
			{files.length > 0 && (
				<p>
					{zh
						? localizeUiText(language, {
								parts: ["已选择 ", " 个文件"],
								values: [files.length],
							})
						: `${files.length} files selected`}
				</p>
			)}
			<Button
				type="button"
				disabled={
					!allowed ||
					!files.length ||
					upload.isPending ||
					unresolved ||
					checking
				}
				onClick={() => {
					if (
						active.current ||
						!allowed ||
						!files.length ||
						unresolved ||
						checking
					)
						return;
					active.current = new AbortController();
					onWorkingChange(true);
					upload.mutate();
				}}
			>
				{upload.isPending
					? zh
						? localizeUiText(language, "正在上传…")
						: "Uploading…"
					: zh
						? localizeUiText(language, "上传")
						: "Upload"}
			</Button>
			{upload.isPending && (
				<Button
					type="button"
					variant="outline"
					onClick={() => active.current?.abort()}
				>
					{zh ? localizeUiText(language, "取消上传") : "Cancel upload"}
				</Button>
			)}
			{upload.error && (
				<Alert>
					<AlertDescription>{upload.error.message}</AlertDescription>
				</Alert>
			)}
			{unresolved && !upload.isPending && (
				<Alert>
					<AlertDescription>
						{zh
							? localizeUiText(
									language,
									"之前的上传结果尚未确认，请先刷新并检查文档。",
								)
							: "A previous upload is unconfirmed. Refresh and inspect the documents first."}
					</AlertDescription>
				</Alert>
			)}
			{unresolved && (
				<Button
					type="button"
					variant="outline"
					disabled={checking || upload.isPending}
					onClick={() => void checkPending(false)}
				>
					{zh
						? localizeUiText(language, "刷新文档并检查上传结果")
						: "Refresh documents and check upload result"}
				</Button>
			)}
			{unresolved && storedPending?.startsWith("server:") && (
				<Button
					type="button"
					variant="outline"
					disabled={!allowed || checking || upload.isPending}
					onClick={() => void checkPending(true)}
				>
					{zh
						? localizeUiText(language, "停止此请求并重新选择")
						: "Stop this request and select again"}
				</Button>
			)}
			{checkError && (
				<Alert>
					<AlertDescription>{checkError}</AlertDescription>
				</Alert>
			)}
			{refreshNeeded && !unresolved && (
				<Button
					type="button"
					variant="outline"
					disabled={checking || upload.isPending}
					onClick={async () => {
						if (checking || active.current) return;
						setChecking(true);
						onWorkingChange(true);
						try {
							await onUploaded();
							setRefreshNeeded(false);
							setCheckError(null);
						} catch {
							setCheckError(
								zh
									? localizeUiText(language, "文件已上传，文档列表仍无法刷新。")
									: "File uploaded. Documents still could not be refreshed.",
							);
						} finally {
							setChecking(false);
							onWorkingChange(false);
						}
					}}
				>
					{zh
						? localizeUiText(language, "重试刷新文档列表")
						: "Retry document refresh"}
				</Button>
			)}
		</Field>
	);
}
