import { expect, test } from "bun:test";
import { utils, write } from "xlsx";
import { partnerFileType } from "../src/partner-reviews/partner-file-type";
test("只接受与扩展名一致的文件内容", async () => {
	const book = utils.book_new();
	utils.book_append_sheet(book, utils.aoa_to_sheet([["示例"]]), "表一");
	for (const extension of ["xls", "xlsx"] as const) {
		const bytes = write(book, { type: "buffer", bookType: extension });
		expect(await partnerFileType("资料." + extension, bytes)).toContain(
			extension === "xls" ? "excel" : "sheet",
		);
		await expect(
			partnerFileType("资料." + (extension === "xls" ? "doc" : "docx"), bytes),
		).rejects.toThrow();
	}
	for (const name of [
		"资料.pdf",
		"资料.png",
		"资料.doc",
		"资料.xlsx",
		"资料.exe",
	])
		await expect(
			partnerFileType(name, Buffer.from("普通文本")),
		).rejects.toThrow();
	await expect(
		partnerFileType("资料.csv", Buffer.from([0, 254, 255])),
	).rejects.toThrow();
	expect(
		await partnerFileType("资料.csv", Buffer.from("名称,用途\\n甲,乙")),
	).toBe("text/csv");
});

test("严格解码 Excel 的 GBK 和 GB18030 CSV，并对解码后的文本检查内容", async () => {
	const header = Buffer.from("c3fbb3c62cb7d6c0e00d0a", "hex");
	for (const bytes of [
		header,
		Buffer.concat([header, Buffer.from("95328236", "hex")]),
	])
		expect(await partnerFileType("资料.csv", bytes)).toBe("text/csv");
	for (const bytes of [
		Buffer.concat([header, Buffer.from([0x81])]),
		Buffer.concat([header, Buffer.from([0x0b])]),
		Buffer.concat([Buffer.from("  <html>"), header]),
	])
		await expect(partnerFileType("资料.csv", bytes)).rejects.toThrow();
});
