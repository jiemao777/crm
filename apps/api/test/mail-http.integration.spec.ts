import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { startMailBrowser } from "./support/mail-browser";
import { startMailNext } from "./support/mail-next-fixture";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

let child: ChildProcess;
let stopped: Promise<number | null>;
let next: Awaited<ReturnType<typeof startMailNext>> | undefined;
let apiUrl: string;
const nextRoot = process.env.MAIL_E2E_NEXT_DIR;
const secret = `http-fixture-${randomBytes(32).toString("hex")}`;
let output = "",
	errors = "";
let fixture: {
	url: string;
	slug?: string;
	token: string;
	actors: string[];
	sessions: Array<{ cookieName: string; cookieValue: string }>;
};
const script = new URL(
	"./fixtures/mail-http-worker.ts",
	import.meta.url,
).pathname.replace(/^\/([A-Z]:)/, "$1");
beforeAll(async () => {
	requireOwnedMailDatabase();
	child = spawn(process.execPath, [script], {
		stdio: ["pipe", "pipe", "pipe"],
		env: {
			...process.env,
			MAIL_SENDING_ENABLED: "true",
			MAIL_SEND_QUEUE_ENABLED: "false",
			AGENT_URL: "http://127.0.0.1:1",
			BETTER_AUTH_SECRET: secret,
			ALLOWED_SIGN_IN: "example.test",
			CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
		},
	});
	child.stdout?.on("data", (data) => {
		output += String(data);
	});
	child.stderr?.on("data", (data) => {
		errors += String(data);
	});
	stopped = new Promise((resolve) => child.once("exit", resolve));
	for (let i = 0; i < 500; i++) {
		const line = output
			.split("\n")
			.find((line) => line.startsWith('{"event":"ready"'));
		if (line) {
			fixture = JSON.parse(line);
			apiUrl = fixture.url;
			if (nextRoot) {
				next = await startMailNext(nextRoot, apiUrl, secret, cookie());
				fixture.url = next.url;
			}
			return;
		}
		if (child.exitCode !== null)
			throw new Error(`HTTP fixture exited: ${errors.slice(-2000)}`);
		await Bun.sleep(40);
	}
	throw new Error(`HTTP fixture startup timeout: ${errors.slice(-2000)}`);
}, 150000);
afterAll(async () => {
	await next?.stop();
	if (!child) return;
	child.stdin?.write("stop\n");
	const result = await Promise.race([
		stopped.then(() => true),
		Bun.sleep(10000).then(() => false),
	]);
	if (!result) {
		child.kill("SIGKILL");
		throw new Error("HTTP fixture failed to cleanly stop");
	}
});
function cookie(actor = 0) {
	const session = fixture.sessions[actor];
	if (!session) throw new Error("Missing test session");
	return `${session.cookieName}=${session.cookieValue}`;
}
async function rpc<T>(
	name: string,
	input?: object,
	mutation = false,
	actor = 0,
): Promise<{ status: number; data: T; error: string | undefined }> {
	const url = `${fixture.url}/api/trpc/google.${name}${!mutation && input ? `?input=${encodeURIComponent(JSON.stringify(input))}` : ""}`;
	const response = await fetch(url, {
		method: mutation ? "POST" : "GET",
		headers: { cookie: cookie(actor), "content-type": "application/json" },
		...(mutation ? { body: JSON.stringify(input) } : {}),
	});
	const result = (await response.json()) as {
		result?: { data: T };
		error?: { message: string };
	};
	return {
		status: response.status,
		data: result.result?.data as T,
		error: result.error?.message,
	};
}
async function count() {
	return (
		(await (
			await fetch(`${apiUrl}/fixture/probe`, {
				headers: { "x-fixture-token": fixture.token },
			})
		).json()) as { smtpCalls: number }
	).smtpCalls;
}
type Draft = {
	id: string;
	contentVersion: string;
	attachments: Array<{ id: string }>;
};

describe("authenticated full Nest mail HTTP chain", () => {
	it.skipIf(!nextRoot)(
		"serves the actual authenticated Next mailbox route alongside the API proxy",
		async () => {
			const workspace = (await (
				await fetch(`${fixture.url}/api/trpc/workspace.get`, {
					headers: { cookie: cookie() },
				})
			).json()) as { result: { data: { slug: string } } };
			fixture.slug = workspace.result.data.slug;
			const response = await fetch(
				`${fixture.url}/${encodeURIComponent(workspace.result.data.slug)}/mail`,
				{
					headers: { cookie: cookie() + "; crm-language=en" },
					redirect: "manual",
					signal: AbortSignal.timeout(90000),
				},
			);
			if (response.status >= 300 && response.status < 400)
				throw new Error(
					`Fixture mailbox redirect: ${response.headers.get("location")}`,
				);
			expect(response.status).toBe(200);
			const html = await response.text();
			expect(response.headers.get("content-type")).toContain("text/html");
			expect(html).toMatch(/<title>Mailbox(?: · [^<]+)?<\/title>/);
		},
		100000,
	);
	it("uploads actual 20 MiB, sends and archives through production services, then downloads identical bytes privately", async () => {
		const saved = await rpc<Draft>(
			"saveDraft",
			{
				to: [{ email: "buyer@example.test" }],
				cc: [],
				bcc: [{ email: "blind@example.test" }],
				subject: "HTTP binary fixture",
				body: "HTTP fixture body",
			},
			true,
		);
		expect(saved.status).toBe(200);
		const draft = saved.data;
		const content = Buffer.alloc(10 * 1024 * 1024);
		for (let i = 0; i < content.length; i++) content[i] = i % 251;
		const files: string[] = [];
		for (const filename of ["first.bin", "报价附件.bin"]) {
			const uploaded = await rpc<{ id: string }>(
				"addDraftAttachment",
				{
					draftId: draft.id,
					filename,
					mimeType: "application/octet-stream",
					contentBase64: content.toString("base64"),
				},
				true,
			);
			expect(uploaded.status).toBe(200);
			files.push(uploaded.data.id);
		}
		const overflow = await rpc(
			"addDraftAttachment",
			{ draftId: draft.id, filename: "overflow.bin", contentBase64: "YQ==" },
			true,
		);
		expect(overflow.status).toBe(400);
		const changedSender = await rpc(
			"sendDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				expectedAttachmentIds: files,
				expectedSender: "old@example.test",
			},
			true,
		);
		if (changedSender.status !== 409)
			throw new Error(
				`Sender conflict check failed: ${changedSender.status} ${changedSender.error ?? "No error detail"}`,
			);
		expect(changedSender.status).toBe(409);
		expect(await count()).toBe(0);
		const sent = await rpc<{ threadId: string }>(
			"sendDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				expectedAttachmentIds: files,
				expectedSender: "sender@example.test",
			},
			true,
		);
		expect(sent.status).toBe(200);
		expect(await count()).toBe(1);
		const history = await rpc<{
			items: Array<{ id: string; archivedAt: string | null }>;
		}>("sendHistory", {});
		const attempt = history.data.items[0];
		if (!attempt) throw new Error("Missing HTTP attempt");
		expect(attempt.archivedAt).not.toBeNull();
		const snapshot = await rpc<{
			attachments: Array<{ id: string; filename: string; size: number }>;
		}>("sendAttempt", { attemptId: attempt.id });
		expect(snapshot.data.attachments).toHaveLength(2);
		for (const file of snapshot.data.attachments) {
			expect(file.size).toBe(content.length);
			const url = `${fixture.url}/api/mail/attachments/attempt/${attempt.id}/${file.id}`;
			const downloaded = await fetch(url, { headers: { cookie: cookie() } });
			expect(downloaded.status).toBe(200);
			expect(downloaded.headers.get("cache-control")).toContain("no-store");
			expect(Buffer.from(await downloaded.arrayBuffer()).equals(content)).toBe(
				true,
			);
			expect(
				(await fetch(url, { headers: { cookie: cookie(1) } })).status,
			).toBe(404);
			expect([401, 403]).toContain((await fetch(url)).status);
		}
		const thread = await rpc<{
			messages: Array<{ attachments: Array<{ id: string }> }>;
		}>("thread", { threadId: sent.data.threadId });
		expect(thread.status).toBe(200);
		const archivedFiles = thread.data.messages.flatMap(
			(message) => message.attachments,
		);
		expect(archivedFiles).toHaveLength(2);
		for (const file of archivedFiles) {
			const response = await fetch(
				`${fixture.url}/api/mail/attachments/${file.id}`,
				{ headers: { cookie: cookie() } },
			);
			expect(response.status).toBe(200);
			expect(Buffer.from(await response.arrayBuffer()).equals(content)).toBe(
				true,
			);
		}
		await rpc(
			"sendDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				expectedAttachmentIds: files,
				expectedSender: "sender@example.test",
			},
			true,
		);
		expect(await count()).toBe(1);
	}, 60000);

	it("refuses a stale window save or send without overwriting the latest body", async () => {
		const saved = await rpc<Draft>(
			"saveDraft",
			{
				to: [{ email: "buyer@example.test" }],
				cc: [],
				bcc: [],
				subject: "HTTP concurrent fixture",
				body: "Original",
			},
			true,
		);
		expect(saved.status).toBe(200);
		const draft = saved.data;
		const first = await rpc<Draft>(
			"saveDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				to: [{ email: "buyer@example.test" }],
				cc: [],
				bcc: [],
				subject: "HTTP concurrent fixture",
				body: "Window A",
			},
			true,
		);
		expect(first.status).toBe(200);
		const stale = await rpc(
			"saveDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				to: [{ email: "buyer@example.test" }],
				cc: [],
				bcc: [],
				subject: "HTTP concurrent fixture",
				body: "Window B",
			},
			true,
		);
		expect(stale.status).toBe(409);
		const calls = await count();
		const staleSend = await rpc(
			"sendDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				expectedAttachmentIds: [],
				expectedSender: "sender@example.test",
			},
			true,
		);
		expect(staleSend.status).toBe(409);
		expect(await count()).toBe(calls);
		const current = await rpc<{ body: string; status: string }>("draft", {
			draftId: draft.id,
		});
		expect(current.data.body).toBe("Window A");
		expect(current.data.status).toBe("DRAFT");
	}, 30000);

	it("preserves unknown lock and enforces owner-only recovery through real session middleware", async () => {
		const saved = await rpc<Draft>(
			"saveDraft",
			{
				to: [{ email: "buyer@example.test" }],
				cc: [],
				bcc: [],
				subject: "HTTP unknown fixture",
				body: "Unknown fixture",
			},
			true,
		);
		expect(saved.status).toBe(200);
		const draft = saved.data;
		const sent = await rpc(
			"sendDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				expectedAttachmentIds: [],
				expectedSender: "sender@example.test",
			},
			true,
		);
		expect(sent.status).toBe(409);
		const attempts =
			await rpc<Array<{ id: string; version: number; outcome: string }>>(
				"sendAttempts",
			);
		const attempt = attempts.data.find((item) => item.outcome === "UNKNOWN");
		if (!attempt) throw new Error("Missing unknown attempt");
		expect(
			(await rpc("sendAttempt", { attemptId: attempt.id }, false, 1)).status,
		).toBe(404);
		expect(
			(
				await rpc(
					"recoverSend",
					{
						attemptId: attempt.id,
						version: attempt.version,
						action: "release",
						acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
					},
					true,
					1,
				)
			).status,
		).toBe(404);
		expect(
			(
				await rpc(
					"recoverSend",
					{
						attemptId: attempt.id,
						version: attempt.version,
						action: "release",
					},
					true,
				)
			).status,
		).toBe(409);
		const calls = await count();
		expect(
			(
				await rpc(
					"recoverSend",
					{
						attemptId: attempt.id,
						version: attempt.version,
						action: "release",
						acknowledgment: "VERIFIED_AND_ACCEPT_DUPLICATE_RISK",
					},
					true,
				)
			).status,
		).toBe(200);
		expect(await count()).toBe(calls);
	}, 30000);
	it.skipIf(!process.env.MAIL_E2E_BROWSER)(
		"hydrates recovery and sync health in an isolated real browser context",
		async () => {
			if (!nextRoot || !fixture.slug)
				throw new Error(
					"Browser verification requires the staged Next fixture",
				);
			const browser = await import(
				new URL(
					"../../app/test/mail-workspace.browser-check.mjs",
					import.meta.url,
				).href
			);
			const session = await startMailBrowser();
			try {
				const result = await browser.checkMailWorkspaceBrowser(
					{ ...fixture, apiUrl },
					process.env.MAIL_E2E_ARTIFACTS,
					session.request,
				);
				expect(result.passed).toBeGreaterThanOrEqual(10);
			} finally {
				await session.stop();
			}
		},
		150000,
	);
});
