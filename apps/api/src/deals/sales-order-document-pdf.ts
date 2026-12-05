import { type ChildProcess, spawn } from "node:child_process";
import { constants } from "node:fs";
import {
	access,
	mkdtemp,
	readFile,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
	BadRequestException,
	ServiceUnavailableException,
} from "@nestjs/common";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";

export async function validateSalesOrderDocumentPdf(content: Buffer) {
	if (
		content.length < 10 ||
		content.length > 64 * 1024 * 1024 ||
		!content.subarray(0, 8).toString("ascii").startsWith("%PDF-") ||
		!content.subarray(-1024).includes(Buffer.from("%%EOF"))
	)
		throw new Error("Invalid PDF conversion output");
	const document = await PDFDocument.load(content, {
		ignoreEncryption: false,
		throwOnInvalidObject: true,
		updateMetadata: false,
	});
	const pages = document.getPages();
	if (!pages.length || pages.length > 10000)
		throw new Error("Invalid PDF page count");
	for (const page of pages) {
		const { width, height } = page.getSize();
		if (
			!Number.isFinite(width) ||
			!Number.isFinite(height) ||
			width <= 0 ||
			height <= 0
		)
			throw new Error("Invalid PDF page size");
	}
}

export async function salesOrderPdfConverterAvailable() {
	const binary = process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH?.trim();
	if (!binary || !isAbsolute(binary)) return false;
	try {
		await access(
			binary,
			process.platform === "win32" ? constants.F_OK : constants.X_OK,
		);
		return (await stat(binary)).isFile();
	} catch {
		return false;
	}
}

function stopConverterProcess(child: ChildProcess) {
	if (!child.pid) return;
	if (process.platform === "win32") {
		const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
			windowsHide: true,
			stdio: "ignore",
			shell: false,
		});
		killer.once("error", () => child.kill("SIGKILL"));
		killer.once("close", (code) => {
			if (code !== 0) child.kill("SIGKILL");
		});
	} else {
		try {
			process.kill(-child.pid, "SIGKILL");
		} catch {
			child.kill("SIGKILL");
		}
	}
}

let versionProbe:
	| { key: string; expiresAt: number; result: Promise<boolean> }
	| undefined;

export async function salesOrderPdfConversionReady() {
	if (!(await salesOrderPdfConverterAvailable())) return false;
	const binary = process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH?.trim();
	if (!binary) return false;
	try {
		const info = await stat(binary);
		const key = JSON.stringify([binary, info.size, info.mtimeMs]);
		if (versionProbe?.key === key && versionProbe.expiresAt > Date.now())
			return versionProbe.result;
		const result = new Promise<boolean>((resolve) => {
			const child = spawn(binary, ["--headless", "--version"], {
				windowsHide: true,
				detached: process.platform !== "win32",
				stdio: ["ignore", "pipe", "ignore"],
				shell: false,
			});
			let output = "";
			let timedOut = false;
			const timer = setTimeout(() => {
				timedOut = true;
				stopConverterProcess(child);
			}, 5000);
			child.stdout?.on("data", (chunk: Buffer) => {
				if (output.length < 4096)
					output += chunk.toString("utf8").slice(0, 4096 - output.length);
			});
			child.once("error", () => {
				clearTimeout(timer);
				resolve(false);
			});
			child.once("close", (code) => {
				clearTimeout(timer);
				resolve(
					!timedOut &&
						code === 0 &&
						/^LibreOffice\s+\d+\.\d+(?:\.\d+)*/im.test(output),
				);
			});
		});
		versionProbe = { key, expiresAt: Date.now() + 60000, result };
		return await result;
	} catch {
		return false;
	}
}

async function convert(binary: string, args: string[], cwd: string) {
	await new Promise<void>((resolve, reject) => {
		const child = spawn(binary, args, {
			cwd,
			windowsHide: true,
			detached: process.platform !== "win32",
			stdio: "ignore",
			shell: false,
		});
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			stopConverterProcess(child);
		}, 60000);
		child.once("error", (error) => {
			clearTimeout(timer);
			reject(error);
		});
		child.once("close", (code) => {
			clearTimeout(timer);
			if (code === 0 && !timedOut) resolve();
			else
				reject(
					new Error(
						timedOut ? "PDF conversion timed out" : "PDF conversion failed",
					),
				);
		});
	});
}

async function removePdfDirectory(directory: string) {
	const target = resolve(directory);
	if (
		!target.startsWith(`${resolve(tmpdir())}${sep}`) ||
		!basename(target).startsWith("crm-order-pdf-")
	)
		throw new Error("Unexpected PDF temporary directory");
	await rm(target, { recursive: true, force: true });
}

export async function convertSalesOrderDocumentPdf(bytes: Buffer) {
	if (!(await salesOrderPdfConverterAvailable()))
		throw new ServiceUnavailableException("PDF 转换器尚未配置或不可用");
	const binary = process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH?.trim();
	if (!binary) throw new ServiceUnavailableException("PDF 转换器不可用");
	if (!bytes.length || bytes.length > 64 * 1024 * 1024)
		throw new ServiceUnavailableException("Excel 文件大小不适合转换");
	const packageEntries = await JSZip.loadAsync(bytes).catch(() => {
		throw new BadRequestException("Excel 文件格式无效");
	});
	if (
		Object.keys(packageEntries.files).some((path) =>
			/^xl\/externalLinks\//.test(path),
		)
	)
		throw new BadRequestException(
			"含外部工作簿链接的单据暂不支持PDF转换，请导出Excel",
		);
	const directory = await mkdtemp(join(tmpdir(), "crm-order-pdf-"));
	try {
		const input = join(directory, "input.xlsx");
		await writeFile(input, bytes, { flag: "wx", mode: 0o600 });
		await convert(
			binary,
			[
				`-env:UserInstallation=${pathToFileURL(join(directory, "profile")).href}`,
				"--headless",
				"--nologo",
				"--nodefault",
				"--norestore",
				"--convert-to",
				"pdf:calc_pdf_Export",
				"--outdir",
				directory,
				input,
			],
			directory,
		);
		const output = join(directory, "input.pdf");
		const info = await stat(output);
		if (!info.isFile() || info.size < 10 || info.size > 64 * 1024 * 1024)
			throw new Error("Invalid PDF conversion output");
		const content = await readFile(output);
		await validateSalesOrderDocumentPdf(content);
		return content;
	} catch {
		throw new ServiceUnavailableException(
			"PDF 转换失败，请检查转换器或稍后重试",
		);
	} finally {
		await removePdfDirectory(directory);
	}
}
