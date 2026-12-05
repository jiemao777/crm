import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { type ChildProcess, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { db } from "@crm/db";
import { type MailDocument, plainMailDocument } from "@crm/db/mail-content";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

let child: ChildProcess;
let stopped: Promise<void>;
let fixture: {
	url: string;
	token: string;
	actors: string[];
	sessions: { cookieName: string; cookieValue: string }[];
};
type Draft = {
	id: string;
	contentVersion: string;
	body: string;
	bodyHtml: string | null;
	editorDocument: MailDocument | null;
};
let draft: Draft;
let image: { id: string; contentId: string };
const png = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=",
	"base64",
);

beforeAll(async () => {
	requireOwnedMailDatabase();
	let output = "";
	let errors = "";
	child = spawn(
		process.execPath,
		[fileURLToPath(new URL("./fixtures/mail-http-worker.ts", import.meta.url))],
		{
			stdio: ["pipe", "pipe", "pipe"],
			env: {
				...process.env,
				MAIL_SENDING_ENABLED: "true",
				MAIL_SEND_QUEUE_ENABLED: "false",
				AGENT_URL: "http://127.0.0.1:1",
				MAIL_E2E_NEXT_DIR: "",
				BETTER_AUTH_SECRET: `http-fixture-${randomBytes(24).toString("hex")}`,
				ALLOWED_SIGN_IN: "example.test",
				CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
			},
		},
	);
	child.stdout?.on("data", (value) => {
		output += String(value);
	});
	child.stderr?.on("data", (value) => {
		errors += String(value);
	});
	stopped = new Promise((resolve) => child.once("exit", () => resolve()));
	for (let i = 0; i < 500; i++) {
		const ready = output
			.split("\n")
			.find((line) => line.startsWith('{"event":"ready"'));
		if (ready) {
			fixture = JSON.parse(ready);
			return;
		}
		if (child.exitCode !== null)
			throw new Error(`Fixture exited: ${errors.slice(-1000)}`);
		await Bun.sleep(40);
	}
	throw new Error("Rich mail fixture startup timed out");
}, 30000);
afterAll(async () => {
	if (!child) return;
	child.stdin?.write("stop\n");
	const clean = await Promise.race([
		stopped.then(() => true),
		Bun.sleep(10000).then(() => false),
	]);
	if (!clean) {
		child.kill("SIGKILL");
		throw new Error("Rich mail fixture failed to cleanly stop");
	}
});
async function rpc<T>(
	name: string,
	input?: object,
	mutation = false,
	actor = 0,
): Promise<{ status: number; data: T }> {
	const session = fixture.sessions[actor];
	if (!session) throw new Error("Missing fixture session");
	const url = `${fixture.url}/api/trpc/google.${name}${!mutation && input ? `?input=${encodeURIComponent(JSON.stringify(input))}` : ""}`;
	const response = await fetch(url, {
		method: mutation ? "POST" : "GET",
		headers: {
			cookie: `${session.cookieName}=${session.cookieValue}`,
			"content-type": "application/json",
		},
		...(mutation ? { body: JSON.stringify(input) } : {}),
	});
	const value = (await response.json()) as { result?: { data: T } };
	return { status: response.status, data: value.result?.data as T };
}
function save(document: unknown, body = "Untrusted independent browser text") {
	return rpc<Draft>(
		"saveDraft",
		{
			draftId: draft?.id,
			expectedContentVersion: draft?.contentVersion,
			subject: "Rich mail fixture",
			to: [{ email: "buyer@example.test" }],
			bcc: [{ email: "blind@example.test" }],
			body,
			editorDocument: document,
		},
		true,
	);
}

describe("canonical rich mail HTTP and MIME", () => {
	it("stores one canonical document and derives both bodies rather than accepting an independent body", async () => {
		const document = plainMailDocument("玻璃餐盒报价");
		document.content[0]!.content![0]!.marks = [{ type: "bold" }];
		const result = await save(document);
		expect(result.status).toBe(200);
		draft = result.data;
		expect(draft.body).toBe("玻璃餐盒报价");
		expect(draft.bodyHtml).toContain("<strong>玻璃餐盒报价</strong>");
		expect(draft.editorDocument).toEqual(document);
	});
	it("includes format-only changes in conflict tokens and refuses the old plain editor", async () => {
		const previous = draft.contentVersion;
		const result = await save(plainMailDocument("玻璃餐盒报价"));
		expect(result.status).toBe(200);
		draft = result.data;
		expect(draft.contentVersion).not.toBe(previous);
		const oldEditor = await rpc(
			"saveDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				body: "Plain overwrite",
				to: [{ email: "buyer@example.test" }],
			},
			true,
		);
		expect(oldEditor.status).toBe(409);
	});
	it("rejects direct dangerous HTML structures and references to unavailable inline assets", async () => {
		const script = await save({
			type: "doc",
			content: [{ type: "paragraph", attrs: { onclick: "alert(1)" } }],
		});
		expect(script.status).toBe(400);
		const foreign = await save({
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{ type: "image", attrs: { assetId: "foreignAsset", alt: "" } },
					],
				},
			],
		});
		expect(foreign.status).toBe(400);
		const retained = await rpc<Draft>("draft", { draftId: draft.id });
		expect(retained.data.contentVersion).toBe(draft.contentVersion);
	});
	it("validates raster content, preserves bytes and binds inline images only to this owned draft", async () => {
		const rejected = await rpc(
			"addDraftAttachment",
			{
				draftId: draft.id,
				filename: "fake.png",
				mimeType: "image/png",
				contentBase64: Buffer.from("not a PNG").toString("base64"),
				inline: true,
			},
			true,
		);
		expect(rejected.status).toBe(400);
		const added = await rpc<typeof image>(
			"addDraftAttachment",
			{
				draftId: draft.id,
				filename: "标志.png",
				mimeType: "image/png",
				contentBase64: png.toString("base64"),
				inline: true,
			},
			true,
		);
		expect(added.status).toBe(200);
		image = added.data;
		expect(image.contentId).toMatch(/^image-.*@crm\.local$/);
		const document = plainMailDocument("玻璃餐盒报价");
		document.content[0]!.content!.push({
			type: "image",
			attrs: { assetId: image.contentId.split("@")[0]!, alt: "公司标志" },
		});
		const result = await save(document);
		expect(result.status).toBe(200);
		draft = result.data;
		expect(draft.bodyHtml).toContain(`cid:${image.contentId}`);
		const other = await rpc("draft", { draftId: draft.id }, false, 1);
		expect(other.status).toBe(404);
	});
	it("sends multipart text/HTML and CID bytes, freezes the document, and archives HTML and images atomically", async () => {
		const sent = await rpc<{ threadId: string; messageId: string }>(
			"sendDraft",
			{
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				expectedAttachmentIds: [image.id],
				expectedSender: "sender@example.test",
			},
			true,
		);
		expect(sent.status).toBe(200);
		const probe = (await (
			await fetch(`${fixture.url}/fixture/probe`, {
				headers: { "x-fixture-token": fixture.token },
			})
		).json()) as {
			smtpCalls: number;
			lastMail: {
				text: string;
				html: string;
				attachments: { cid: string; sha256: string; disposition: string }[];
			};
		};
		expect(probe.smtpCalls).toBe(1);
		expect(probe.lastMail.text).toContain("玻璃餐盒报价");
		expect(probe.lastMail.html).toContain(`cid:${image.contentId}`);
		expect(probe.lastMail.html).not.toContain("/api/");
		expect(probe.lastMail.attachments[0]?.cid).toBe(image.contentId);
		expect(probe.lastMail.attachments[0]?.disposition).toBe("inline");
		expect(probe.lastMail.attachments[0]?.sha256).toBe(
			createHash("sha256").update(png).digest("hex"),
		);
		const archived = await db.emailMessage.findFirstOrThrow({
			where: {
				threadId: sent.data.threadId,
				syncedByUserId: fixture.actors[0],
			},
			include: { attachments: true },
		});
		expect(archived.bodyHtml).toBe(draft.bodyHtml);
		expect(archived.attachments[0]?.contentId).toBe(image.contentId);
		expect(Buffer.from(archived.attachments[0]?.content ?? [])).toEqual(png);
		const attempt = await db.emailSendAttempt.findFirstOrThrow({
			where: { draftId: draft.id },
		});
		expect(
			(attempt.snapshot as { editorDocument: unknown }).editorDocument,
		).toEqual(draft.editorDocument);
	});
});
