"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import { keyedOccurrences } from "@/lib/keyed-occurrences";
import type { OrderDocumentExportStep } from "@/lib/order-document-export-steps";
import { orderDocumentStructureOperation } from "@/lib/order-document-structure-draft";

export function OrderDocumentExportStructure({
	companyId,
	previewInput,
	disabled,
	steps,
	onApply,
	onUndo,
}: {
	companyId: string;
	previewInput: object;
	disabled: boolean;
	steps: OrderDocumentExportStep[];
	onApply: (operation: z.infer<typeof orderDocumentStructureOperation>) => void;
	onUndo: () => void;
}) {
	const zh = useLanguage().language === "zh";
	const id = useId();
	const [open, setOpen] = useState(false);
	const [sheet, setSheet] = useState<string>();
	const [axis, setAxis] = useState<"ROW" | "COLUMN">("ROW");
	const [action, setAction] = useState<"INSERT" | "DELETE">("INSERT");
	const [position, setPosition] = useState("1");
	const [count, setCount] = useState("1");
	const [confirmed, setConfirmed] = useState(false);
	const [error, setError] = useState<string>();
	const query = useQuery({
		queryKey: ["orderExportStructureSheets", companyId, previewInput],
		enabled: open && !disabled,
		retry: false,
		staleTime: 0,
		refetchInterval: 15000,
		queryFn: async ({ signal }) => {
			const response = await fetch(
				`/api/order-documents/${encodeURIComponent(companyId)}/preview-grid`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					signal,
					body: JSON.stringify({
						...previewInput,
						format: "XLSX",
						rowCount: 1,
						columnCount: 1,
					}),
				},
			);
			const body: unknown = await response.json();
			if (!response.ok)
				throw new Error(
					z.object({ message: z.string() }).safeParse(body).data?.message ??
						(zh ? "无法读取工作表" : "Cannot load worksheets"),
				);
			return z.object({ sheets: z.array(z.string()) }).parse(body);
		},
	});
	const activeSheet = query.data?.sheets.includes(sheet ?? "")
		? sheet
		: query.data?.sheets[0];
	const locked = disabled || query.isFetching || query.isError || !activeSheet;
	return (
		<>
			<Button
				variant="outline"
				disabled={disabled}
				onClick={() => setOpen(!open)}
			>
				{zh ? "编辑导出行列" : "Edit export rows and columns"}
			</Button>
			{open && !disabled && (
				<FieldGroup>
					{query.isFetching && (
						<p role="status">
							{zh ? "正在读取工作表…" : "Loading worksheets…"}
						</p>
					)}
					{(error || query.error) && (
						<p role="alert">{error ?? query.error?.message}</p>
					)}
					<Field>
						<FieldLabel htmlFor={`${id}-sheet`}>
							{zh ? "工作表" : "Worksheet"}
						</FieldLabel>
						<Select
							value={activeSheet}
							disabled={locked}
							onValueChange={(value) => {
								setSheet(value);
								setConfirmed(false);
							}}
						>
							<SelectTrigger id={`${id}-sheet`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{query.data?.sheets.map((name) => (
									<SelectItem key={name} value={name}>
										{name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-axis`}>
							{zh ? "行或列" : "Rows or columns"}
						</FieldLabel>
						<Select
							value={axis}
							disabled={locked}
							onValueChange={(value) => {
								if (value === "ROW" || value === "COLUMN") {
									setAxis(value);
									setConfirmed(false);
								}
							}}
						>
							<SelectTrigger id={`${id}-axis`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="ROW">{zh ? "行" : "Rows"}</SelectItem>
								<SelectItem value="COLUMN">{zh ? "列" : "Columns"}</SelectItem>
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-action`}>
							{zh ? "操作" : "Action"}
						</FieldLabel>
						<Select
							value={action}
							disabled={locked}
							onValueChange={(value) => {
								if (value === "INSERT" || value === "DELETE") {
									setAction(value);
									setConfirmed(false);
								}
							}}
						>
							<SelectTrigger id={`${id}-action`}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="INSERT">
									{zh ? "在指定位置之前插入" : "Insert before position"}
								</SelectItem>
								<SelectItem value="DELETE">
									{zh ? "从指定位置开始删除" : "Delete from position"}
								</SelectItem>
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-position`}>
							{zh ? "起始编号" : "Starting position"}
						</FieldLabel>
						<Input
							id={`${id}-position`}
							type="number"
							min={1}
							value={position}
							disabled={locked}
							onChange={(event) => {
								setPosition(event.target.value);
								setConfirmed(false);
							}}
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
							disabled={locked}
							onChange={(event) => {
								setCount(event.target.value);
								setConfirmed(false);
							}}
						/>
					</Field>
					{action === "DELETE" && (
						<Field>
							<FieldLabel>
								<Checkbox
									checked={confirmed}
									disabled={locked}
									onCheckedChange={(value) => setConfirmed(value === true)}
								/>
								{zh
									? "确认删除这些行列中的内容"
									: "Confirm removing content in these rows or columns"}
							</FieldLabel>
						</Field>
					)}
					<Button
						variant="outline"
						disabled={locked || (action === "DELETE" && !confirmed)}
						onClick={() => {
							try {
								onApply(
									orderDocumentStructureOperation.parse({
										sheet: activeSheet,
										axis,
										action,
										position: Number(position),
										count: Number(count),
									}),
								);
								setError(undefined);
								setConfirmed(false);
							} catch (failure) {
								setError(
									failure instanceof Error ? failure.message : String(failure),
								);
							}
						}}
					>
						{zh ? "应用行列操作" : "Apply row or column change"}
					</Button>
					<ol>
						{keyedOccurrences(steps, (step) => JSON.stringify(step)).map(
							({ key, value: step }, index) => (
								<li key={key}>
									{index + 1}.{" "}
									{step.kind === "STRUCTURE"
										? step.operations
												.map(
													(operation) =>
														`${operation.sheet} · ${operation.action === "INSERT" ? (zh ? "插入" : "Insert") : zh ? "删除" : "Delete"} ${operation.axis === "ROW" ? (zh ? "行" : "rows") : zh ? "列" : "columns"} ${operation.position} × ${operation.count}`,
												)
												.join("；")
										: step.kind === "CELLS"
											? zh
												? `单元格修改 ${step.edits.length} 项`
												: `${step.edits.length} cell edits`
											: zh
												? "页面设置"
												: "Print settings"}
								</li>
							),
						)}
					</ol>
					<Button
						variant="outline"
						disabled={disabled || !steps.length}
						onClick={() => {
							try {
								onUndo();
								setError(undefined);
							} catch (failure) {
								setError(
									failure instanceof Error ? failure.message : String(failure),
								);
							}
						}}
					>
						{zh ? "撤销最后一步" : "Undo last step"}
					</Button>
				</FieldGroup>
			)}
		</>
	);
}
