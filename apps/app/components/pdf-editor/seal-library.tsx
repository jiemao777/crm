import {
	PDF_TOOL_MAX_SEALS,
	PDF_TOOL_MAX_SEAL_BYTES,
	PDF_TOOL_MAX_SEAL_DIMENSION,
} from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import { Label } from "@crm/ui/components/label";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import type { SealAsset } from "./editor-state";
import { failureMessage } from "./pdf-tool-client";

export function sealUrl(id: string) {
	return "/api/pdf-tools/seals/" + encodeURIComponent(id);
}

function SealList({
	onPick,
	onRename,
	onDelete,
	busy,
}: {
	onPick?: (seal: SealAsset) => void;
	onRename?: (seal: SealAsset) => void;
	onDelete?: (seal: SealAsset) => void;
	busy?: boolean;
}) {
	const trpc = useTRPC();
	const list = useQuery(
		trpc.pdfTools.seals.list.queryOptions(undefined, { retry: false }),
	);
	if (list.isPending) return <p role="status">正在读取印章…</p>;
	if (list.isError)
		return <p role="alert">{failureMessage(list.error, "zh")}</p>;
	if (!list.data.length) return <p>印章库为空。</p>;
	return (
		<ul>
			{list.data.map((seal) => (
				<li key={seal.id}>
					<img
						src={sealUrl(seal.id)}
						alt=""
						width={(64 * seal.width) / Math.max(seal.width, seal.height)}
						height={(64 * seal.height) / Math.max(seal.width, seal.height)}
					/>
					{onPick ? (
						<Button variant="outline" onClick={() => onPick(seal)}>
							使用「{seal.name}」
						</Button>
					) : (
						<>
							{seal.name}{" "}
							<Button
								variant="ghost"
								disabled={busy}
								onClick={() => onRename?.(seal)}
							>
								重命名
							</Button>
							<Button
								variant="ghost"
								disabled={busy}
								onClick={() => onDelete?.(seal)}
							>
								删除
							</Button>
						</>
					)}
				</li>
			))}
		</ul>
	);
}

export function SealPicker({
	onClose,
	onPick,
}: {
	onClose: () => void;
	onPick: (seal: SealAsset) => void;
}) {
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DialogContent scrollable>
				<DialogTitle>选择公司印章</DialogTitle>
				<DialogDescription>
					选择印章后，点击页面放置。拖动边角可调整大小。
				</DialogDescription>
				<SealList onPick={onPick} />
			</DialogContent>
		</Dialog>
	);
}

function SealLog() {
	const trpc = useTRPC();
	const logs = useInfiniteQuery(
		trpc.pdfTools.seals.logs.infiniteQueryOptions(
			{ limit: 20 },
			{
				getNextPageParam: (page) => page.nextCursor ?? undefined,
				retry: false,
			},
		),
	);
	if (logs.isError)
		return <p role="alert">{failureMessage(logs.error, "zh")}</p>;
	if (logs.isPending) return <p role="status">正在读取盖章记录…</p>;
	const rows = logs.data.pages.flatMap((page) => page.items);
	return (
		<>
			<h3>盖章记录</h3>
			{rows.length ? (
				<ol>
					{rows.map((row) => (
						<li key={row.id}>
							{new Date(row.createdAt).toLocaleString("zh-CN")} ·{" "}
							{row.actorName}（{row.actorId}）使用「{row.sealName}」 将《
							{row.sourceFileName}》保存为《{row.outputFileName}》，第{" "}
							{row.pageNumber} 页。
							<details>
								<summary>查看标识</summary>印章 {row.sealId} · 原文件{" "}
								{row.sourceFileId} · 输出文件 {row.outputFileId}
							</details>
						</li>
					))}
				</ol>
			) : (
				<p>暂无盖章记录。</p>
			)}
			{logs.hasNextPage && (
				<Button
					variant="outline"
					disabled={logs.isFetchingNextPage}
					onClick={() => void logs.fetchNextPage()}
				>
					加载更多记录
				</Button>
			)}
		</>
	);
}

function readPng(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(new Error("IMAGE_INVALID"));
		reader.readAsDataURL(file);
	});
}

export function SealLibraryManager() {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button variant="outline" onClick={() => setOpen(true)}>
				管理公司印章库
			</Button>
			{open && (
				<Dialog open onOpenChange={setOpen}>
					<DialogContent scrollable>
						<DialogTitle>公司印章库</DialogTitle>
						<DialogDescription>
							已授权的成员可以在 PDF 中使用这些印章。
						</DialogDescription>
						<SealManagement />
					</DialogContent>
				</Dialog>
			)}
		</>
	);
}

function SealManagement() {
	const client = useTRPCClient().pdfTools.seals;
	const { pdfSeals } = useCrmCache();
	const [name, setName] = useState("");
	const fileRef = useRef<HTMLInputElement>(null);
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const [message, setMessage] = useState("");
	async function run(operation: () => Promise<unknown>) {
		if (lock.current) return;
		lock.current = true;
		setBusy(true);
		setMessage("");
		try {
			await operation();
			await pdfSeals();
		} catch (error) {
			setMessage(failureMessage(error, "zh"));
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}
	return (
		<>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					const file = fileRef.current?.files?.[0];
					if (!file || !name.trim()) return;
					if (
						file.size > PDF_TOOL_MAX_SEAL_BYTES ||
						file.type !== "image/png"
					) {
						setMessage("请选择符合大小限制的 PNG 图片。");
						return;
					}
					void run(async () => {
						await client.create.mutate({
							name: name.trim(),
							dataUrl: await readPng(file),
						});
						setName("");
						if (fileRef.current) fileRef.current.value = "";
					});
				}}
			>
				<Label htmlFor="pdf-seal-name">印章名称</Label>
				<Input
					id="pdf-seal-name"
					required
					maxLength={50}
					value={name}
					disabled={busy}
					onChange={(event) => setName(event.target.value)}
				/>
				<Label htmlFor="pdf-seal-file">印章图片</Label>
				<Input
					id="pdf-seal-file"
					ref={fileRef}
					required
					type="file"
					accept="image/png"
					disabled={busy}
				/>
				<p>
					建议使用透明背景 PNG，每张最多 {PDF_TOOL_MAX_SEAL_BYTES / 1024}{" "}
					KB，长边不超过 {PDF_TOOL_MAX_SEAL_DIMENSION} 像素，工作区最多保存{" "}
					{PDF_TOOL_MAX_SEALS} 枚。
				</p>
				<Button type="submit" disabled={busy}>
					上传印章
				</Button>
			</form>
			{message && <p role="alert">{message}</p>}
			<SealList
				busy={busy}
				onRename={(seal) => {
					const value = window.prompt("新的印章名称", seal.name)?.trim();
					if (!value || value === seal.name) return;
					if (value.length > 50) {
						setMessage("印章名称最多 50 个字。");
						return;
					}
					void run(() =>
						client.rename.mutate({ sealId: seal.id, name: value }),
					);
				}}
				onDelete={(seal) => {
					if (
						window.confirm(
							"确定删除「" + seal.name + "」？已保存的盖章记录将保留。",
						)
					)
						void run(() => client.delete.mutate({ sealId: seal.id }));
				}}
			/>
			<SealLog />
		</>
	);
}
