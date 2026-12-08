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
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { PdfToolError } from "./errors";
import { Phase3EngineError } from "./export-images";
import { openPdf } from "./inspect";

const environment = process.env;
const scriptCandidates = [
	fileURLToPath(new URL("./scripts/pdf_to_docx.py", import.meta.url)),
	fileURLToPath(
		new URL("../src/pdf-tools/engine/scripts/pdf_to_docx.py", import.meta.url),
	),
	join(process.cwd(), "apps/api/src/pdf-tools/engine/scripts/pdf_to_docx.py"),
];

async function converterScript() {
	for (const candidate of scriptCandidates) {
		try {
			if ((await stat(candidate)).isFile()) return candidate;
		} catch {}
	}
	throw new Phase3EngineError(
		"PDF_TO_DOCX_UNAVAILABLE",
		"PDF 转 Word 脚本不可用",
	);
}

function env(name: string) {
	return environment[name]?.trim();
}

function executable() {
	const value = env("PDF_DOCX_CONVERTER_PYTHON_PATH");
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
	}>((resolveRun) => {
		let child: ChildProcess;
		try {
			child = spawn(binary, args, {
				cwd,
				windowsHide: true,
				detached: process.platform !== "win32",
				stdio: "ignore",
				shell: false,
			});
		} catch {
			resolveRun({ code: null, timedOut: false, error: true });
			return;
		}
		let timedOut = false;
		let settled = false;
		const finish = (code: number | null) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolveRun({ code, timedOut, error: false });
		};
		const timer = setTimeout(() => {
			timedOut = true;
			stopProcess(child);
		}, timeout);
		child.once("error", () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolveRun({ code: null, timedOut, error: true });
		});
		child.once("close", (code) => finish(code));
	});
}

let probe:
	| { key: string; expiresAt: number; result: Promise<boolean> }
	| undefined;

export async function pdfToDocxAvailable() {
	const binary = executable();
	if (!binary || !(await usable(binary))) return false;
	try {
		const info = await stat(binary);
		const key = JSON.stringify([binary, info.size, info.mtimeMs]);
		if (probe?.key === key && probe.expiresAt > Date.now()) return probe.result;
		const result = run(binary, ["-c", "import pdf2docx"], 10000).then(
			(response) =>
				!response.error && !response.timedOut && response.code === 0,
		);
		probe = { key, expiresAt: Date.now() + 60000, result };
		return await result;
	} catch {
		return false;
	}
}

function validateOptions(pageCount: number, options: PdfToDocxOptions) {
	const start = options.startPage;
	const end = options.endPage;
	if (
		start !== undefined &&
		(!Number.isInteger(start) || start < 1 || start > pageCount)
	)
		throw new Phase3EngineError("INVALID_OPTIONS", "起始页码超出范围");
	if (
		end !== undefined &&
		(!Number.isInteger(end) || end < 1 || end > pageCount)
	)
		throw new Phase3EngineError("INVALID_OPTIONS", "结束页码超出范围");
	if (start !== undefined && end !== undefined && start > end)
		throw new Phase3EngineError("INVALID_OPTIONS", "起始页码不能晚于结束页码");
}

async function removeDirectory(directory: string) {
	const target = resolve(directory);
	if (
		!target.startsWith(`${resolve(tmpdir())}${sep}`) ||
		!basename(target).startsWith("crm-pdf-docx-")
	)
		throw new Phase3EngineError("PDF_TO_DOCX_FAILED", "临时目录无效");
	await rm(target, { recursive: true, force: true });
}

async function validDocx(content: Buffer) {
	if (
		content.length < 4 ||
		content.length > 256 * 1024 * 1024 ||
		content[0] !== 0x50 ||
		content[1] !== 0x4b ||
		content[2] !== 0x03 ||
		content[3] !== 0x04
	)
		return false;
	try {
		const zip = await JSZip.loadAsync(content);
		const document = zip.file("word/document.xml");
		return !!document && !document.dir;
	} catch {
		return false;
	}
}

export type PdfToDocxOptions = {
	startPage?: number;
	endPage?: number;
};

export async function convertPdfToDocx(
	bytes: Uint8Array,
	options: PdfToDocxOptions = {},
) {
	if (!(await pdfToDocxAvailable()))
		throw new Phase3EngineError(
			"PDF_TO_DOCX_UNAVAILABLE",
			"PDF 转 Word 转换器不可用",
		);
	const binary = executable();
	if (!binary)
		throw new Phase3EngineError(
			"PDF_TO_DOCX_UNAVAILABLE",
			"PDF 转 Word 转换器不可用",
		);
	let pageCount: number;
	try {
		pageCount = (await openPdf(bytes)).inspection.pageCount;
	} catch (error) {
		if (error instanceof PdfToolError)
			throw new Phase3EngineError(
				error.code === "PDF_ENCRYPTED" ? "PDF_ENCRYPTED" : "PDF_DAMAGED",
				error.code === "PDF_ENCRYPTED" ? "PDF 文件已加密" : "无法读取 PDF 文件",
			);
		throw new Phase3EngineError("PDF_DAMAGED", "无法读取 PDF 文件");
	}
	validateOptions(pageCount, options);
	const script = await converterScript();
	const directory = await mkdtemp(join(tmpdir(), "crm-pdf-docx-"));
	try {
		const input = join(directory, "input.pdf");
		const output = join(directory, "output.docx");
		await writeFile(input, bytes, { flag: "wx", mode: 0o600 });
		const args = [script, "--input", input, "--output", output];
		if (options.startPage !== undefined)
			args.push("--start-page", String(options.startPage));
		if (options.endPage !== undefined)
			args.push("--end-page", String(options.endPage));
		const response = await run(binary, args, 180000, directory);
		if (response.timedOut)
			throw new Phase3EngineError("PDF_TO_DOCX_FAILED", "PDF 转 Word 超时");
		if (response.error || response.code !== 0)
			throw new Phase3EngineError("PDF_TO_DOCX_FAILED", "PDF 转 Word 失败");
		let content: Buffer;
		try {
			content = await readFile(output);
		} catch {
			throw new Phase3EngineError(
				"PDF_TO_DOCX_FAILED",
				"PDF 转 Word 未生成文件",
			);
		}
		if (!(await validDocx(content)))
			throw new Phase3EngineError("PDF_TO_DOCX_FAILED", "PDF 转 Word 输出无效");
		return Uint8Array.from(content);
	} finally {
		await removeDirectory(directory);
	}
}
