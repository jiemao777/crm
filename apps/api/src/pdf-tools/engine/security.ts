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
import { Phase3EngineError } from "./export-images";

const environment = process.env;

function env(name: string) {
	return environment[name]?.trim();
}

function executable() {
	const value = env("PDF_QPDF_PATH");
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

type RunResult = {
	code: number | null;
	timedOut: boolean;
	stdout: string;
	stderr: string;
	error?: boolean;
};

function run(
	binary: string,
	args: string[],
	timeout: number,
): Promise<RunResult> {
	return new Promise((resolveRun) => {
		let child: ChildProcess;
		try {
			child = spawn(binary, args, {
				windowsHide: true,
				detached: process.platform !== "win32",
				stdio: ["ignore", "pipe", "pipe"],
				shell: false,
			});
		} catch {
			resolveRun({
				code: null,
				timedOut: false,
				stdout: "",
				stderr: "",
				error: true,
			});
			return;
		}
		let stdout = "";
		let stderr = "";
		let timedOut = false;
		let settled = false;
		const finish = (result: RunResult) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolveRun(result);
		};
		const timer = setTimeout(() => {
			timedOut = true;
			stopProcess(child);
		}, timeout);
		child.stdout?.on("data", (chunk: Buffer) => {
			if (stdout.length < 8192)
				stdout += chunk.toString("utf8").slice(0, 8192 - stdout.length);
		});
		child.stderr?.on("data", (chunk: Buffer) => {
			if (stderr.length < 8192)
				stderr += chunk.toString("utf8").slice(0, 8192 - stderr.length);
		});
		child.once("error", () =>
			finish({
				code: null,
				timedOut,
				stdout,
				stderr,
				error: true,
			}),
		);
		child.once("close", (code) =>
			finish({
				code,
				timedOut,
				stdout,
				stderr,
			}),
		);
	});
}

let versionProbe:
	| { key: string; expiresAt: number; result: Promise<boolean> }
	| undefined;

export async function qpdfAvailable() {
	const binary = executable();
	if (!binary || !(await usable(binary))) return false;
	try {
		const info = await stat(binary);
		const key = JSON.stringify([binary, info.size, info.mtimeMs]);
		if (versionProbe?.key === key && versionProbe.expiresAt > Date.now())
			return versionProbe.result;
		const result = run(binary, ["--version"], 5000).then(
			(response) =>
				!response.error &&
				!response.timedOut &&
				response.code === 0 &&
				/qpdf version\s+\d+\.\d+/i.test(response.stdout),
		);
		versionProbe = { key, expiresAt: Date.now() + 60000, result };
		return await result;
	} catch {
		return false;
	}
}

async function removeDirectory(directory: string) {
	const target = resolve(directory);
	if (
		!target.startsWith(`${resolve(tmpdir())}${sep}`) ||
		!basename(target).startsWith("crm-pdf-qpdf-")
	)
		throw new Phase3EngineError("QPDF_FAILED", "临时目录无效");
	await rm(target, { recursive: true, force: true });
}

async function invoke(args: string[], bytes: Uint8Array, decrypt: boolean) {
	const binary = executable();
	if (!binary || !(await qpdfAvailable()))
		throw new Phase3EngineError("QPDF_UNAVAILABLE", "qpdf 不可用");
	const directory = await mkdtemp(join(tmpdir(), "crm-pdf-qpdf-"));
	try {
		const input = join(directory, "input.pdf");
		const output = join(directory, "output.pdf");
		await writeFile(input, bytes, { flag: "wx", mode: 0o600 });
		const response = await run(binary, [...args, "--", input, output], 60000);
		if (response.timedOut)
			throw new Phase3EngineError("QPDF_TIMEOUT", "qpdf 处理超时");
		if (response.error || (response.code !== 0 && response.code !== 3)) {
			if (decrypt && /password/i.test(response.stderr))
				throw new Phase3EngineError("PDF_WRONG_PASSWORD", "PDF 密码错误");
			throw new Phase3EngineError("QPDF_FAILED", "qpdf 处理失败");
		}
		const info = await stat(output).catch(() => undefined);
		if (!info?.isFile() || info.size < 8)
			throw new Phase3EngineError("QPDF_FAILED", "qpdf 输出文件无效");
		const content = await readFile(output).catch(() => undefined);
		if (content?.subarray(0, 5).toString("latin1") !== "%PDF-")
			throw new Phase3EngineError("QPDF_FAILED", "qpdf 输出文件无效");
		return Uint8Array.from(content);
	} finally {
		await removeDirectory(directory);
	}
}

export type PdfEncryptionOptions = {
	userPassword?: string;
	ownerPassword: string;
	allowPrint?: boolean;
	allowCopy?: boolean;
	allowModify?: boolean;
};

export async function encryptPdf(
	bytes: Uint8Array,
	options: PdfEncryptionOptions,
) {
	const user = options.userPassword ?? "";
	const owner = options.ownerPassword;
	const args = ["--encrypt"];
	if (user.startsWith("-") || owner.startsWith("-"))
		args.push(
			`--user-password=${user}`,
			`--owner-password=${owner}`,
			"--bits=256",
		);
	else args.push(user, owner, "256");
	if (!owner) args.push("--allow-insecure");
	args.push(
		`--print=${(options.allowPrint ?? true) ? "full" : "none"}`,
		`--modify=${(options.allowModify ?? true) ? "all" : "none"}`,
		`--extract=${(options.allowCopy ?? true) ? "y" : "n"}`,
	);
	return invoke(args, bytes, false);
}

export type PdfDecryptionOptions = {
	password?: string;
};

export async function decryptPdf(
	bytes: Uint8Array,
	options: PdfDecryptionOptions = {},
) {
	const args = ["--decrypt"];
	const password = options.password ?? "";
	if (password) args.push(`--password=${password}`);
	return invoke(args, bytes, true);
}
