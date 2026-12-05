"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	SpreadsheetCell,
	SpreadsheetColumnHeader,
	SpreadsheetRichText,
	SpreadsheetRow,
	SpreadsheetRowHeader,
	SpreadsheetTable,
} from "@crm/ui/components/spreadsheet-table";
import {
	TableBody,
	TableCaption,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";

const borderResult = z
	.object({
		style: z.enum(["solid", "dashed", "dotted", "double"]),
		width: z.number().min(1).max(3),
		color: z.string().regex(/^#[\da-f]{6}$/i),
	})
	.nullable();

const appearanceResult = z.object({
	bold: z.boolean(),
	italic: z.boolean(),
	underline: z.boolean(),
	strike: z.boolean(),
	fontSize: z.number().min(1).max(409),
	fontFamily: z.string().max(100),
	textColor: z
		.string()
		.regex(/^#[\da-f]{6}$/i)
		.nullable(),
	fillColor: z
		.string()
		.regex(/^#[\da-f]{6}$/i)
		.nullable(),
	horizontal: z.enum(["left", "center", "right", "justify"]),
	vertical: z.enum(["top", "middle", "bottom"]),
	wrapText: z.boolean(),
	borders: z.object({
		top: borderResult,
		right: borderResult,
		bottom: borderResult,
		left: borderResult,
	}),
});

export const orderDocumentGridResult = z.object({
	freeze: z
		.object({
			rows: z.number().int().min(0).max(1048575),
			columns: z.number().int().min(0).max(16383),
		})
		.nullable()
		.default(null),
	date1904: z.boolean(),
	filename: z.string(),
	sheet: z.string(),
	sheets: z.array(z.string()),
	totalRows: z.number(),
	totalColumns: z.number(),
	rowStart: z.number(),
	columnStart: z.number(),
	columns: z.array(
		z.object({
			column: z.number().int(),
			hidden: z.boolean(),
			width: z.number().min(0).max(255),
		}),
	),
	rows: z.array(
		z.object({
			row: z.number(),
			hidden: z.boolean(),
			height: z.number().min(0).max(409.5),
			cells: z.array(
				z.object({
					address: z.string(),
					formattingValue: z.number().nullable(),
					rawValue: z.union([z.string(), z.number(), z.boolean(), z.null()]),
					appearance: appearanceResult,
					richText: z.array(
						z.object({
							text: z.string(),
							appearance: appearanceResult.pick({
								bold: true,
								italic: true,
								underline: true,
								strike: true,
								fontSize: true,
								fontFamily: true,
								textColor: true,
							}),
						}),
					),
					text: z.string(),
					formattedText: z.string(),
					formatError: z.boolean(),
					mergedInto: z.string().nullable(),
					rowSpan: z.number().int().min(1).max(50),
					columnSpan: z.number().int().min(1).max(20),
					isCovered: z.boolean(),
					numberFormat: z.string().nullable(),
					formula: z.string().nullable(),
					needsCalculation: z.boolean(),
				}),
			),
		}),
	),
});

import type { OrderDocumentExportStep } from "@/lib/order-document-export-steps";
import type { orderDocumentStructureOperation } from "@/lib/order-document-structure-draft";
import type { orderDocumentPrintSettings } from "./order-document-print-settings";
import type { orderDocumentCellEdit } from "./order-document-template-cell-editor";

export function OrderDocumentGridPreview({
	userId,
	companyId,
	orderId,
	templateId,
	templateVersion,
	expectedSnapshotSha256,
	allowed,
	edits,
	printSettings,
	exportSteps,
	structureOperations,
}: {
	userId: string;
	companyId: string;
	orderId: string;
	templateId: string;
	templateVersion: number;
	expectedSnapshotSha256: string;
	allowed: boolean;
	edits?: z.infer<typeof orderDocumentCellEdit>[];
	printSettings?: z.infer<typeof orderDocumentPrintSettings>;
	exportSteps?: OrderDocumentExportStep[];
	structureOperations?: z.infer<typeof orderDocumentStructureOperation>[];
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const [open, setOpen] = useState(false);
	const [sheet, setSheet] = useState<string>();
	const [rowStart, setRowStart] = useState(1);
	const [columnStart, setColumnStart] = useState(1);
	const query = useQuery({
		queryKey: [
			"orderDocumentGrid",
			userId,
			companyId,
			orderId,
			templateId,
			templateVersion,
			expectedSnapshotSha256,
			edits,
			printSettings,
			exportSteps,
			structureOperations,
			sheet,
			rowStart,
			columnStart,
		],
		enabled: open && allowed,
		staleTime: 0,
		refetchInterval: open && allowed ? 15000 : false,
		retry: false,
		queryFn: async ({ signal }) => {
			const response = await fetch(
				`/api/order-documents/${encodeURIComponent(companyId)}/preview-grid`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					signal,
					body: JSON.stringify({
						orderId,
						templateId,
						templateVersion,
						expectedSnapshotSha256,
						edits,
						printSettings,
						exportSteps,
						structureOperations,
						sheet,
						rowStart,
						columnStart,
					}),
				},
			);
			const body: unknown = await response.json();
			if (!response.ok)
				throw new Error(
					z.object({ message: z.string() }).safeParse(body).data?.message ??
						(zh ? "预览读取失败" : "Preview unavailable"),
				);
			return orderDocumentGridResult.parse(body);
		},
	});
	const data = open && allowed && !query.isError ? query.data : undefined;
	return (
		<>
			<Button
				variant="outline"
				disabled={!allowed}
				onClick={() => setOpen((value) => !value)}
			>
				{open
					? zh
						? "关闭网页预览"
						: "Close preview"
					: zh
						? "网页预览"
						: "Preview in browser"}
			</Button>
			{open && allowed ? (
				<>
					{query.isFetching ? (
						<p role="status">{zh ? "正在读取单据…" : "Loading document…"}</p>
					) : null}
					{query.isError ? (
						<Alert variant="destructive">
							<AlertDescription>
								{query.error.message}
								<Button variant="outline" onClick={() => void query.refetch()}>
									{zh ? "重试预览" : "Retry preview"}
								</Button>
							</AlertDescription>
						</Alert>
					) : null}
					{data ? (
						<>
							<Select
								value={data.sheet}
								onValueChange={(value) => {
									setSheet(value);
									setRowStart(1);
									setColumnStart(1);
								}}
							>
								<SelectTrigger
									aria-label={zh ? "预览工作表" : "Preview worksheet"}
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
							<p>
								{zh
									? "单元格内容预览。未计算的公式请在 Excel 中刷新结果。"
									: "Cell contents preview. Refresh uncalculated formulas in Excel."}
							</p>
							{data.rows.some((row) =>
								row.cells.some((cell) => cell.formatError),
							) ? (
								<Alert>
									<AlertDescription>
										{zh
											? "部分单元格格式无法显示，已保留原始值。"
											: "Some cell formats are unsupported. Original values are shown."}
									</AlertDescription>
								</Alert>
							) : null}
							<SpreadsheetTable
								columns={data.columns.filter((column) => !column.hidden)}
								rows={data.rows.filter((row) => !row.hidden)}
								freeze={data.freeze}
							>
								<TableCaption>
									{data.filename} · {data.sheet}
								</TableCaption>
								<TableHeader>
									<TableRow>
										<SpreadsheetColumnHeader>
											{zh ? "行" : "Row"}
										</SpreadsheetColumnHeader>
										{data.rows[0]?.cells
											.filter((_, index) => !data.columns[index]?.hidden)
											.map((cell) => (
												<SpreadsheetColumnHeader
													key={cell.address}
													address={cell.address}
												>
													{cell.address.replace(/\d+$/, "")}
												</SpreadsheetColumnHeader>
											))}
									</TableRow>
								</TableHeader>
								<TableBody>
									{data.rows
										.filter((row) => !row.hidden)
										.map((row) => (
											<SpreadsheetRow
												key={row.row}
												row={row.row}
												height={row.height}
											>
												<SpreadsheetRowHeader row={row.row}>
													{row.row}
												</SpreadsheetRowHeader>
												{row.cells
													.filter(
														(cell, index) =>
															!cell.isCovered && !data.columns[index]?.hidden,
													)
													.map((cell) => (
														<SpreadsheetCell
															key={cell.address}
															row={row.row}
															columnAddress={cell.address}
															appearance={cell.appearance}
															rowSpan={cell.rowSpan}
															colSpan={cell.columnSpan}
															title={
																cell.formula
																	? `=${cell.formula}`
																	: `${cell.address}: ${cell.text}`
															}
														>
															{cell.needsCalculation ? (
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
								disabled={rowStart === 1}
								onClick={() => setRowStart((value) => Math.max(1, value - 50))}
							>
								{zh ? "上一组行" : "Previous rows"}
							</Button>
							<Button
								variant="outline"
								disabled={rowStart + 50 > data.totalRows}
								onClick={() => setRowStart((value) => value + 50)}
							>
								{zh ? "下一组行" : "Next rows"}
							</Button>
							<Button
								variant="outline"
								disabled={columnStart === 1}
								onClick={() =>
									setColumnStart((value) => Math.max(1, value - 20))
								}
							>
								{zh ? "上一组列" : "Previous columns"}
							</Button>
							<Button
								variant="outline"
								disabled={columnStart + 20 > data.totalColumns}
								onClick={() => setColumnStart((value) => value + 20)}
							>
								{zh ? "下一组列" : "Next columns"}
							</Button>
						</>
					) : null}
				</>
			) : null}
		</>
	);
}
