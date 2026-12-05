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
	SpreadsheetRichText,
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
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { format } from "ssf";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import type { OrderDocumentExportStep } from "@/lib/order-document-export-steps";
import type { orderDocumentStructureOperation } from "@/lib/order-document-structure-draft";
import { orderDocumentGridResult } from "./order-document-grid-preview";
import { templateBorderEdits } from "./order-document-template-border-fields";
import { OrderDocumentTemplateStyleFields } from "./order-document-template-style-fields";

const cellStyle = z
	.object({
		bold: z.boolean().optional(),
		italic: z.boolean().optional(),
		underline: z.boolean().optional(),
		strike: z.boolean().optional(),
		fontSize: z.number().min(1).max(409).optional(),
		rowHeight: z.number().min(1).max(409.5).optional(),
		columnWidth: z.number().min(1).max(255).optional(),
		numberFormat: z.string().min(1).max(255).optional(),
		fontFamily: z.string().trim().min(1).max(100).optional(),
		textColor: z
			.string()
			.regex(/^#[0-9a-f]{6}$/i)
			.nullable()
			.optional(),
		fillColor: z
			.string()
			.regex(/^#[0-9a-f]{6}$/i)
			.nullable()
			.optional(),
		horizontal: z.enum(["left", "center", "right", "justify"]).optional(),
		vertical: z.enum(["top", "middle", "bottom"]).optional(),
		wrapText: z.boolean().optional(),
		borders: templateBorderEdits.optional(),
	})
	.strict()
	.refine((style) => Object.values(style).some((value) => value !== undefined));

const edit = z
	.object({
		sheet: z.string().min(1).max(31),
		address: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/),
		value: z
			.union([
				z.string().max(32767),
				z.number().min(-999999999999999).max(999999999999999),
				z.boolean(),
				z.null(),
				z
					.object({
						formula: z
							.string()
							.trim()
							.min(1)
							.max(8192)
							.refine((value) => !value.startsWith("=")),
					})
					.strict(),
			])
			.optional(),
		style: cellStyle.optional(),
		freeze: z.boolean().optional(),
		merge: z
			.object({
				endAddress: z.string().regex(/^[A-Z]{1,3}[1-9][0-9]{0,6}$/),
				discardOtherValues: z.boolean().default(false),
			})
			.strict()
			.nullable()
			.optional(),
	})
	.strict()
	.refine(
		(edit) =>
			edit.value !== undefined ||
			edit.style !== undefined ||
			edit.freeze !== undefined ||
			edit.merge !== undefined,
	);
const pendingInput = z
	.object({
		requestId: z.uuidv4(),
		expectedVersion: z.number().int().positive(),
		name: z.string().min(1).max(200),
		edits: z.array(edit).min(1).max(200),
	})
	.strict();
const draftInput = pendingInput.omit({ requestId: true }).extend({
	edits: z.array(edit).max(200),
});
type Edit = z.infer<typeof edit>;
export const orderDocumentCellEdit = edit;

function displayEditValue(value: Edit["value"]) {
	return value && typeof value === "object"
		? `=${value.formula}`
		: String(value ?? "");
}

async function responseBody(response: Response) {
	const body: unknown = await response.json();
	if (!response.ok)
		throw new Error(
			z.object({ message: z.string() }).safeParse(body).data?.message ??
				"模板操作失败 / Template operation failed",
		);
	return body;
}

export function OrderDocumentTemplateCellEditor({
	userId,
	template,
	onClose,
	onSaved,
	onRefresh,
	exportDraft,
}: {
	userId: string;
	template: { id: string; name: string; version: number };
	onClose: () => void;
	onSaved: () => void;
	onRefresh: () => void;
	exportDraft?: {
		companyId: string;
		orderId: string;
		expectedSnapshotSha256: string;
		edits: Edit[];
		exportSteps?: OrderDocumentExportStep[];
		structureOperations?: z.infer<typeof orderDocumentStructureOperation>[];
		onApply: (edits: Edit[]) => void;
	};
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const id = useId();
	const lock = useRef(false);
	const pendingKey = `crm:pending-order-template-cells:${userId}:${template.id}`;
	const draftKey = exportDraft
		? `crm:order-export-cell-draft:${JSON.stringify([userId, exportDraft.companyId, exportDraft.orderId, template.id, template.version, exportDraft.expectedSnapshotSha256, exportDraft.exportSteps ?? [], exportDraft.structureOperations ?? []])}`
		: `crm:order-template-cell-draft:${userId}:${template.id}`;
	const [recovery] = useState(() => {
		try {
			const raw =
				typeof window === "undefined" || exportDraft
					? null
					: sessionStorage.getItem(pendingKey);
			const draftRaw =
				typeof window === "undefined" ? null : sessionStorage.getItem(draftKey);
			return {
				pending: raw ? pendingInput.parse(JSON.parse(raw)) : null,
				draft: draftRaw ? draftInput.parse(JSON.parse(draftRaw)) : null,
				failed: false,
			};
		} catch {
			return { pending: null, draft: null, failed: true };
		}
	});
	const [pending, setPending] = useState(recovery.pending);
	const [edits, setEdits] = useState<Edit[]>(
		recovery.pending?.edits ??
			recovery.draft?.edits ??
			exportDraft?.edits ??
			[],
	);
	const [sheet, setSheet] = useState<string>();
	const [rowStart, setRowStart] = useState(1);
	const [columnStart, setColumnStart] = useState(1);
	const [address, setAddress] = useState("A1");
	const [mergeEnd, setMergeEnd] = useState("B1");
	const [discardMergeValues, setDiscardMergeValues] = useState(false);
	const [kind, setKind] = useState("text");
	const [value, setValue] = useState("");
	const [style, setStyle] = useState<z.infer<typeof cellStyle>>({});
	const [error, setError] = useState<string | null>(null);
	const version =
		pending?.expectedVersion ??
		recovery.draft?.expectedVersion ??
		template.version;
	const grid = useQuery({
		queryKey: [
			"orderTemplateGrid",
			exportDraft?.companyId,
			exportDraft?.orderId,
			exportDraft?.expectedSnapshotSha256,
			exportDraft?.exportSteps,
			exportDraft?.structureOperations,
			userId,
			template.id,
			version,
			sheet,
			rowStart,
			columnStart,
		],
		staleTime: 0,
		refetchInterval: 15000,
		retry: false,
		queryFn: async ({ signal }) =>
			orderDocumentGridResult.parse(
				await responseBody(
					await fetch(
						exportDraft
							? `/api/order-documents/${encodeURIComponent(exportDraft.companyId)}/preview-grid`
							: `/api/order-document-templates/${encodeURIComponent(template.id)}/versions/${version}/grid`,
						{
							method: "POST",
							credentials: "include",
							headers: { "content-type": "application/json" },
							signal,
							body: JSON.stringify({
								sheet,
								rowStart,
								columnStart,
								...(exportDraft
									? {
											orderId: exportDraft.orderId,
											templateId: template.id,
											templateVersion: version,
											expectedSnapshotSha256:
												exportDraft.expectedSnapshotSha256,
											exportSteps: exportDraft.exportSteps,
											structureOperations: exportDraft.structureOperations,
										}
									: {}),
							}),
						},
					),
				),
			),
	});
	const save = useMutation({
		mutationFn: async () => {
			if (exportDraft) {
				exportDraft.onApply(z.array(edit).max(200).parse(edits));
				sessionStorage.removeItem(draftKey);
				return;
			}
			const input =
				pending ??
				pendingInput.parse({
					requestId: crypto.randomUUID(),
					expectedVersion: version,
					name: template.name,
					edits,
				});
			sessionStorage.setItem(pendingKey, JSON.stringify(input));
			setPending(input);
			const receipt = z
				.object({
					id: z.string(),
					version: z.number().int(),
					revisionId: z.string(),
				})
				.parse(
					await responseBody(
						await fetch(
							`/api/order-document-templates/${encodeURIComponent(template.id)}/edit-cells`,
							{
								method: "POST",
								credentials: "include",
								headers: { "content-type": "application/json" },
								body: JSON.stringify(input),
							},
						),
					),
				);
			if (
				receipt.id !== template.id ||
				receipt.version !== input.expectedVersion + 1
			)
				throw new Error("模板保存结果无法确认 / Unconfirmed save result");
			sessionStorage.removeItem(pendingKey);
			sessionStorage.removeItem(draftKey);
		},
		onSuccess: onSaved,
		onError: (cause) => setError(cause.message),
		onSettled: () => {
			lock.current = false;
		},
	});
	const data = !grid.isError ? grid.data : undefined;
	const disabled =
		save.isPending || grid.isFetching || !!pending || recovery.failed || !data;
	const cellDraft = (cellAddress: string) =>
		edits.find(
			(item) => item.sheet === data?.sheet && item.address === cellAddress,
		);
	const draftDimension = (
		kind: "rowHeight" | "columnWidth",
		position: number,
	) => {
		const item = edits.find((item) => {
			if (item.sheet !== data?.sheet || item.style?.[kind] === undefined)
				return false;
			const actual =
				kind === "rowHeight"
					? Number(item.address.replace(/^[A-Z]+/, ""))
					: Array.from(item.address.replace(/[0-9]+$/, "")).reduce(
							(total, letter) => total * 26 + letter.charCodeAt(0) - 64,
							0,
						);
			return actual === position;
		});
		return item?.style?.[kind];
	};
	const draftAppearance = (
		cell: z.infer<
			typeof orderDocumentGridResult
		>["rows"][number]["cells"][number],
	) => {
		const style = cellDraft(cell.mergedInto ?? cell.address)?.style;
		const borders = { ...cell.appearance.borders };
		for (const side of ["top", "right", "bottom", "left"] as const) {
			const value = style?.borders?.[side];
			if (value === null) borders[side] = null;
			else if (value)
				borders[side] = {
					style:
						value.style === "double"
							? "double"
							: value.style.includes("Dot") ||
									value.style === "dotted" ||
									value.style === "hair"
								? "dotted"
								: value.style.includes("Dash") || value.style === "dashed"
									? "dashed"
									: "solid",
					width:
						value.style === "thick" || value.style === "double"
							? 3
							: value.style.startsWith("medium")
								? 2
								: 1,
					color: value.color,
				};
		}
		return {
			...cell.appearance,
			...Object.fromEntries(
				Object.entries(style ?? {}).filter(
					([key, value]) => key !== "borders" && value !== undefined,
				),
			),
			borders,
		};
	};
	const draftText = (
		cell: z.infer<
			typeof orderDocumentGridResult
		>["rows"][number]["cells"][number],
	) => {
		const draft = cellDraft(cell.mergedInto ?? cell.address);
		if (
			!draft ||
			(draft.value === undefined && draft.style?.numberFormat === undefined)
		)
			return null;
		if (draft.value !== undefined && typeof draft.value !== "number")
			return displayEditValue(draft.value);
		const numericValue =
			typeof draft.value === "number" ? draft.value : cell.formattingValue;
		if (numericValue === null)
			return cell.needsCalculation
				? zh
					? "待计算"
					: "Not calculated"
				: cell.text;
		try {
			return format(
				draft.style?.numberFormat ?? cell.numberFormat ?? "General",
				numericValue,
				{ date1904: data?.date1904 },
			);
		} catch {
			return `${zh ? "无法预览格式" : "Format preview unavailable"}: ${numericValue}`;
		}
	};
	const selectCell = (
		cell: z.infer<
			typeof orderDocumentGridResult
		>["rows"][number]["cells"][number],
	) => {
		if (disabled) return;
		const target = cell.mergedInto ?? cell.address;
		const draft = cellDraft(target);
		const selectedValue =
			draft?.value !== undefined
				? draft.value
				: cell.formula
					? { formula: cell.formula }
					: (cell.rawValue ?? cell.text);
		setAddress(target);
		setMergeEnd(draft?.merge?.endAddress ?? target);
		setDiscardMergeValues(draft?.merge?.discardOtherValues ?? false);
		setStyle(draft?.style ?? {});
		setKind(
			selectedValue === null
				? "clear"
				: typeof selectedValue === "object"
					? "formula"
					: typeof selectedValue === "number"
						? "number"
						: typeof selectedValue === "boolean"
							? "boolean"
							: "text",
		);
		setValue(displayEditValue(selectedValue));
	};
	const updateEdits = (changed: Edit[]) => {
		try {
			const dimensions = new Map<string, number>();
			for (const item of changed)
				for (const kind of ["rowHeight", "columnWidth"] as const) {
					const value = item.style?.[kind];
					if (value === undefined) continue;
					const position =
						kind === "rowHeight"
							? item.address.replace(/^[A-Z]+/, "")
							: item.address.replace(/[0-9]+$/, "");
					const key = JSON.stringify([item.sheet, kind, position]);
					if (dimensions.has(key) && dimensions.get(key) !== value)
						throw new Error(
							zh
								? "同一行或列的尺寸修改冲突，请先移除旧修改。"
								: "Conflicting dimensions for the same row or column. Remove the earlier edit first.",
						);
					dimensions.set(key, value);
				}
			sessionStorage.setItem(
				draftKey,
				JSON.stringify({
					expectedVersion: version,
					name: template.name,
					edits: changed,
				}),
			);
			setEdits(changed);
			setError(null);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: zh
						? "无法保存草稿，请检查浏览器存储后重试。"
						: "Cannot store the draft. Check browser storage and retry.",
			);
		}
	};
	const addEdit = () => {
		if (disabled) return;
		try {
			if (kind === "number" && !value.trim())
				throw new Error("请输入数字 / Enter a number");
			const next = edit.parse({
				freeze: cellDraft(address.trim().toUpperCase())?.freeze,
				merge: cellDraft(address.trim().toUpperCase())?.merge,
				style: cellDraft(address.trim().toUpperCase())?.style,
				sheet: data.sheet,
				address: address.trim().toUpperCase(),
				value:
					kind === "formula"
						? { formula: value.trim().replace(/^=/, "") }
						: kind === "clear"
							? null
							: kind === "number"
								? Number(value)
								: kind === "boolean"
									? value === "true"
									: value,
			});
			const changed = [
				...edits.filter(
					(item) => item.sheet !== next.sheet || item.address !== next.address,
				),
				next,
			];
			if (changed.length > 200)
				throw new Error("最多修改200个单元格 / Maximum 200 edited cells");
			updateEdits(changed);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "单元格修改无效 / Invalid edit",
			);
		}
	};
	const addStyle = () => {
		if (disabled) return;
		try {
			const target = address.trim().toUpperCase();
			const previous = cellDraft(target);
			const next = edit.parse({
				...previous,
				sheet: data.sheet,
				address: target,
				style: { ...previous?.style, ...cellStyle.parse(style) },
			});
			const changed = [
				...edits.filter(
					(item) => item.sheet !== next.sheet || item.address !== next.address,
				),
				next,
			];
			if (changed.length > 200)
				throw new Error("最多修改200个单元格 / Maximum 200 edited cells");
			updateEdits(changed);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "格式修改无效 / Invalid formatting edit",
			);
		}
	};
	const addMerge = (unmerge: boolean) => {
		if (disabled) return;
		try {
			const target = address.trim().toUpperCase();
			const next = edit.parse({
				...cellDraft(target),
				sheet: data.sheet,
				address: target,
				merge: unmerge
					? null
					: {
							endAddress: mergeEnd.trim().toUpperCase(),
							discardOtherValues: discardMergeValues,
						},
			});
			const changed = [
				...edits.filter(
					(item) => item.sheet !== next.sheet || item.address !== next.address,
				),
				next,
			];
			if (changed.length > 200)
				throw new Error("最多修改200个单元格 / Maximum 200 edited cells");
			updateEdits(changed);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "合并设置无效 / Invalid merge settings",
			);
		}
	};
	const addFreeze = (freeze: boolean) => {
		if (disabled) return;
		try {
			const target = address.trim().toUpperCase();
			const next = edit.parse({
				...cellDraft(target),
				sheet: data.sheet,
				address: target,
				freeze,
			});
			const changed = edits.flatMap((item) => {
				if (item.sheet !== data.sheet) return [item];
				if (item.address === target) return [];
				const { freeze: previousFreeze, ...remaining } = item;
				return previousFreeze === undefined ||
					remaining.value !== undefined ||
					remaining.style !== undefined ||
					remaining.merge !== undefined
					? [remaining]
					: [];
			});
			if (changed.length >= 200)
				throw new Error("最多修改200个单元格 / Maximum 200 edited cells");
			updateEdits([...changed, next]);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "冻结设置无效 / Invalid freeze settings",
			);
		}
	};
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !save.isPending) onClose();
			}}
		>
			<DialogContent size="wide" scrollable showCloseButton={!save.isPending}>
				<DialogHeader>
					<DialogTitle>
						{exportDraft
							? zh
								? "编辑导出副本"
								: "Edit export copy"
							: zh
								? "编辑模板单元格"
								: "Edit template cells"}
					</DialogTitle>
					<DialogDescription>
						{template.name} · v{version} —{" "}
						{exportDraft
							? zh
								? "修改本次订单导出内容，应用后可预览并归档；原模板保持不变。"
								: "Edit this order export, then preview and archive. The original template is preserved."
							: zh
								? "修改单元格值或公式，保存为新版本。字段映射仍会在生成单据时填充。公式由 Excel 打开后计算；文字类型的等号开头内容按原样保存。"
								: "Edit values or formulas and save a new version. Mapped fields are populated during generation. Excel calculates formulas on opening; text starting with = stays literal."}
					</DialogDescription>
				</DialogHeader>
				{recovery.failed || error || grid.isError ? (
					<Alert variant="destructive">
						<AlertDescription>
							{recovery.failed
								? zh
									? "无法恢复保存请求，请先关闭并检查浏览器存储。"
									: "Cannot recover the save request. Check browser storage before continuing."
								: (error ?? grid.error?.message)}
							<Button
								variant="outline"
								disabled={save.isPending}
								onClick={() => void grid.refetch()}
							>
								{zh ? "重新读取" : "Reload"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{pending ? (
					<Alert>
						<AlertDescription>
							{zh
								? "保存结果尚未确认。重试会使用原请求，不会新增重复版本。放弃草稿不会撤回服务器已保存的版本。"
								: "Save result is unconfirmed. Retry uses the original request. Discarding the draft does not undo a saved version."}
						</AlertDescription>
					</Alert>
				) : null}
				{edits.length ? (
					<p role="status">
						{zh
							? exportDraft
								? "表格已显示副本草稿；应用修改后可生成。"
								: "表格已显示草稿值；关闭后可恢复。保存新版本后才会生效。"
							: exportDraft
								? "The grid shows the export draft. Apply changes before generation."
								: "The grid shows draft values. Reopening restores the draft; changes take effect after saving a new version."}
					</p>
				) : null}
				{version !== template.version ? (
					<Alert>
						<AlertDescription>
							{zh
								? "草稿基于旧版本，请先确认保存结果或放弃草稿并刷新。"
								: "This draft uses an older version. Confirm the save result or discard the draft and refresh."}
						</AlertDescription>
					</Alert>
				) : null}
				{grid.isFetching ? (
					<p role="status">{zh ? "正在读取模板…" : "Loading template…"}</p>
				) : null}
				{data ? (
					<>
						<Select
							value={data.sheet}
							disabled={save.isPending}
							onValueChange={(next) => {
								setSheet(next);
								setRowStart(1);
								setColumnStart(1);
							}}
						>
							<SelectTrigger
								aria-label={zh ? "模板工作表" : "Template worksheet"}
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{data.sheets.map((name) => (
									<SelectItem key={name} value={name}>
										{name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<SpreadsheetTable
							columns={data.columns
								.filter((column) => !column.hidden)
								.map((column) => ({
									...column,
									width:
										draftDimension("columnWidth", column.column) ??
										column.width,
								}))}
						>
							<TableHeader>
								<TableRow>
									<TableHead>{zh ? "行" : "Row"}</TableHead>
									{data.rows[0]?.cells
										.filter((_, index) => !data.columns[index]?.hidden)
										.map((cell) => (
											<TableHead key={cell.address}>
												{cell.address.replace(/\d+$/, "")}
											</TableHead>
										))}
								</TableRow>
							</TableHeader>
							<TableBody>
								{data.rows
									.filter((row) => !row.hidden)
									.map((row) => (
										<SpreadsheetRow
											key={row.row}
											height={
												draftDimension("rowHeight", row.row) ?? row.height
											}
										>
											<SpreadsheetRowHeader>{row.row}</SpreadsheetRowHeader>
											{row.cells
												.filter(
													(cell, index) =>
														!cell.isCovered && !data.columns[index]?.hidden,
												)
												.map((cell) => (
													<SpreadsheetCell
														key={cell.address}
														appearance={draftAppearance(cell)}
														rowSpan={cell.rowSpan}
														colSpan={cell.columnSpan}
														selection={{
															label: `${zh ? "选择单元格" : "Select cell"} ${cell.mergedInto ?? cell.address}`,
															disabled,
															selected:
																address === (cell.mergedInto ?? cell.address),
															onSelect: () => selectCell(cell),
														}}
														title={
															cellDraft(cell.mergedInto ?? cell.address)
																?.value !== undefined
																? `${cell.address}: ${displayEditValue(cellDraft(cell.mergedInto ?? cell.address)?.value ?? null)}`
																: cell.formula
																	? `=${cell.formula}`
																	: `${cell.address}: ${cell.text}`
														}
													>
														{draftText(cell) !== null ? (
															draftText(cell)
														) : cell.needsCalculation ? (
															zh ? (
																"待计算"
															) : (
																"Not calculated"
															)
														) : cell.richText.length ? (
															<SpreadsheetRichText runs={cell.richText} />
														) : (
															cell.formattedText
														)}
													</SpreadsheetCell>
												))}
										</SpreadsheetRow>
									))}
							</TableBody>
						</SpreadsheetTable>
						<Button
							variant="outline"
							disabled={save.isPending || rowStart === 1}
							onClick={() =>
								setRowStart((current) => Math.max(1, current - 50))
							}
						>
							{zh ? "上一组行" : "Previous rows"}
						</Button>
						<Button
							variant="outline"
							disabled={save.isPending || rowStart + 50 > data.totalRows}
							onClick={() => setRowStart((current) => current + 50)}
						>
							{zh ? "下一组行" : "Next rows"}
						</Button>
						<Button
							variant="outline"
							disabled={save.isPending || columnStart === 1}
							onClick={() =>
								setColumnStart((current) => Math.max(1, current - 20))
							}
						>
							{zh ? "上一组列" : "Previous columns"}
						</Button>
						<Button
							variant="outline"
							disabled={save.isPending || columnStart + 20 > data.totalColumns}
							onClick={() => setColumnStart((current) => current + 20)}
						>
							{zh ? "下一组列" : "Next columns"}
						</Button>
						<Field>
							<FieldLabel htmlFor={`${id}-address`}>
								{zh ? "单元格地址" : "Cell address"}
							</FieldLabel>
							<Input
								id={`${id}-address`}
								disabled={disabled}
								value={address}
								onChange={(event) => setAddress(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-merge-end`}>
								{zh ? "合并结束地址" : "Merge end address"}
							</FieldLabel>
							<Input
								id={`${id}-merge-end`}
								value={mergeEnd}
								disabled={disabled}
								onChange={(event) => setMergeEnd(event.target.value)}
							/>
							<Select
								value={discardMergeValues ? "discard" : "keep"}
								disabled={disabled}
								onValueChange={(value) =>
									setDiscardMergeValues(value === "discard")
								}
							>
								<SelectTrigger
									aria-label={zh ? "合并内容处理" : "Merge contents"}
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="keep">
										{zh
											? "其他单元格有内容时拒绝合并"
											: "Reject if other cells contain content"}
									</SelectItem>
									<SelectItem value="discard">
										{zh ? "确认仅保留左上角内容" : "Keep only top-left content"}
									</SelectItem>
								</SelectContent>
							</Select>
							<Button
								variant="outline"
								disabled={disabled}
								onClick={() => addMerge(false)}
							>
								{zh ? "添加合并修改" : "Add merge edit"}
							</Button>
							<Button
								variant="outline"
								disabled={disabled}
								onClick={() => addMerge(true)}
							>
								{zh ? "添加取消合并修改" : "Add unmerge edit"}
							</Button>
							<Button
								variant="outline"
								disabled={disabled}
								onClick={() => addFreeze(true)}
							>
								{zh
									? "冻结当前单元格上方行及左侧列"
									: "Freeze rows above and columns left of this cell"}
							</Button>
							<Button
								variant="outline"
								disabled={disabled}
								onClick={() => addFreeze(false)}
							>
								{zh ? "取消冻结窗格" : "Unfreeze panes"}
							</Button>
							<p>
								{zh
									? "冻结设置写入导出的 Excel，应用副本后可在网页预览核对滚动效果。"
									: "Freeze settings apply to the exported Excel file. Apply the copy to verify scrolling in the web preview."}
							</p>
							<p>
								{zh
									? "合并版式在应用副本或保存模板后生效；可用网页预览核对。"
									: "Merge layout takes effect after applying the copy or saving the template. Verify it in the web preview."}
							</p>
						</Field>
						<Select
							value={kind}
							disabled={disabled}
							onValueChange={(next) => {
								setKind(next);
								setValue(next === "boolean" ? "true" : "");
							}}
						>
							<SelectTrigger aria-label={zh ? "值类型" : "Value type"}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="text">{zh ? "文字" : "Text"}</SelectItem>
								<SelectItem value="number">{zh ? "数字" : "Number"}</SelectItem>
								<SelectItem value="formula">
									{zh ? "公式" : "Formula"}
								</SelectItem>
								<SelectItem value="boolean">
									{zh ? "布尔值" : "Boolean"}
								</SelectItem>
								<SelectItem value="clear">{zh ? "清空" : "Clear"}</SelectItem>
							</SelectContent>
						</Select>
						{kind === "boolean" ? (
							<Select
								value={value}
								disabled={disabled}
								onValueChange={setValue}
							>
								<SelectTrigger aria-label={zh ? "布尔值" : "Boolean value"}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="true">true</SelectItem>
									<SelectItem value="false">false</SelectItem>
								</SelectContent>
							</Select>
						) : kind !== "clear" ? (
							<Field>
								<FieldLabel htmlFor={`${id}-value`}>
									{zh ? "新值" : "New value"}
								</FieldLabel>
								<Textarea
									id={`${id}-value`}
									disabled={disabled}
									value={value}
									onChange={(event) => setValue(event.target.value)}
								/>
							</Field>
						) : null}
						<Button variant="outline" disabled={disabled} onClick={addEdit}>
							{zh ? "加入修改" : "Add edit"}
						</Button>
						<OrderDocumentTemplateStyleFields
							value={style}
							onChange={setStyle}
							disabled={disabled}
							zh={zh}
							onAdd={addStyle}
						/>
					</>
				) : null}
				{edits.map((item) => (
					<Field
						key={JSON.stringify([item.sheet, item.address])}
						orientation="horizontal"
					>
						<FieldLabel>
							{item.sheet}!{item.address}:{" "}
							{item.value === undefined
								? item.merge !== undefined
									? item.merge === null
										? zh
											? "取消合并"
											: "Unmerge"
										: `${zh ? "合并至" : "Merge through"} ${item.merge.endAddress}${item.merge.discardOtherValues ? (zh ? "（仅保留左上角）" : " (top-left content only)") : ""}`
									: item.freeze !== undefined
										? zh
											? "视图设置"
											: "View settings"
										: zh
											? "仅格式"
											: "Formatting only"
								: item.value === null
									? zh
										? "清空"
										: "Clear"
									: displayEditValue(item.value)}
							{item.style
								? ` · ${zh ? "包含格式修改" : "Includes formatting changes"}`
								: ""}
							{item.freeze !== undefined
								? ` · ${item.freeze ? (zh ? "冻结窗格" : "Freeze panes") : zh ? "取消冻结" : "Unfreeze panes"}`
								: ""}
							{item.value !== undefined && item.merge !== undefined
								? ` · ${item.merge === null ? (zh ? "取消合并" : "Unmerge") : `${zh ? "合并至" : "Merge through"} ${item.merge.endAddress}`}`
								: ""}
						</FieldLabel>
						<Button
							variant="outline"
							disabled={disabled}
							onClick={() =>
								updateEdits(edits.filter((entry) => entry !== item))
							}
						>
							{zh ? "移除修改" : "Remove edit"}
						</Button>
					</Field>
				))}
				<DialogFooter>
					{pending || recovery.failed || edits.length || recovery.draft ? (
						<Button
							variant="outline"
							disabled={save.isPending}
							onClick={() => {
								try {
									if (!exportDraft) sessionStorage.removeItem(pendingKey);
									sessionStorage.removeItem(draftKey);
									onRefresh();
								} catch (cause) {
									setError(
										cause instanceof Error
											? cause.message
											: "无法清除草稿 / Cannot clear draft",
									);
								}
							}}
						>
							{zh ? "放弃本次草稿并刷新" : "Discard draft and refresh"}
						</Button>
					) : null}
					<Button variant="outline" disabled={save.isPending} onClick={onClose}>
						{zh ? "关闭" : "Close"}
					</Button>
					<Button
						disabled={
							save.isPending ||
							recovery.failed ||
							!data ||
							(!exportDraft && !edits.length)
						}
						onClick={() => {
							if (lock.current) return;
							lock.current = true;
							setError(null);
							save.mutate();
						}}
					>
						{save.isPending
							? zh
								? "正在保存…"
								: "Saving…"
							: pending
								? zh
									? "重试保存"
									: "Retry save"
								: zh
									? exportDraft
										? "应用修改"
										: "保存新版本"
									: exportDraft
										? "Apply changes"
										: "Save new version"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
