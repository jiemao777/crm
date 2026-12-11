import { extname } from "node:path";
import { BadRequestException } from "@nestjs/common";
import { Open } from "unzipper";
import { CFB } from "xlsx";

function decodeCsv(bytes: Buffer) {
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder("gb18030", { fatal: true }).decode(bytes);
	}
}

export async function partnerFileType(name: string, bytes: Buffer) {
	const ext = extname(name).toLowerCase();
	const head = bytes.subarray(0, 16).toString("hex");
	if (
		ext === ".pdf" &&
		bytes.subarray(0, 5).toString() === "%PDF-" &&
		bytes.subarray(-1024).includes(Buffer.from("%%EOF"))
	)
		return "application/pdf";
	if (ext === ".png" && head.startsWith("89504e470d0a1a0a0000000d49484452"))
		return "image/png";
	if (
		[".jpg", ".jpeg"].includes(ext) &&
		head.startsWith("ffd8ff") &&
		bytes.subarray(-2).toString("hex") === "ffd9"
	)
		return "image/jpeg";
	if (
		ext === ".webp" &&
		bytes.toString("ascii", 0, 4) === "RIFF" &&
		bytes.toString("ascii", 8, 12) === "WEBP"
	)
		return "image/webp";
	if (
		ext === ".gif" &&
		["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6))
	)
		return "image/gif";
	try {
		if ([".docx", ".xlsx"].includes(ext) && head.startsWith("504b0304")) {
			const archive = await Open.buffer(bytes);
			const paths = new Set(archive.files.map((f) => f.path));
			if (
				paths.has("[Content_Types].xml") &&
				paths.has(ext === ".docx" ? "word/document.xml" : "xl/workbook.xml")
			)
				return ext === ".docx"
					? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
					: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
		}
		if ([".doc", ".xls"].includes(ext) && head.startsWith("d0cf11e0a1b11ae1")) {
			const archive = CFB.read(bytes, { type: "buffer" });
			if (
				archive.FileIndex.some(
					(f: { type: number; name: string }) =>
						f.type === 2 &&
						(ext === ".doc"
							? f.name === "WordDocument"
							: ["Workbook", "Book"].includes(f.name)),
				)
			)
				return ext === ".doc"
					? "application/msword"
					: "application/vnd.ms-excel";
		}
		if (ext === ".csv") {
			const csv = decodeCsv(bytes);
			if (
				csv.trim() &&
				!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(csv) &&
				!/^\s*</.test(csv)
			)
				return "text/csv";
		}
	} catch {
		throw new BadRequestException("无法读取附件内容，请检查文件格式");
	}
	throw new BadRequestException("文件扩展名与实际文件格式不符，或格式不受支持");
}
