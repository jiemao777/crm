import {
	type MailMark,
	type MailNode,
	readMailDocument,
} from "@crm/db/mail-content";
import {
	SALES_GUIDE_DEFAULT_FLOW,
	type SalesGuideFlow,
	type SalesGuideLink,
	salesGuideCatalog,
} from "@crm/db/mail-sales-guide";
import { BadRequestException } from "@nestjs/common";
import ExcelJS from "exceljs";
import { Open } from "unzipper";
import { read, utils } from "xlsx";
import { z } from "zod";
import { parseCustomerCsv } from "../companies/customer-import-csv";

export const guideImportInput = z.object({
	filename: z
		.string()
		.min(1)
		.max(200)
		.regex(/^[^\\/\r\n]+\.(xlsx|xls|csv)$/i)
		.refine((filename) => !filename.includes("\0")),
	contentBase64: z.string().max(6_990_508),
});
export const guideImportStartInput = guideImportInput.extend({
	requestId: z.string().uuid(),
});
const headers = ["话术标题", "话术内容", "话术分类", "销售环节"];

export async function guideImportTemplate() {
	const workbook = new ExcelJS.Workbook();
	const sheet = workbook.addWorksheet("模版");
	sheet.addRow(headers);
	sheet.addRow([
		"产品介绍\n(这是一行示例数据，在导入时需要删除该行)",
		"Hello, please tell us your product requirements.\n话术标题和内容必填；支持单元格富文本，不支持图片。",
		"个人话术",
		"初步介绍,产品信息",
	]);
	sheet.columns = [{ width: 35 }, { width: 70 }, { width: 20 }, { width: 45 }];
	sheet.getRow(1).font = { bold: true };
	sheet.getRow(2).height = 85;
	sheet.getRow(2).alignment = { wrapText: true, vertical: "top" };
	sheet.getCell("C2").note =
		"个人话术或公司话术；不填或填错默认为个人话术。公司话术需管理员权限。";
	sheet.getCell("D2").note =
		"多个环节使用英文逗号分隔；不填则导入后需要手动关联。";
	return Buffer.from(await workbook.xlsx.writeBuffer());
}

function text(cell: ExcelJS.Cell) {
	if (cell.type === ExcelJS.ValueType.Formula)
		throw new Error("含公式，请转换为文本后导入");
	return cell.text.trim();
}
function document(cell: ExcelJS.Cell) {
	const value = cell.value;
	const rich =
		value && typeof value === "object" && "richText" in value
			? value.richText
			: [{ text: cell.text, font: cell.font }];
	const content: MailNode[] = [];
	for (const run of rich) {
		const marks: MailMark[] = [];
		if (run.font?.bold) marks.push({ type: "bold" });
		if (run.font?.italic) marks.push({ type: "italic" });
		if (run.font?.underline) marks.push({ type: "underline" });
		if (run.font?.strike) marks.push({ type: "strike" });
		const color = run.font?.color?.argb;
		if (color && /^[A-Fa-f0-9]{8}$/.test(color))
			marks.push({ type: "textStyle", attrs: { color: `#${color.slice(2)}` } });
		run.text.split(/\r?\n/).forEach((part, index) => {
			if (index) content.push({ type: "hardBreak" });
			if (part)
				content.push({
					type: "text",
					text: part,
					...(marks.length ? { marks } : {}),
				});
		});
	}
	return readMailDocument({
		type: "doc",
		content: [{ type: "paragraph", content }],
	});
}

export async function inspectGuideImport(
	raw: z.infer<typeof guideImportInput>,
	admin: boolean,
	flows: SalesGuideFlow[] = [SALES_GUIDE_DEFAULT_FLOW],
) {
	const input = guideImportInput.parse(raw);
	const bytes = Buffer.from(input.contentBase64, "base64");
	if (
		!bytes.length ||
		bytes.length > 5 * 1024 * 1024 ||
		bytes.toString("base64") !== input.contentBase64
	)
		throw new BadRequestException("文件不完整或超过 5 MB。");
	const workbook = new ExcelJS.Workbook();
	const extension = input.filename.toLowerCase().split(".").at(-1);
	try {
		if (extension === "csv") {
			const parsed = parseCustomerCsv(
				new TextDecoder("utf-8", { fatal: true }).decode(bytes),
			);
			if (
				parsed.rows.length > 1000 ||
				parsed.rows.some(
					(row) => row.recordNumber > 1001 || row.values.length > 4,
				)
			)
				throw new BadRequestException("单次最多导入 1000 条话术、4 列。");
			const sheet = workbook.addWorksheet("模版");
			sheet.addRow(parsed.headers);
			for (const row of parsed.rows)
				sheet.getRow(row.recordNumber).values = row.values;
		} else if (extension === "xls") {
			if (bytes.subarray(0, 8).toString("hex") !== "d0cf11e0a1b11ae1")
				throw Error();
			const source = read(bytes, {
				type: "buffer",
				cellFormula: true,
				cellText: true,
				sheetRows: 1002,
			});
			const first = source.SheetNames[0];
			const sheet = first ? source.Sheets[first] : undefined;
			if (!sheet?.["!ref"]) throw Error();
			const range = utils.decode_range(sheet["!fullref"] ?? sheet["!ref"]);
			if (range.e.r > 1000 || range.e.c > 3)
				throw new BadRequestException("单次最多导入 1000 条话术、4 列。");
			const target = workbook.addWorksheet("模版");
			for (let row = 0; row <= range.e.r; row++)
				for (let column = 0; column <= 3; column++) {
					const cell = sheet[utils.encode_cell({ r: row, c: column })];
					if (cell)
						target.getCell(row + 1, column + 1).value = cell.f
							? { formula: cell.f }
							: String(cell.w ?? cell.v ?? "");
				}
		} else {
			const archive = await Open.buffer(bytes);
			if (
				archive.files.length > 1000 ||
				!archive.files.some((file) => file.path === "xl/workbook.xml")
			)
				throw Error();
			let expanded = 0;
			for (const file of archive.files) {
				if (file.uncompressedSize > 32 * 1024 * 1024) throw Error();
				for await (const chunk of file.stream()) {
					expanded += chunk.length;
					if (expanded > 32 * 1024 * 1024) throw Error();
				}
			}
			await workbook.xlsx.load(new Uint8Array(bytes).buffer);
		}
	} catch (cause) {
		if (cause instanceof BadRequestException) throw cause;
		throw new BadRequestException(
			"文件无效、已加密或解压后过大。请使用 XLSX、XLS 或 UTF-8 CSV 标准表格。",
		);
	}
	const sheet = workbook.worksheets[0];
	if (
		!sheet ||
		headers.some(
			(header, index) =>
				sheet
					.getRow(1)
					.getCell(index + 1)
					.text.trim() !== header,
		)
	)
		throw new BadRequestException(
			"表头必须依次为：话术标题、话术内容、话术分类、销售环节。",
		);
	if (sheet.rowCount > 1001 || sheet.columnCount > 4)
		throw new BadRequestException("单次最多导入 1000 条话术、4 列。");
	const rows = [];
	for (let number = 2; number <= sheet.rowCount; number++) {
		const row = sheet.getRow(number);
		if (![1, 2, 3, 4].some((column) => row.getCell(column).text.trim()))
			continue;
		let title = row.getCell(1).text.trim();
		let body = "";
		let scope: "PERSONAL" | "TEAM" = "PERSONAL";
		const links: SalesGuideLink[] = [];
		const warnings: string[] = [];
		if (extension === "xls")
			warnings.push("旧版 XLS 按纯文本导入；需保留富文本请另存为标准 XLSX。");
		let error: string | null = null;
		let doc: ReturnType<typeof document> | undefined;
		try {
			const [rowTitle, rowBody, category, steps] = [
				text(row.getCell(1)),
				text(row.getCell(2)),
				text(row.getCell(3)),
				text(row.getCell(4)),
			];
			title = rowTitle;
			body = rowBody;
			if (!title || !body) throw new Error("话术标题和内容必填");
			if (title.includes("这是一行示例数据"))
				throw new Error("请删除模版中的示例行");
			if (title.length > 120 || body.length > 20000)
				throw new Error("标题最多 120 字，内容最多 20000 字");
			scope = category === "公司话术" ? "TEAM" : "PERSONAL";
			if (scope === "TEAM" && !admin) throw new Error("仅管理员可导入公司话术");
			if (category !== "公司话术" && category !== "个人话术")
				warnings.push("分类为空或无效，按个人话术导入");
			for (const step of new Set(
				steps
					.split(",")
					.map((item) => item.trim())
					.filter(Boolean),
			)) {
				const matches = salesGuideCatalog(flows).filter(
					(link) =>
						link.step === step ||
						`${flows.find((flow) => flow.id === link.flowId)?.name}/${link.stage}/${link.step}` ===
							step,
				);
				const [match] = matches;
				if (!match || matches.length !== 1)
					throw new Error(
						`未知或重名销售环节：${step}；重名时使用“流程/阶段/环节”，多个环节请用英文逗号分隔`,
					);
				links.push(match);
			}
			if (!links.length)
				warnings.push("未关联销售环节，请导入后在话术列表中补关联");
			doc = document(row.getCell(2));
		} catch (cause) {
			error = cause instanceof Error ? cause.message : "内容无效";
		}
		rows.push({
			row: number,
			title: title.slice(0, 120),
			body,
			scope,
			links,
			document: doc,
			error,
			warnings,
		});
	}
	if (!rows.length) throw new BadRequestException("表格没有可导入的话术。");
	return {
		rows,
		total: rows.length,
		valid: rows.filter((row) => !row.error).length,
		invalid: rows.filter((row) => row.error).length,
	};
}
