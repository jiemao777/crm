import { BadRequestException } from "@nestjs/common";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { z } from "zod";
import { shiftSalesOrderDocumentAutoFilter } from "./sales-order-document-auto-filter";
import { preserveSalesOrderDocumentColumnBreaks } from "./sales-order-document-column-breaks";
import { preserveSalesOrderDocumentDefinedNames } from "./sales-order-document-defined-names";
import { preserveSalesOrderDocumentExternalLinks } from "./sales-order-document-external-links";
import {
	type SalesOrderDocumentStructureOperation,
	salesOrderDocumentStructureOperations,
} from "./sales-order-document-structure.contracts";
import {
	salesOrderDocumentShiftBoundary,
	shiftSalesOrderDocumentBindings,
} from "./sales-order-document-structure-bindings";
import {
	shiftSalesOrderDocumentReferences,
	shiftSalesOrderDocumentWorkbookReferences,
} from "./sales-order-document-structure-references";
import { preserveSalesOrderDocumentStructureTableMetadata } from "./sales-order-document-structure-table-metadata";
import { shiftSalesOrderDocumentTables } from "./sales-order-document-structure-tables";
import {
	type SalesOrderDocumentTableReferenceChange,
	shiftSalesOrderDocumentTableReferences,
	shiftSalesOrderDocumentWorkbookTableReferences,
} from "./sales-order-document-table-references";
import { readSalesOrderDocumentTemplate } from "./sales-order-document-xlsx";

const rowsSchema = z.array(
	z.looseObject({
		number: z.number().int().positive(),
		cells: z.array(z.looseObject({ address: z.string(), type: z.number() })),
	}),
);
const columnsSchema = z.array(
	z.looseObject({
		min: z.number().int().positive(),
		max: z.number().int().positive(),
	}),
);

const validationSchema = z.record(
	z.string(),
	z.looseObject({ formulae: z.array(z.unknown()).optional() }),
);
const formattingSchema = z.array(
	z.looseObject({
		ref: z.string(),
		rules: z.array(
			z.looseObject({
				formulae: z.array(z.string()).optional(),
				cfvo: z
					.array(
						z.looseObject({
							type: z.string(),
							value: z.union([z.string(), z.number()]).optional(),
						}),
					)
					.optional(),
			}),
		),
	}),
);
const mediaSchema = z.array(
	z.looseObject({
		type: z.string(),
		range: z
			.looseObject({
				editAs: z.string().optional(),
				tl: z.looseObject({ nativeRow: z.number(), nativeCol: z.number() }),
				br: z
					.looseObject({ nativeRow: z.number(), nativeCol: z.number() })
					.optional(),
			})
			.optional(),
	}),
);

function shiftMetadata(
	workbook: ExcelJS.Workbook,
	operation: SalesOrderDocumentStructureOperation,
	sheets: string[],
	tableChanges: ReturnType<typeof shiftSalesOrderDocumentTables>,
) {
	for (const sheet of workbook.worksheets) {
		const model = sheet.model;
		const range = (value: string) =>
			shiftSalesOrderDocumentReferences(value, sheet.name, operation, sheets);
		const formula = (value: string) =>
			range(
				shiftSalesOrderDocumentTableReferences(value, tableChanges.removed),
			);
		const movedRanges = (value: string) =>
			value
				.split(/\s+/)
				.map(range)
				.filter((value) => value !== "#REF!")
				.join(" ");
		const validations = validationSchema.parse(
			Reflect.get(model, "dataValidations"),
		);
		const movedValidations: typeof validations = {};
		for (const [address, validation] of Object.entries(validations)) {
			const target =
				sheet.name === operation.sheet ? movedRanges(address) : address;
			if (!target) continue;
			movedValidations[target] = {
				...validation,
				...(validation.formulae
					? {
							formulae: validation.formulae.map((value) =>
								typeof value === "string" ? formula(value) : value,
							),
						}
					: {}),
			};
		}
		Reflect.set(
			Reflect.get(sheet, "dataValidations"),
			"model",
			movedValidations,
		);
		const formattings = formattingSchema.parse(
			Reflect.get(model, "conditionalFormattings") ?? [],
		);
		Reflect.set(
			sheet,
			"conditionalFormattings",
			formattings.flatMap((formatting) => {
				const ref =
					sheet.name === operation.sheet
						? movedRanges(formatting.ref)
						: formatting.ref;
				return ref
					? [
							{
								...formatting,
								ref,
								rules: formatting.rules.map((rule) => ({
									...rule,
									...(rule.formulae
										? { formulae: rule.formulae.map(formula) }
										: {}),
									...(rule.cfvo
										? {
												cfvo: rule.cfvo.map((entry) => ({
													...entry,
													...(entry.type === "formula" &&
													typeof entry.value === "string"
														? { value: formula(entry.value) }
														: {}),
												})),
											}
										: {}),
								})),
							},
						]
					: [];
			}),
		);
	}
}

function columnName(position: number) {
	let name = "";
	while (position) {
		position--;
		name = String.fromCharCode(65 + (position % 26)) + name;
		position = Math.floor(position / 26);
	}
	return name;
}

function shiftSheet(
	sheet: ExcelJS.Worksheet,
	operation: SalesOrderDocumentStructureOperation,
	sheets: string[],
	tableChanges: ReturnType<typeof shiftSalesOrderDocumentTables>,
) {
	const model = sheet.model;
	Reflect.set(model, "tables", tableChanges.tables);
	const range = (value: string) =>
		shiftSalesOrderDocumentReferences(value, sheet.name, operation, sheets);
	const rows = rowsSchema.parse(Reflect.get(model, "rows"));
	const movedRows = rows.flatMap((row) => {
		const address =
			operation.axis === "ROW" ? range(`A${row.number}`) : `A${row.number}`;
		if (address === "#REF!") return [];
		const number =
			operation.axis === "ROW"
				? Number(address.replace(/^[A-Z]+/, ""))
				: row.number;
		const cells = row.cells.flatMap((cell) => {
			const moved = range(cell.address);
			if (moved === "#REF!") return [];
			const updated = { ...cell, address: moved };
			if (updated.type === ExcelJS.ValueType.Merge) {
				updated.type = ExcelJS.ValueType.Null;
				Reflect.deleteProperty(updated, "master");
				Reflect.set(updated, "value", null);
			}
			return [updated];
		});
		return [{ ...row, number, cells }];
	});
	const merges = model.merges
		.map(range)
		.filter(
			(value) =>
				value !== "#REF!" && value.split(":")[0] !== value.split(":")[1],
		);
	const columns = Reflect.get(model, "cols");
	const media = mediaSchema.parse(model.media);
	Reflect.set(
		model,
		"media",
		media.map((image) => {
			if (!image.range || image.range.editAs === "absolute") return image;
			const key = operation.axis === "ROW" ? "nativeRow" : "nativeCol";
			const tl = { ...image.range.tl };
			const br = image.range.br ? { ...image.range.br } : undefined;
			const moved = Math.max(
				0,
				salesOrderDocumentShiftBoundary(tl[key] + 1, operation) - 1,
			);
			if (br)
				br[key] =
					image.range.editAs === "oneCell"
						? br[key] + moved - tl[key]
						: Math.max(
								0,
								salesOrderDocumentShiftBoundary(br[key] + 1, operation) - 1,
							);
			tl[key] = moved;
			return { ...image, range: { ...image.range, tl, ...(br ? { br } : {}) } };
		}),
	);
	if (columns && operation.axis === "COLUMN") {
		Reflect.set(
			model,
			"cols",
			columnsSchema.parse(columns).flatMap((column) => {
				const shifted = range(
					`${columnName(column.min)}1:${columnName(column.max)}1`,
				);
				if (shifted === "#REF!") return [];
				const bounds = shifted
					.split(":")
					.map((address) =>
						[...address.replace(/[0-9]+$/, "")].reduce(
							(value, letter) => value * 26 + letter.charCodeAt(0) - 64,
							0,
						),
					);
				return [{ ...column, min: bounds[0], max: bounds[1] }];
			}),
		);
	}
	Reflect.set(model, "rows", movedRows);
	Reflect.set(model, "mergeCells", merges);
	Reflect.set(model, "merges", merges);
	for (const view of model.views ?? []) {
		if (view.state !== "frozen") continue;
		const key = operation.axis === "ROW" ? "ySplit" : "xSplit";
		view[key] = salesOrderDocumentShiftBoundary(view[key] ?? 0, operation);
		view.topLeftCell = `${columnName((view.xSplit ?? 0) + 1)}${(view.ySplit ?? 0) + 1}`;
		if (view.activeCell)
			view.activeCell =
				range(view.activeCell) === "#REF!"
					? view.topLeftCell
					: range(view.activeCell);
	}
	for (const key of [
		"printArea",
		"printTitlesRow",
		"printTitlesColumn",
	] as const) {
		const value = model.pageSetup[key];
		if (!value) continue;
		const shifted = value
			.split("&&")
			.map(range)
			.filter((value) => value !== "#REF!")
			.join("&&");
		if (shifted) model.pageSetup[key] = shifted;
		else delete model.pageSetup[key];
	}
	Reflect.set(
		model,
		"autoFilter",
		shiftSalesOrderDocumentAutoFilter(
			model.autoFilter,
			sheet.name,
			operation,
			sheets,
		),
	);
	if (operation.axis === "ROW")
		model.rowBreaks = model.rowBreaks.flatMap((entry) => {
			const id = salesOrderDocumentShiftBoundary(entry.id, operation);
			if (id > 1048575)
				throw new BadRequestException("行分页位置超过 Excel 范围");
			return id ? [{ ...entry, id }] : [];
		});
	else
		model.rowBreaks = model.rowBreaks.flatMap((entry) => {
			const min = entry.min ?? 0;
			const max = entry.max ?? 16383;
			if (min === 0 && max >= 16383) return [entry];
			if (min > 16383 || max > 16383)
				throw new BadRequestException("局部行分页范围超过 Excel 列范围");
			const shifted = range(`${columnName(min + 1)}1:${columnName(max + 1)}1`);
			if (shifted === "#REF!") return [];
			const [first, last] = shifted.split(":");
			const position = (address: string) =>
				[...address.replace(/\d+$/, "")].reduce(
					(value, letter) => value * 26 + letter.charCodeAt(0) - 64,
					0,
				) - 1;
			return [
				{ ...entry, min: position(first ?? ""), max: position(last ?? "") },
			];
		});
	for (const original of [...sheet.model.merges]) sheet.unMergeCells(original);
	sheet.model = model;
	Reflect.set(sheet, "rowBreaks", model.rowBreaks);
	for (const header of tableChanges.headers)
		sheet.getCell(header.address).value = header.value;
}

export async function restructureSalesOrderDocumentTemplate(
	bytes: Buffer,
	rawBindings: unknown,
	rawOperations: unknown,
) {
	const parsed = salesOrderDocumentStructureOperations.safeParse(rawOperations);
	if (!parsed.success) throw new BadRequestException("行列结构修改无效");
	const { workbook } = await readSalesOrderDocumentTemplate(bytes, rawBindings);
	const result = shiftSalesOrderDocumentBindings(rawBindings, parsed.data);
	const sheets = workbook.worksheets.map((sheet) => sheet.name);
	const tableSheets = new Map<string, string>();
	for (const sheet of workbook.worksheets) {
		const tables = z
			.array(z.looseObject({ name: z.string() }))
			.parse(Reflect.get(sheet.model, "tables") ?? []);
		for (const table of tables) tableSheets.set(table.name, sheet.name);
	}
	const tableReferenceChanges: SalesOrderDocumentTableReferenceChange[][] = [];
	for (const operation of parsed.data) {
		const sheet = workbook.getWorksheet(operation.sheet);
		if (sheet?.state !== "visible")
			throw new BadRequestException("工作表不存在或不可见");
		const tableChanges = shiftSalesOrderDocumentTables(
			sheet,
			operation,
			sheets,
		);
		tableReferenceChanges.push(tableChanges.removed);
		shiftSalesOrderDocumentWorkbookTableReferences(
			workbook,
			tableChanges.removed,
			tableChanges.contexts,
		);
		const names = workbook.definedNames.model.map((entry) => ({
			...entry,
			ranges: entry.ranges.map((value) =>
				shiftSalesOrderDocumentReferences(value, "", operation, sheets),
			),
		}));
		workbook.definedNames.model = names;
		shiftSalesOrderDocumentWorkbookReferences(workbook, operation);
		shiftMetadata(workbook, operation, sheets, tableChanges);
		shiftSheet(sheet, operation, sheets, tableChanges);
	}
	const archive = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
	await preserveSalesOrderDocumentExternalLinks(archive, bytes);
	await preserveSalesOrderDocumentColumnBreaks(archive, bytes, parsed.data);
	await preserveSalesOrderDocumentDefinedNames(
		archive,
		bytes,
		parsed.data,
		tableReferenceChanges,
	);
	await preserveSalesOrderDocumentStructureTableMetadata(
		archive,
		bytes,
		parsed.data,
		tableReferenceChanges,
		tableSheets,
		sheets,
	);
	for (const file of Object.values(archive.files))
		file.date = new Date("2000-01-01T00:00:00Z");
	const content = await archive.generateAsync({
		type: "nodebuffer",
		compression: "DEFLATE",
		compressionOptions: { level: 6 },
		platform: "DOS",
	});
	await readSalesOrderDocumentTemplate(content, result.bindings);
	return { ...result, content };
}
