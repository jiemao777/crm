import { BadRequestException } from "@nestjs/common";

export function parseCustomerCsv(input: string) {
	if (Buffer.byteLength(input, "utf8") > 5_000_000)
		throw new BadRequestException("CSV 文件超过 5 MB");
	const text = input.replace(/^\uFEFF/, "");
	const records: { recordNumber: number; values: string[] }[] = [];
	let recordNumber = 0;
	let row: string[] = [];
	let value = "";
	let quoted = false;
	let closed = false;
	const cell = () => {
		row.push(value);
		if (row.length > 50) throw new BadRequestException("CSV 最多支持 50 列");
		value = "";
		closed = false;
	};
	const record = () => {
		cell();
		recordNumber += 1;
		if (row.some((item) => item.trim()))
			records.push({ recordNumber, values: row });
		if (records.length > 10001)
			throw new BadRequestException("单次最多导入 10000 条客户");
		row = [];
	};
	for (let index = 0; index < text.length; index += 1) {
		const char = text[index];
		if (quoted) {
			if (char === '"') {
				if (text[index + 1] === '"') {
					value += '"';
					index += 1;
				} else {
					quoted = false;
					closed = true;
				}
			} else value += char;
		} else if (char === ",") cell();
		else if (char === "\r" || char === "\n") {
			record();
			if (char === "\r" && text[index + 1] === "\n") index += 1;
		} else if (char === '"') {
			if (value || closed) throw new BadRequestException("CSV 引号位置无效");
			quoted = true;
		} else {
			if (closed) throw new BadRequestException("CSV 引号结束后存在无效字符");
			value += char;
		}
	}
	if (quoted) throw new BadRequestException("CSV 引号未闭合");
	if (value || row.length || closed) record();
	const headers = records.shift()?.values.map((header) => header.trim()) ?? [];
	if (!headers.length || headers.some((header) => !header))
		throw new BadRequestException("CSV 必须包含非空表头");
	if (
		new Set(headers.map((header) => header.toLowerCase())).size !==
		headers.length
	)
		throw new BadRequestException("CSV 表头不能重复");
	return {
		headers,
		rows: records,
	};
}
