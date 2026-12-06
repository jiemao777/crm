"use client";

import { useRef, useState } from "react";
import "./sales-guide-import.css";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";

type Upload = { filename: string; contentBase64: string; requestId: string };
function resultRows(
	value: unknown,
): { row: number; title: string; error: string | null; warnings: string[] }[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(item) =>
			item &&
			typeof item.row === "number" &&
			typeof item.title === "string" &&
			Array.isArray(item.warnings),
	);
}

export default function GuideImportPage() {
	const { slug } = useParams<{ slug: string }>();
	const fileInput = useRef<HTMLInputElement>(null);
	const trpc = useTRPC();
	const history = useQuery(trpc.mailLibrary.guideImports.queryOptions());
	const inspect = useMutation(
		trpc.mailLibrary.inspectGuideImport.mutationOptions(),
	);
	const start = useMutation(
		trpc.mailLibrary.startGuideImport.mutationOptions(),
	);
	const [upload, setUpload] = useState<Upload | null>(null);
	const [reading, setReading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [details, setDetails] = useState<unknown>(null);
	const busy = reading || inspect.isPending || start.isPending;
	return (
		<main className="guide-import-page min-w-0 min-h-0 flex-1 overflow-y-auto p-5">
			<div className="mx-auto min-h-full max-w-[1000px] rounded-lg bg-card p-4">
				<header className="guide-import-header flex flex-wrap items-center justify-between gap-3 border-b pb-4 mb-5">
					<div className="flex flex-wrap items-center gap-2">
						<h1 className="text-lg font-semibold">批量导入话术</h1>
						<p className="text-xs text-muted-foreground">
							将本地已有话术批量导入到系统里进行管理
						</p>
					</div>
					<Button variant="outline" asChild>
						<a href={`/${slug}/mail/sales-guide`}>返回话术列表</a>
					</Button>
				</header>
				<ol className="guide-import-steps grid gap-5">
					<li className="flex gap-4">
						<span className="flex size-6 shrink-0 items-center justify-center rounded-full border text-muted-foreground">
							1
						</span>
						<div className="guide-import-template">
							<p>使用话术导入模板（Excel），批量录入本地话术</p>
							<Button variant="outline" asChild>
								<a
									href="/api/mail/library/assets/guide-import-template"
									download
								>
									下载标准模版
								</a>
							</Button>
							<p className="text-xs text-muted-foreground">
								为保证导入成功率，请务必使用标准模版进行导入，并删除示例行。
							</p>
						</div>
					</li>
					<li className="flex gap-4">
						<span className="flex size-6 shrink-0 items-center justify-center rounded-full border text-muted-foreground">
							2
						</span>
						<div className="min-w-0 flex-1 space-y-1">
							<Button
								type="button"
								variant="outline"
								className="guide-upload-button"
								disabled={busy}
								onClick={() => fileInput.current?.click()}
							>
								上传表格
							</Button>
							{upload ? (
								<span className="ml-3 text-xs">{upload.filename}</span>
							) : null}
							<input
								ref={fileInput}
								id="guide-import-file"
								className="hidden"
								aria-label="上传话术表格"
								type="file"
								accept=".xls,.xlsx,.csv"
								disabled={busy}
								onChange={async (event) => {
									const file = event.target.files?.[0];
									setUpload(null);
									setError(null);
									inspect.reset();
									start.reset();
									if (!file) return;
									if (file.size > 5 * 1024 * 1024) {
										setError("表格大小不大于 5 MB。");
										return;
									}
									setReading(true);
									try {
										const contentBase64 = await new Promise<string>(
											(resolve, reject) => {
												const reader = new FileReader();
												reader.onload = () => {
													const encoded = String(reader.result).split(",")[1];
													if (encoded === undefined) {
														reject(new Error("读取文件失败"));
														return;
													}
													resolve(encoded);
												};
												reader.onerror = () =>
													reject(new Error("读取文件失败"));
												reader.readAsDataURL(file);
											},
										);
										const next = {
											filename: file.name,
											contentBase64,
											requestId: crypto.randomUUID(),
										};
										await inspect.mutateAsync(next);
										setUpload(next);
									} catch (cause) {
										setError(
											cause instanceof Error ? cause.message : "校验失败",
										);
									} finally {
										setReading(false);
									}
								}}
							/>
							<p className="text-xs text-muted-foreground">
								表格大小不大于 5M。支持 XLSX、XLS、UTF-8 CSV，单次最多 1000
								条。多个销售环节用英文逗号分隔。
							</p>
							{busy && !start.isPending ? (
								<p role="status">正在读取和校验…</p>
							) : null}
							{inspect.data && upload ? (
								<div className="rounded-md border p-3 text-sm space-y-2">
									<p>
										共 {inspect.data.total} 行，可导入 {inspect.data.valid}{" "}
										行，失败 {inspect.data.invalid} 行。
									</p>
									<p className="text-xs text-muted-foreground">
										开始导入只保存通过校验的行；失败行可修正后单独重新上传。未填环节的话术保存在话术列表中。
									</p>
									<Button
										variant="link"
										onClick={() => setDetails(inspect.data.rows)}
									>
										查看校验明细
									</Button>
								</div>
							) : null}
						</div>
					</li>
					<li className="flex items-start gap-4">
						<span className="flex size-6 shrink-0 items-center justify-center rounded-full border text-muted-foreground">
							3
						</span>
						<div className="space-y-2">
							<Button
								disabled={!upload || busy || start.isSuccess}
								onClick={async () => {
									if (!upload) return;
									setError(null);
									try {
										const result = await start.mutateAsync(upload);
										await history.refetch();
										toast.success(
											`导入完成：成功 ${result.succeeded} 条，失败 ${result.failed} 条`,
										);
									} catch (cause) {
										setError(
											cause instanceof Error
												? cause.message
												: "导入失败，可重试",
										);
									}
								}}
							>
								{start.isPending
									? "正在导入…"
									: start.isSuccess
										? "导入完成"
										: "开始导入"}
							</Button>
							{start.data ? (
								<p role="status" className="text-sm">
									成功 {start.data.succeeded} 条，失败 {start.data.failed} 条
								</p>
							) : null}
						</div>
					</li>
				</ol>
				{error ? (
					<p role="alert" className="mt-4 text-sm text-destructive">
						{error}
					</p>
				) : null}
				<section className="mt-8 border-t pt-6">
					<div className="mb-4 flex items-center justify-between">
						<h2 className="font-medium">
							历史导入{" "}
							<span className="text-xs font-normal text-muted-foreground">
								共 {history.data?.length ?? 0} 条数据（最近 100 条）
							</span>
						</h2>
						<Button
							variant="ghost"
							disabled={history.isFetching}
							onClick={() => void history.refetch()}
						>
							刷新
						</Button>
					</div>
					{history.error ? (
						<p role="alert">{history.error.message}</p>
					) : history.isPending ? (
						<p role="status">正在加载…</p>
					) : (
						<div className="overflow-x-auto">
							<table className="w-full text-left text-sm">
								<thead className="bg-muted/50">
									<tr>
										{[
											"导入文档名称",
											"导入时间",
											"创建人",
											"状态",
											"结果",
											"操作",
										].map((name) => (
											<th
												key={name}
												className="p-3 font-normal text-muted-foreground"
											>
												{name}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{history.data?.map((row) => (
										<tr key={row.id} className="border-b">
											<td className="max-w-56 break-all p-3">{row.filename}</td>
											<td className="whitespace-nowrap p-3">
												{new Date(row.createdAt).toLocaleString("zh-CN")}
											</td>
											<td className="p-3">{row.user.name}</td>
											<td className="p-3">
												{row.failed
													? row.succeeded
														? "部分成功"
														: "导入失败"
													: "已完成"}
											</td>
											<td className="whitespace-nowrap p-3">
												成功 {row.succeeded} / 失败 {row.failed}
											</td>
											<td className="p-3">
												<Button
													variant="link"
													size="sm"
													onClick={() => setDetails(row.result)}
												>
													查看结果
												</Button>
											</td>
										</tr>
									))}
									{!history.data?.length ? (
										<tr>
											<td
												colSpan={6}
												className="py-20 text-center text-muted-foreground"
											>
												暂无数据
											</td>
										</tr>
									) : null}
								</tbody>
							</table>
						</div>
					)}
				</section>
			</div>
			<Dialog
				open={details !== null}
				onOpenChange={(open) => {
					if (!open) setDetails(null);
				}}
			>
				<DialogContent className="sm:max-w-2xl">
					<DialogHeader>
						<DialogTitle>导入明细</DialogTitle>
					</DialogHeader>
					<div className="max-h-[60vh] overflow-y-auto space-y-3">
						{resultRows(details).map((row) => (
							<div key={row.row} className="border-b pb-3 text-sm">
								<p>
									第 {row.row} 行 · {row.title || "无标题"}
								</p>
								<p
									className={
										row.error ? "text-destructive" : "text-muted-foreground"
									}
								>
									{row.error ?? "通过校验"}
								</p>
								{row.warnings.map((warning) => (
									<p key={warning} className="text-amber-700">
										{warning}
									</p>
								))}
							</div>
						))}
					</div>
				</DialogContent>
			</Dialog>
		</main>
	);
}
