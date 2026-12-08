import { db } from "@crm/db";
import { activeAccessMember } from "@crm/db/access-runtime";
import {
	PDF_OCR_CONCURRENCY,
	PDF_OCR_KIND,
	PDF_OCR_MAX_PAGES,
	PDF_OCR_PAGE_TIMEOUT_MS,
	PDF_TOOL_ERROR_CODES,
	type PdfOcrRequest,
	type PdfOcrResult,
	pdfOcrInput,
	pdfOcrLines,
} from "@crm/db/pdf-tools-contracts";
import { readWorkspaceAiEnabled } from "@crm/db/settings";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { collapsing } from "./pool";
import { recognizeLocalPage, recognitionModel } from "./local-recognition";
import { layoutModel } from "./pdf-layout";
import { readPdfOcrMode } from "@crm/db/settings";
import { recognizeLines, visionModel } from "./pdf-ocr-model";
import { ocrRenderer, openOcrPages } from "./pdf-ocr-render";
import { claimDue, type LeasedTask, retireExhausted } from "./tasks";
import { workspaceAiEnabled } from "./workspace-ai";

const leaseMs = PDF_OCR_PAGE_TIMEOUT_MS * 3;

function callbackBase() {
	try {
		const url = new URL(process.env.API_URL ?? "");
		return ["http:", "https:"].includes(url.protocol) ? url.origin : null;
	} catch {
		return null;
	}
}
export async function pageRecognizer() {
	const mode = await readPdfOcrMode(db).catch(() => null);
	if (mode !== "auto" && mode !== "local" && mode !== "cloud") return null;
	if (mode !== "cloud" && (await recognitionModel()) && (await layoutModel()))
		return recognizeLocalPage;
	if (mode === "local") return null;
	return (await visionModel()) ? recognizeLines : null;
}
export async function ocrAvailable() {
	return Boolean(
		callbackBase() &&
			process.env.AGENT_BRIDGE_SECRET?.trim() &&
			(await workspaceAiEnabled()) &&
			(await pageRecognizer()) &&
			(await ocrRenderer()),
	);
}

type Pages = Awaited<ReturnType<typeof openOcrPages>>;
export async function recognizePages(
	request: PdfOcrRequest,
	pages: Pick<Pages, "render">,
	checkPage: (page: number) => Promise<void>,
	cancelled: AbortSignal,
	recognize = recognizeLines,
) {
	const results: PdfOcrResult = [];
	let chars = 0;
	for (let page = request.start; page <= request.end; page++) {
		cancelled.throwIfAborted();
		await checkPage(page);
		const timeout = AbortSignal.timeout(PDF_OCR_PAGE_TIMEOUT_MS);
		const signal = AbortSignal.any([timeout, cancelled]);
		let onAbort: () => void = () => {};
		const aborted = new Promise<never>((_, reject) => {
			onAbort = () => reject(signal.reason);
			signal.addEventListener("abort", onAbort, { once: true });
		});
		try {
			signal.throwIfAborted();
			const rendered = await Promise.race([
				pages.render(page, request.force, signal),
				aborted,
			]);
			signal.throwIfAborted();
			const output = rendered
				? await Promise.race([recognize(rendered, signal), aborted])
				: { lines: [] };
			signal.throwIfAborted();
			const parsed = pdfOcrLines.safeParse(output);
			if (
				!parsed.success ||
				(rendered &&
					parsed.data.lines.some(
						(line) =>
							line.x + line.width > rendered.width + 0.01 ||
							line.y + line.height > rendered.height + 0.01,
					))
			)
				throw new Error("OCR_INVALID_RESULT");
			chars += parsed.data.lines.reduce((n, line) => n + line.text.length, 0);
			if (chars > 500_000) throw new Error("OCR_INVALID_RESULT");
			results.push({ page, lines: parsed.data.lines });
		} catch (error) {
			if (timeout.aborted) throw new Error("OCR_TIMEOUT");
			throw error;
		} finally {
			signal.removeEventListener("abort", onAbort);
		}
	}
	return results;
}

async function runTask(task: LeasedTask) {
	const where = {
		id: task.id,
		kind: PDF_OCR_KIND,
		attempts: task.attempts,
		userId: task.userId,
		finishedAt: null,
	};
	const controller = new AbortController();
	let timer: ReturnType<typeof setInterval> | undefined;
	try {
		const recognize = await pageRecognizer();
		if (
			!task.userId ||
			!recognize ||
			!(await workspaceAiEnabled()) ||
			!callbackBase() ||
			!process.env.AGENT_BRIDGE_SECRET?.trim()
		)
			throw new Error("OCR_UNAVAILABLE");
		const row = await db.agentTask.findFirstOrThrow({
			where,
			select: { ocrRequest: true, pdfFileId: true },
		});
		const parsed = pdfOcrInput.parse(row.ocrRequest);
		const end = parsed.end;
		if (
			end === undefined ||
			end < parsed.start ||
			end - parsed.start + 1 > PDF_OCR_MAX_PAGES ||
			parsed.fileId !== row.pdfFileId
		)
			throw new Error("OCR_PAGE_LIMIT");
		const current = {
			...where,
			pdfFile: {
				is: {
					id: parsed.fileId,
					ownerId: task.userId,
					organizationId: WORKSPACE_ID,
					deletedAt: null,
					sha256: parsed.baseSha256,
				},
			},
		};
		const url =
			callbackBase() +
			"/internal/pdf-ocr/" +
			encodeURIComponent(task.id) +
			"/" +
			task.attempts;
		const headers = {
			authorization: "Bearer " + process.env.AGENT_BRIDGE_SECRET?.trim(),
		};
		const fetchApi = async (path: string, options: RequestInit) => {
			const response = await fetch(url + path, {
				redirect: "error",
				...options,
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(PDF_OCR_PAGE_TIMEOUT_MS),
				]),
			});
			if (!response.ok) {
				const body = await response.json().catch(() => null);
				throw new Error(
					PDF_TOOL_ERROR_CODES.find((code) => code === body?.code) ??
						"OCR_FAILED",
				);
			}
			return response;
		};
		let checking = false;
		timer = setInterval(async () => {
			if (checking || controller.signal.aborted) return;
			checking = true;
			try {
				if (!(await db.agentTask.count({ where: current }))) controller.abort();
			} catch {
				controller.abort();
			} finally {
				checking = false;
			}
		}, 1500);
		const response = await fetchApi("/file", { headers });
		const pages = await openOcrPages(
			new Uint8Array(await response.arrayBuffer()),
		);
		try {
			const result = await recognizePages(
				{ ...parsed, end },
				pages,
				async (page) => {
					await db.$transaction(async (tx) => {
						if (
							!(await activeAccessMember(tx as typeof db, task.userId!)) ||
							!(await readWorkspaceAiEnabled(tx))
						)
							throw new Error("SOURCE_FORBIDDEN");
						const updated = await tx.agentTask.updateMany({
							where: current,
							data: {
								ocrPage: page,
								leasedUntil: new Date(Date.now() + leaseMs),
							},
						});
						if (!updated.count) throw new Error("FILE_NOT_FOUND");
					});
				},
				controller.signal,
				(image, signal) => recognize(image, signal, task.id),
			);
			await fetchApi("/result", {
				method: "POST",
				headers: { ...headers, "content-type": "application/json" },
				body: JSON.stringify(result),
			});
		} finally {
			await pages.close();
		}
	} catch (error) {
		const reason = error instanceof Error ? error.message : "";
		const outcome =
			PDF_TOOL_ERROR_CODES.find((code) => code === reason) ?? "OCR_FAILED";
		await db.agentTask.updateMany({
			where,
			data: { finishedAt: new Date(), outcome },
		});
	} finally {
		clearInterval(timer);
		controller.abort();
	}
}

export const drainOcr = collapsing(async () => {
	if (!(await workspaceAiEnabled())) return;
	await retireExhausted("ocr");
	for (;;) {
		const tasks = await claimDue(
			PDF_OCR_CONCURRENCY,
			{ only: [PDF_OCR_KIND] },
			leaseMs,
		);
		if (!tasks.length) return;
		await Promise.all(tasks.map(runTask));
	}
});
