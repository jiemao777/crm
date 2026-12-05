"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import type { SelectedCustomerDocument } from "./customer-document-move";

export function CustomerDocumentBundle({
	companyId,
	publicPool,
	selected,
	allowed,
	onWorkingChanged,
	onFailed,
}: {
	companyId: string;
	publicPool: boolean;
	selected: SelectedCustomerDocument[];
	allowed: boolean;
	onWorkingChanged: (working: boolean) => void;
	onFailed: () => void;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const lock = useRef(false);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState("");
	async function download() {
		if (!allowed || !selected.length || lock.current) return;
		lock.current = true;
		setWorking(true);
		onWorkingChanged(true);
		setError("");
		try {
			const response = await fetch(
				`/api/customer-documents/${publicPool ? "public" : "private"}/${encodeURIComponent(companyId)}/download-bundle`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						documents: selected.map(({ id, version }) => ({ id, version })),
					}),
				},
			);
			if (response.status === 204 && /IDM/i.test(response.statusText)) {
				setError(
					zh
						? localizeUiText(
								language,
								"下载已被浏览器下载管理器接管，请检查其下载任务。若未开始下载，请关闭本站的下载接管后重试。",
							)
						: "Your browser download manager intercepted this request. Check its downloads; if none started, turn off interception for this site and retry.",
				);
				return;
			}
			if (
				!response.ok ||
				!response.headers.get("content-type")?.includes("application/zip")
			) {
				const detail = await response
					.json()
					.then((body: unknown) =>
						body && typeof body === "object" && "message" in body
							? String((body as { message?: unknown }).message ?? "")
							: "",
					)
					.catch(() => "");
				throw new Error(
					detail ||
						(zh
							? localizeUiText(language, "批量下载失败，请刷新文档和权限后重试")
							: "Download failed; refresh documents and permissions, then retry"),
				);
			}
			const blob = await response.blob();
			const url = URL.createObjectURL(blob);
			try {
				const link = document.createElement("a");
				link.href = url;
				link.download = zh
					? localizeUiText(language, "客户文档.zip")
					: "customer-documents.zip";
				link.click();
			} finally {
				URL.revokeObjectURL(url);
			}
		} catch (reason) {
			setError(
				reason instanceof Error
					? reason.message
					: zh
						? localizeUiText(language, "批量下载失败")
						: "Download failed",
			);
			onFailed();
		} finally {
			lock.current = false;
			setWorking(false);
			onWorkingChanged(false);
		}
	}
	return (
		<>
			<Button
				variant="outline"
				disabled={!allowed || !selected.length || working}
				onClick={() => void download()}
			>
				{working
					? zh
						? localizeUiText(language, "正在打包下载…")
						: "Preparing download…"
					: zh
						? localizeUiText(language, "批量下载")
						: "Download selected"}
			</Button>
			{error ? (
				<Alert variant="destructive">
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			) : null}
		</>
	);
}
