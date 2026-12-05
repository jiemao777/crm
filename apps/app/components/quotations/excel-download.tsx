"use client";
import { Button } from "@crm/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import { downloadQuotationFile } from "./download-quotation-file";
import { QuotationTemplates } from "./quotation-templates";

export function ExcelDownload({
	id,
	number,
	name,
	hasEdits = false,
	stale = false,
}: {
	id: string;
	number: string;
	name?: string;
	hasEdits?: boolean;
	stale?: boolean;
}) {
	const trpc = useTRPC();
	const storage = useQuery(
		trpc.quotations.fileAvailability.queryOptions(undefined, {
			enabled: Boolean(name),
		}),
	);
	const [error, setError] = useState(""),
		[busy, setBusy] = useState(false);
	const extension = name?.match(/\.([^.]+)$/)?.[1]?.toLowerCase();
	const template = extension === "xlsx" || extension === "docx";
	const legacy = extension === "xls" || extension === "doc";
	async function download(
		kind: "source" | "template" | "pdf",
		filename: string,
	) {
		setBusy(true);
		setError("");
		try {
			await downloadQuotationFile(id, kind, filename);
		} catch (e) {
			setError(e instanceof Error ? e.message : "下载失败");
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className="grid gap-2">
			{name && <p>原文件 · {name}</p>}
			<div className="flex flex-wrap gap-2">
				<QuotationTemplates
					quote={{ id, number }}
					hasEdits={hasEdits}
					stale={stale}
				/>
				{name && (
					<Button
						variant="outline"
						disabled={busy || !storage.data?.configured}
						onClick={() => download("source", name)}
					>
						下载原文件
					</Button>
				)}
				{(template || legacy) && (
					<Button
						variant="outline"
						disabled={busy || legacy || !storage.data?.configured}
						onClick={() => download("template", `${number}.${extension}`)}
					>
						按已保存版本回填 {extension?.startsWith("doc") ? "Word" : "Excel"}
					</Button>
				)}
				<Button
					variant="outline"
					disabled={busy}
					onClick={() => download("pdf", `${number}.pdf`)}
				>
					导出 PDF
				</Button>
			</div>
			{legacy && <p>旧版 .{extension} 不支持原样回填，可导出 PDF。</p>}
			{name && storage.data?.configured === false && (
				<p>客户文档存储尚未配置，原文件和模板下载暂不可用。</p>
			)}
			{error && <p role="alert">{error}</p>}
		</div>
	);
}
