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
import { basename, extname, isAbsolute, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { PDFDocument } from "pdf-lib";
import { Phase3EngineError } from "./export-images";

const environment = process.env;
const OOXML = new Set([".docx", ".xlsx", ".pptx"]);
const OLE2 = new Set([".doc", ".xls", ".ppt"]);

function env(name: string) {
	return environment[name]?.trim();
}

function executable() {
	const value =
		env("PDF_OFFICE_CONVERTER_PATH") ||
		env("ORDER_DOCUMENT_PDF_CONVERTER_PATH");
	if (!value || !isAbsolute(value)) return undefined;
	return value;
}

async function usable(binary: string) {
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

function stopProcess(child: ChildProcess) {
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

function run(binary: string, args: string[], timeout: number, cwd?: string) {
	return new Promise<{
		code: number | null;
		timedOut: boolean;
		error: boolean;
		stdout: string;
	}>((resolveRun) => {
		let child: ChildProcess;
		try {
			child = spawn(binary, args, {
				cwd,
				windowsHide: true,
				detached: process.platform !== "win32",
				stdio: ["ignore", "pipe", "ignore"],
				shell: false,
			});
		} catch {
			resolveRun({
				code: null,
				timedOut: false,
				error: true,
				stdout: "",
			});
			return;
		}
		let stdout = "";
		let timedOut = false;
		let settled = false;
		const finish = (code: number | null) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolveRun({ code, timedOut, error: false, stdout });
		};
		const timer = setTimeout(() => {
			timedOut = true;
			stopProcess(child);
		}, timeout);
		child.stdout?.on("data", (chunk: Buffer) => {
			if (stdout.length < 4096)
				stdout += chunk.toString("utf8").slice(0, 4096 - stdout.length);
		});
		child.once("error", () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolveRun({
				code: null,
				timedOut,
				error: true,
				stdout,
			});
		});
		child.once("close", (code) => finish(code));
	});
}

let versionProbe:
	| { key: string; expiresAt: number; result: Promise<boolean> }
	| undefined;

export async function officeConverterAvailable() {
	const binary = executable();
	if (!binary || !(await usable(binary))) return false;
	try {
		const info = await stat(binary);
		const key = JSON.stringify([binary, info.size, info.mtimeMs]);
		if (versionProbe?.key === key && versionProbe.expiresAt > Date.now())
			return versionProbe.result;
		const result = run(binary, ["--headless", "--version"], 5000).then(
			(response) =>
				!response.error &&
				!response.timedOut &&
				response.code === 0 &&
				/LibreOffice\s+\d+\.\d+(?:\.\d+)*/im.test(response.stdout),
		);
		versionProbe = { key, expiresAt: Date.now() + 60000, result };
		return await result;
	} catch {
		return false;
	}
}

function validateOfficeFile(bytes: Uint8Array, filename: string) {
	const extension = extname(filename).toLowerCase();
	const ooxml = OOXML.has(extension);
	if (!ooxml && !OLE2.has(extension))
		throw new Phase3EngineError(
			"UNSUPPORTED_OFFICE_FORMAT",
			"仅支持 Word、Excel 或 PowerPoint 文件",
		);
	if (!bytes.length || bytes.length > 64 * 1024 * 1024)
		throw new Phase3EngineError("OFFICE_FILE_INVALID", "Office 文件大小无效");
	const signature = ooxml ? [0x50, 0x4b, 0x03, 0x04] : [0xd0, 0xcf, 0x11, 0xe0];
	if (!signature.every((value, index) => bytes[index] === value))
		throw new Phase3EngineError(
			"OFFICE_FILE_INVALID",
			"Office 文件格式与扩展名不匹配",
		);
	return extension;
}

async function validPdf(content: Buffer) {
	if (
		content.length < 10 ||
		content.length > 256 * 1024 * 1024 ||
		!content.subarray(0, 8).toString("latin1").startsWith("%PDF-") ||
		!content.subarray(-1024).includes(Buffer.from("%%EOF"))
	)
		return false;
	try {
		const document = await PDFDocument.load(content, {
			ignoreEncryption: false,
			throwOnInvalidObject: true,
			updateMetadata: false,
		});
		const pages = document.getPages();
		if (!pages.length || pages.length > 10000) return false;
		for (const page of pages) {
			const { width, height } = page.getSize();
			if (
				!Number.isFinite(width) ||
				!Number.isFinite(height) ||
				width <= 0 ||
				height <= 0
			)
				return false;
		}
		return true;
	} catch {
		return false;
	}
}

async function removeDirectory(directory: string) {
	const target = resolve(directory);
	if (
		!target.startsWith(`${resolve(tmpdir())}${sep}`) ||
		!basename(target).startsWith("crm-pdf-office-")
	)
		throw new Phase3EngineError("OFFICE_CONVERSION_FAILED", "临时目录无效");
	await rm(target, { recursive: true, force: true });
}

export async function convertOfficeToPdf(bytes: Uint8Array, filename: string) {
	if (!(await officeConverterAvailable()))
		throw new Phase3EngineError(
			"OFFICE_CONVERTER_UNAVAILABLE",
			"Office 转换器不可用",
		);
	const binary = executable();
	if (!binary)
		throw new Phase3EngineError(
			"OFFICE_CONVERTER_UNAVAILABLE",
			"Office 转换器不可用",
		);
	const extension = validateOfficeFile(bytes, filename);
	const directory = await mkdtemp(join(tmpdir(), "crm-pdf-office-"));
	try {
		const input = join(directory, `input${extension}`);
		await writeFile(input, bytes, { flag: "wx", mode: 0o600 });
		const response = await run(
			binary,
			[
				`-env:UserInstallation=${pathToFileURL(join(directory, "profile")).href}`,
				"--headless",
				"--nologo",
				"--nodefault",
				"--norestore",
				"--convert-to",
				"pdf",
				"--outdir",
				directory,
				input,
			],
			120000,
			directory,
		);
		if (response.timedOut)
			throw new Phase3EngineError(
				"OFFICE_CONVERSION_FAILED",
				"Office 转换超时",
			);
		if (response.error || response.code !== 0)
			throw new Phase3EngineError(
				"OFFICE_CONVERSION_FAILED",
				"Office 转换失败",
			);
		const output = join(directory, "input.pdf");
		let content: Buffer;
		try {
			content = await readFile(output);
		} catch {
			throw new Phase3EngineError(
				"OFFICE_CONVERSION_FAILED",
				"Office 转换未生成 PDF",
			);
		}
		if (!(await validPdf(content)))
			throw new Phase3EngineError(
				"OFFICE_CONVERSION_FAILED",
				"Office 转换输出无效",
			);
		return Uint8Array.from(content);
	} finally {
		await removeDirectory(directory);
	}
}
