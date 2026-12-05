import { BadRequestException } from "@nestjs/common";
import { Open } from "unzipper";
import { read, utils } from "xlsx";
import type { z } from "zod";
import type { customerImportInspectInput } from "./customer-import.contracts";
import { parseCustomerCsv } from "./customer-import-csv";

export async function parseCustomerImportFile(
	input: z.infer<typeof customerImportInspectInput>,
) {
	if (input.csv !== undefined) return parseCustomerCsv(input.csv);
	if (!input.file) throw new BadRequestException("请选择一个导入文件");
	const { name, base64 } = input.file;
	const extension = name.toLowerCase().split(".").at(-1);
	if (!["csv", "xls", "xlsx"].includes(extension ?? ""))
		throw new BadRequestException("仅支持xls、xlsx、csv文件");
	if (
		base64.length > 6_666_668 ||
		base64.length % 4 !== 0 ||
		!/^[A-Za-z0-9+/]*={0,2}$/.test(base64)
	)
		throw new BadRequestException("导入文件编码无效");
	const bytes = Buffer.from(base64, "base64");
	if (bytes.toString("base64") !== base64)
		throw new BadRequestException("导入文件编码无效");
	if (!bytes.length || bytes.length > 5_000_000)
		throw new BadRequestException("导入文件不得超过5 MB");
	if (extension === "csv") {
		try {
			return parseCustomerCsv(
				new TextDecoder("utf-8", { fatal: true }).decode(bytes),
			);
		} catch (error) {
			if (error instanceof BadRequestException) throw error;
			throw new BadRequestException("CSV必须采用UTF-8编码");
		}
	}
	try {
		if (extension === "xlsx") {
			if (bytes.readUInt32LE(0) !== 0x04034b50)
				throw Error("Invalid XLSX signature");
			const archive = await Open.buffer(bytes);
			if (
				archive.files.length > 1000 ||
				!archive.files.some((file) => file.path === "xl/workbook.xml")
			)
				throw Error("Invalid workbook");
			let expanded = 0;
			for (const file of archive.files) {
				if (file.uncompressedSize > 64 * 1024 * 1024)
					throw Error("Workbook too large");
				for await (const chunk of file.stream()) {
					expanded += chunk.length;
					if (expanded > 64 * 1024 * 1024) throw Error("Workbook too large");
				}
			}
		} else if (bytes.subarray(0, 8).toString("hex") !== "d0cf11e0a1b11ae1")
			throw Error("Invalid XLS signature");
		const workbook = read(bytes, {
			type: "buffer",
			cellText: true,
			cellFormula: true,
			sheetRows: 10002,
		});
		const name = workbook.SheetNames[0];
		const sheet = name ? workbook.Sheets[name] : undefined;
		if (!sheet || !sheet["!ref"]) throw Error("Empty workbook");
		const range = utils.decode_range(sheet["!ref"]);
		if (range.e.c >= 50 || range.e.r > 10000)
			throw new BadRequestException("单次最多导入10000条客户、50列");
		if (sheet["!merges"]?.some((merge) => merge.s.r === range.s.r))
			throw new BadRequestException("请先取消表头合并单元格");
		const records: { recordNumber: number; values: string[] }[] = [];
		for (let row = range.s.r; row <= range.e.r; row++) {
			const values: string[] = [];
			for (let column = range.s.c; column <= range.e.c; column++) {
				const cell = sheet[utils.encode_cell({ r: row, c: column })];
				if (cell?.f)
					throw new BadRequestException(
						`第${row + 1}行含公式，请转换为值后导入`,
					);
				values.push(cell ? (cell.w ?? String(cell.v ?? "")) : "");
			}
			if (values.some((value) => value.trim()))
				records.push({ recordNumber: row + 1, values });
		}
		const headers = records.shift()?.values.map((value) => value.trim()) ?? [];
		if (
			!headers.length ||
			headers.some((value) => !value) ||
			new Set(headers.map((value) => value.toLowerCase())).size !==
				headers.length
		)
			throw new BadRequestException("导入文件表头不能为空或重复");
		return { headers, rows: records };
	} catch (error) {
		if (error instanceof BadRequestException) throw error;
		throw new BadRequestException("Excel文件无效、已加密或内容过大");
	}
}
