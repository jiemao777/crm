"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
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
import {
	SpreadsheetCell,
	SpreadsheetRow,
	SpreadsheetRowHeader,
	SpreadsheetTable,
} from "@crm/ui/components/spreadsheet-table";
import {
	TableBody,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import { keyedOccurrences } from "@/lib/keyed-occurrences";
import {
	confirmOrderDocumentStructureSave,
	exportOrderDocumentStructureRecovery,
	type orderDocumentStructureDraft,
	orderDocumentStructureOperation,
	persistOrderDocumentStructureDraft,
	prepareOrderDocumentStructureSave,
	restartOrderDocumentStructureDraft,
	restoreOrderDocumentStructure,
} from "@/lib/order-document-structure-draft";
import { orderDocumentGridResult } from "./order-document-grid-preview";

async function body(response: Response) {
	const value: unknown = await response.json();
	if (!response.ok)
		throw new Error(
			z.object({ message: z.string() }).safeParse(value).data?.message ??
				"结构操作失败 / Structure operation failed",
		);
	return value;
}

const previewResult = orderDocumentGridResult.extend({
	removedBindings: z.array(
		z.object({ operation: z.number(), address: z.string(), field: z.string() }),
	),
});

function columnLabel(position: number) {
	let label = "";
	while (position > 0) {
		position--;
		label = String.fromCharCode(65 + (position % 26)) + label;
		position = Math.floor(position / 26);
	}
	return label;
}

export function OrderDocumentTemplateStructureEditor({
	userId,
	template,
	onClose,
	onSaved,
}: {
	userId: string;
	template: { id: string; name: string; version: number };
	onClose: () => void;
	onSaved: () => void;
}) {
	const zh = useLanguage().language === "zh";
	const id = useId();
	const lock = useRef(false);
	const [recovery] = useState(() => {
		if (typeof window === "undefined")
			return {
				draft: {
					expectedVersion: template.version,
					name: template.name,
					operations: [],
				},
				pending: null,
				stale: false,
				error: "",
			};
		try {
			return {
				...restoreOrderDocumentStructure(sessionStorage, userId, template),
				error: "",
			};
		} catch {
			return {
				draft: {
					expectedVersion: template.version,
					name: template.name,
					operations: [],
				},
				pending: null,
				stale: false,
				error: "草稿无法恢复，请保留当前页面并检查存储 / Cannot restore draft",
			};
		}
	});
	const [draft, setDraft] = useState<
		z.infer<typeof orderDocumentStructureDraft>
	>(recovery.draft);
	const [pending, setPending] = useState(recovery.pending);
	const [error, setError] = useState(recovery.error);
	const [sheet, setSheet] = useState(recovery.draft.operations[0]?.sheet ?? "");
	const [axis, setAxis] = useState<"ROW" | "COLUMN">("ROW");
	const [action, setAction] = useState<"INSERT" | "DELETE">("INSERT");
	const [position, setPosition] = useState("1");
	const [count, setCount] = useState("1");
	const [confirmed, setConfirmed] = useState(false);
	const [rowStart, setRowStart] = useState(1);
	const [columnStart, setColumnStart] = useState(1);
	const stale = draft.expectedVersion !== template.version;
	const [restartConfirmed, setRestartConfirmed] = useState(false);
	const query = useQuery({
		queryKey: [
			"orderTemplateStructure",
			userId,
			template.id,
			draft.expectedVersion,
			draft.operations,
			sheet,
			rowStart,
			columnStart,
		],
		enabled: !recovery.error,
		refetchInterval: 15000,
		retry: false,
		staleTime: 0,
		queryFn: async ({ signal }) => {
			const prefix = `/api/order-document-templates/${encodeURIComponent(template.id)}/versions/${draft.expectedVersion}`;
			const grid = { ...(sheet ? { sheet } : {}), rowStart, columnStart };
			const response = await fetch(
				`${prefix}/${draft.operations.length ? "structure-preview" : "grid"}`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					signal,
					body: JSON.stringify(
						draft.operations.length
							? { operations: draft.operations, grid }
							: grid,
					),
				},
			);
			const value = await body(response);
			return draft.operations.length
				? previewResult.parse(value)
				: { ...orderDocumentGridResult.parse(value), removedBindings: [] };
		},
	});
	const data = query.isError ? undefined : query.data;
	const save = useMutation({
		mutationFn: async () => {
			const input = prepareOrderDocumentStructureSave(
				sessionStorage,
				userId,
				template.id,
				{
					...draft,
					requestId: crypto.randomUUID(),
					confirmRemovedBindings: confirmed,
				},
			);
			setPending(input);
			const receipt = await body(
				await fetch(
					`/api/order-document-templates/${encodeURIComponent(template.id)}/edit-structure`,
					{
						method: "POST",
						credentials: "include",
						headers: { "content-type": "application/json" },
						body: JSON.stringify(input),
					},
				),
			);
			confirmOrderDocumentStructureSave(
				sessionStorage,
				userId,
				template.id,
				receipt,
			);
		},
		onSuccess: onSaved,
		onError: (cause) => setError(cause.message),
		onSettled: () => {
			lock.current = false;
		},
	});
	const editingLocked =
		save.isPending ||
		query.isFetching ||
		!!pending ||
		!!recovery.error ||
		stale;
	const disabled = editingLocked || !data;
	const update = (
		operations: z.infer<typeof orderDocumentStructureOperation>[],
	) => {
		try {
			const next = persistOrderDocumentStructureDraft(
				sessionStorage,
				userId,
				template.id,
				{ ...draft, operations },
			);
			setDraft(next);
			setConfirmed(false);
			setError("");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "草稿保存失败");
		}
	};
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !save.isPending) onClose();
			}}
		>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>
						{zh ? "编辑行列结构" : "Edit rows and columns"}
					</DialogTitle>
					<DialogDescription>
						{zh
							? "操作按列表顺序执行，位置均为当步行列编号。预览不会保存，保存会创建新版本。"
							: "Operations use current row and column positions in sequence. Preview first, then save a new version."}
					</DialogDescription>
				</DialogHeader>
				{error || query.error ? (
					<Alert variant="destructive">
						<AlertDescription>{error || query.error?.message}</AlertDescription>
					</Alert>
				) : null}
				{recovery.error ? (
					<Button
						variant="outline"
						onClick={() => {
							try {
								const content = exportOrderDocumentStructureRecovery(
									sessionStorage,
									userId,
									template.id,
								);
								const url = URL.createObjectURL(
									new Blob([content], { type: "application/json" }),
								);
								const link = document.createElement("a");
								link.href = url;
								link.download = `order-template-recovery-${encodeURIComponent(template.id)}.json`;
								link.click();
								setTimeout(() => URL.revokeObjectURL(url), 1000);
							} catch {
								setError(
									zh
										? "无法读取恢复记录，请检查浏览器存储权限。"
										: "Cannot read recovery records. Check browser storage access.",
								);
							}
						}}
					>
						{zh ? "下载恢复记录" : "Download recovery records"}
					</Button>
				) : null}
				{stale ? (
					<Alert>
						<AlertDescription>
							{zh
								? "模板版本已变化。保留原草稿；未确认的保存可用原请求重试。"
								: "The template version changed. The original draft is retained; an uncertain save can be retried."}
						</AlertDescription>
					</Alert>
				) : null}
				{stale && !pending && !recovery.error ? (
					<Field>
						<Checkbox
							id={`${id}-restart`}
							checked={restartConfirmed}
							disabled={save.isPending}
							onCheckedChange={(value) => setRestartConfirmed(value === true)}
						/>
						<FieldLabel htmlFor={`${id}-restart`}>
							{zh
								? "丢弃过期操作列表，按当前版本重新编辑"
								: "Discard outdated operations and restart from the current version"}
						</FieldLabel>
						<Button
							variant="outline"
							disabled={save.isPending || !restartConfirmed}
							onClick={() => {
								try {
									const next = restartOrderDocumentStructureDraft(
										sessionStorage,
										userId,
										template,
									);
									setDraft(next);
									setSheet("");
									setRowStart(1);
									setColumnStart(1);
									setConfirmed(false);
									setRestartConfirmed(false);
									setError("");
								} catch (cause) {
									setError(
										cause instanceof Error ? cause.message : "无法重新编辑",
									);
								}
							}}
						>
							{zh ? "按当前版本重新开始" : "Restart from current version"}
						</Button>
					</Field>
				) : null}
				{pending ? (
					<Alert>
						<AlertDescription>
							{zh
								? "上次保存结果未确认，重试会使用相同请求。"
								: "Previous save is unconfirmed. Retry uses the same request."}
						</AlertDescription>
					</Alert>
				) : null}
				<Field>
					<FieldLabel htmlFor={`${id}-sheet`}>
						{zh ? "工作表" : "Sheet"}
					</FieldLabel>
					<Select
						value={sheet || data?.sheet || ""}
						disabled={save.isPending || !!pending}
						onValueChange={(value) => {
							setSheet(value);
							setRowStart(1);
							setColumnStart(1);
						}}
					>
						<SelectTrigger id={`${id}-sheet`}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{data?.sheets.map((name) => (
								<SelectItem key={name} value={name}>
									{name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
				<Field>
					<FieldLabel>{zh ? "操作" : "Operation"}</FieldLabel>
					<Select
						value={`${axis}:${action}`}
						disabled={disabled}
						onValueChange={(value) => {
							const parsed = z
								.enum([
									"ROW:INSERT",
									"ROW:DELETE",
									"COLUMN:INSERT",
									"COLUMN:DELETE",
								])
								.parse(value);
							setAxis(parsed.startsWith("ROW") ? "ROW" : "COLUMN");
							setAction(parsed.endsWith("INSERT") ? "INSERT" : "DELETE");
						}}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="ROW:INSERT">
								{zh ? "插入行" : "Insert rows"}
							</SelectItem>
							<SelectItem value="ROW:DELETE">
								{zh ? "删除行" : "Delete rows"}
							</SelectItem>
							<SelectItem value="COLUMN:INSERT">
								{zh ? "插入列" : "Insert columns"}
							</SelectItem>
							<SelectItem value="COLUMN:DELETE">
								{zh ? "删除列" : "Delete columns"}
							</SelectItem>
						</SelectContent>
					</Select>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${id}-position`}>
						{zh
							? "起始编号（插入到此位置之前）"
							: "Starting index (insert before)"}
					</FieldLabel>
					<Input
						id={`${id}-position`}
						type="number"
						min={1}
						value={position}
						disabled={disabled}
						onChange={(event) => setPosition(event.target.value)}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${id}-count`}>
						{zh ? "数量" : "Count"}
					</FieldLabel>
					<Input
						id={`${id}-count`}
						type="number"
						min={1}
						max={1000}
						value={count}
						disabled={disabled}
						onChange={(event) => setCount(event.target.value)}
					/>
				</Field>
				<Button
					variant="outline"
					disabled={disabled || draft.operations.length >= 100}
					onClick={() => {
						const parsed = orderDocumentStructureOperation.safeParse({
							sheet: sheet || data?.sheet,
							axis,
							action,
							position: Number(position),
							count: Number(count),
						});
						if (!parsed.success)
							setError(zh ? "行列位置或数量无效" : "Invalid position or count");
						else update([...draft.operations, parsed.data]);
					}}
				>
					{zh ? "加入操作并预览" : "Add operation and preview"}
				</Button>
				<ol>
					{keyedOccurrences(draft.operations, (operation) =>
						JSON.stringify(operation),
					).map(({ key, value: operation }, index) => (
						<li
							key={key}
						>{`${index + 1}. ${operation.sheet} · ${operation.axis === "ROW" ? (zh ? "行" : "Row") : zh ? "列" : "Column"} · ${operation.action === "INSERT" ? (zh ? "插入" : "Insert") : zh ? "删除" : "Delete"} ${operation.position} × ${operation.count}`}</li>
					))}
				</ol>
				<Button
					variant="outline"
					disabled={editingLocked || !draft.operations.length}
					onClick={() => update(draft.operations.slice(0, -1))}
				>
					{zh ? "撤销最后操作" : "Undo last operation"}
				</Button>
				{query.isFetching ? (
					<p role="status">{zh ? "正在预览…" : "Loading preview…"}</p>
				) : null}
				{data ? (
					<>
						<SpreadsheetTable
							columns={data.columns.filter((column) => !column.hidden)}
							freeze={data.freeze}
						>
							<TableHeader>
								<TableRow>
									<TableHead>{zh ? "行" : "Row"}</TableHead>
									{data.columns
										.filter((column) => !column.hidden)
										.map((column) => (
											<TableHead key={column.column}>
												{columnLabel(column.column)}
											</TableHead>
										))}
								</TableRow>
							</TableHeader>
							<TableBody>
								{data.rows
									.filter((row) => !row.hidden)
									.map((row) => (
										<SpreadsheetRow key={row.row} height={row.height}>
											<SpreadsheetRowHeader>{row.row}</SpreadsheetRowHeader>
											{row.cells
												.filter(
													(cell, index) =>
														!cell.isCovered && !data.columns[index]?.hidden,
												)
												.map((cell) => (
													<SpreadsheetCell
														key={cell.address}
														appearance={cell.appearance}
														rowSpan={cell.rowSpan}
														colSpan={cell.columnSpan}
													>
														{cell.formattedText ?? cell.text}
													</SpreadsheetCell>
												))}
										</SpreadsheetRow>
									))}
							</TableBody>
						</SpreadsheetTable>
						<Button
							variant="outline"
							disabled={save.isPending || rowStart === 1}
							onClick={() => setRowStart(Math.max(1, rowStart - 50))}
						>
							{zh ? "上一组行" : "Previous rows"}
						</Button>
						<Button
							variant="outline"
							disabled={save.isPending || rowStart + 50 > data.totalRows}
							onClick={() => setRowStart(rowStart + 50)}
						>
							{zh ? "下一组行" : "Next rows"}
						</Button>
						<Button
							variant="outline"
							disabled={save.isPending || columnStart === 1}
							onClick={() => setColumnStart(Math.max(1, columnStart - 20))}
						>
							{zh ? "上一组列" : "Previous columns"}
						</Button>
						<Button
							variant="outline"
							disabled={save.isPending || columnStart + 20 > data.totalColumns}
							onClick={() => setColumnStart(columnStart + 20)}
						>
							{zh ? "下一组列" : "Next columns"}
						</Button>
						{data.removedBindings.length ? (
							<Alert>
								<AlertDescription>
									<ul>
										{keyedOccurrences(data.removedBindings, (binding) =>
											JSON.stringify(binding),
										).map(({ key, value: binding }) => (
											<li
												key={key}
											>{`${binding.address} · ${binding.field}`}</li>
										))}
									</ul>
									<Field>
										<Checkbox
											id={`${id}-confirm`}
											checked={confirmed}
											disabled={disabled}
											onCheckedChange={(value) => setConfirmed(value === true)}
										/>
										<FieldLabel htmlFor={`${id}-confirm`}>
											{zh
												? "确认删除以上字段映射"
												: "Confirm removal of these field bindings"}
										</FieldLabel>
									</Field>
								</AlertDescription>
							</Alert>
						) : null}
					</>
				) : null}
				<DialogFooter>
					<Button variant="outline" disabled={save.isPending} onClick={onClose}>
						{zh ? "关闭并保留草稿" : "Close and retain draft"}
					</Button>
					<Button
						disabled={
							save.isPending ||
							query.isFetching ||
							!data ||
							!!recovery.error ||
							(!pending &&
								(stale ||
									!draft.operations.length ||
									(!!data.removedBindings.length && !confirmed)))
						}
						onClick={() => {
							if (lock.current) return;
							lock.current = true;
							save.mutate();
						}}
					>
						{save.isPending
							? zh
								? "正在保存"
								: "Saving"
							: pending
								? zh
									? "重试原保存请求"
									: "Retry original save"
								: zh
									? "保存新版本"
									: "Save new version"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
