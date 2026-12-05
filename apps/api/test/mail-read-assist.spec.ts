import { afterEach, beforeEach, expect, test } from "bun:test";
import type { Db } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import { AccessService } from "../src/access/access.service";
import {
	MailAssistService,
	mailReadAssistInput,
} from "../src/agent/mail-assist.service";

const originalFetch = globalThis.fetch;
const originalSecret = process.env.AGENT_BRIDGE_SECRET;
const originalUrl = process.env.AGENT_URL;
let calls: { url: string; payload: unknown }[] = [];
let queries: unknown[] = [];
let role: string | null = "owner";
let message: { subject: string; body: string } | null = null;
let translationMode = "ai";
const db = {
	appSetting: {
		findUnique: async () => ({
			mailTranslationMode: translationMode,
		}),
	},
	member: { findUnique: async () => (role ? { role } : null) },
	user: { findUnique: async () => ({ disabledAt: null }) },
	emailMessage: {
		findFirst: async (query: unknown) => {
			queries.push(query);
			return message;
		},
	},
} as unknown as Db;
const input = {
	messageId: "mail-a",
	action: "translate",
	language: "zh",
} as const;

beforeEach(() => {
	calls = [];
	queries = [];
	role = "owner";
	translationMode = "ai";
	message = {
		subject: "Order",
		body: "Please quote 12 units.\n> Previous message",
	};
	process.env.AGENT_BRIDGE_SECRET = "unit-test-secret";
	process.env.AGENT_URL = "http://127.0.0.1:1";
	globalThis.fetch = (async (url, init) => {
		calls.push({ url: String(url), payload: JSON.parse(String(init?.body)) });
		return Response.json({
			subject: "Order",
			body: "请报价 12 件。",
			needsReview: true,
		});
	}) as typeof fetch;
});

test("browser mode refuses server translation without contacting Agent", async () => {
	translationMode = "browser";
	await expect(
		new MailAssistService(db, new AccessService(db)).read(input, "reader-a"),
	).rejects.toThrow("浏览器负责翻译");
	expect(calls).toHaveLength(0);
});

test("machine mode is explicitly unavailable without contacting Agent", async () => {
	translationMode = "machine";
	await expect(
		new MailAssistService(db, new AccessService(db)).read(input, "reader-a"),
	).rejects.toThrow("机器翻译服务尚未接入");
	expect(calls).toHaveLength(0);
});
afterEach(() => {
	globalThis.fetch = originalFetch;
	if (originalSecret === undefined) delete process.env.AGENT_BRIDGE_SECRET;
	else process.env.AGENT_BRIDGE_SECRET = originalSecret;
	if (originalUrl === undefined) delete process.env.AGENT_URL;
	else process.env.AGENT_URL = originalUrl;
});

test("reads only the caller's mail and translates complete text without making a draft", async () => {
	const result = await new MailAssistService(db, new AccessService(db)).read(
		input,
		"reader-a",
	);
	expect(result.body).toBe("请报价 12 件。");
	expect(queries).toEqual([
		{
			where: { AND: [ownMailMessages("reader-a"), { id: "mail-a" }] },
			select: { subject: true, body: true, bodyHtml: true },
		},
	]);
	expect(calls[0]?.payload).toMatchObject({
		action: "translate-message",
		body: message?.body,
		context: "",
	});
	expect(calls).toHaveLength(1);
});
test("rejects nonmembers before reading or sending mail", async () => {
	role = null;
	await expect(
		new MailAssistService(db, new AccessService(db)).read(input, "outsider"),
	).rejects.toThrow("not a member");
	expect(queries).toHaveLength(0);
	expect(calls).toHaveLength(0);
});
test("does not send inaccessible mail to the Agent", async () => {
	message = null;
	await expect(
		new MailAssistService(db, new AccessService(db)).read(input, "reader-a"),
	).rejects.toThrow("Message not found");
	expect(calls).toHaveLength(0);
});
test("does not silently truncate an oversized message", async () => {
	message = { subject: "Order", body: "a".repeat(60001) };
	await expect(
		new MailAssistService(db, new AccessService(db)).read(input, "reader-a"),
	).rejects.toThrow("正文过长");
	expect(calls).toHaveLength(0);
});
test("missing Agent configuration remains an explicit unavailable capability", async () => {
	delete process.env.AGENT_BRIDGE_SECRET;
	await expect(
		new MailAssistService(db, new AccessService(db)).read(input, "reader-a"),
	).rejects.toThrow("配置 AI");
	expect(calls).toHaveLength(0);
});
test("a failing Agent never returns a fabricated result", async () => {
	globalThis.fetch = Object.assign(
		async () => new Response("Unavailable", { status: 503 }),
		{ preconnect: originalFetch.preconnect },
	);
	await expect(
		new MailAssistService(db, new AccessService(db)).read(
			{ ...input, action: "summarize" },
			"reader-a",
		),
	).rejects.toThrow("暂不可用");
});

test("summary and follow-up use only the authorized message and keep the model's three sections", async () => {
	globalThis.fetch = (async (url, init) => {
		calls.push({ url: String(url), payload: JSON.parse(String(init?.body)) });
		return Response.json({
			subject: "Order",
			body: "邮件正文总结：要求报价",
			summary: {
				message: "要求报价",
				quoted: "此前询问规格",
				nextActions: "提供报价",
			},
			needsReview: true,
		});
	}) as typeof fetch;
	const service = new MailAssistService(db, new AccessService(db));
	const result = await service.read(
		{
			...input,
			action: "summarize",
			question: "需要什么报价？",
			history: [{ question: "数量？", answer: "12 件" }],
		},
		"reader-a",
	);
	expect(result.summary).toEqual({
		message: "要求报价",
		quoted: "此前询问规格",
		nextActions: "提供报价",
	});
	expect(calls[0]?.payload).toMatchObject({
		action: "summarize",
		instruction: "需要什么报价？",
		body: message?.body,
		context: '[{"question":"数量？","answer":"12 件"}]',
	});
	expect(queries[0]).toMatchObject({
		where: { AND: [ownMailMessages("reader-a"), { id: "mail-a" }] },
	});
	expect(
		mailReadAssistInput.safeParse({
			...input,
			action: "translate",
			question: "Read my mail",
		}).success,
	).toBe(false);
});

test("subordinate translation checks read permission before the provider and again before returning", async () => {
	const access = new AccessService(db);
	const checks: string[] = [];
	access.assertSubordinateMailbox = async (viewer, owner) => {
		checks.push(`${viewer}:${owner}`);
	};
	await new MailAssistService(db, access).read(
		{ ...input, language: "fr", subordinateId: "managed" },
		"reader-a",
	);
	expect(checks).toEqual(["reader-a:managed", "reader-a:managed"]);
	expect(queries[0]).toMatchObject({
		where: { AND: [ownMailMessages("managed"), { id: "mail-a" }] },
	});
	expect(calls[0]?.payload).toMatchObject({ language: "fr" });
});

test("denied subordinate mail never reaches the provider", async () => {
	const access = new AccessService(db);
	access.assertSubordinateMailbox = async () => {
		throw new Error("Denied");
	};
	await expect(
		new MailAssistService(db, access).read(
			{ ...input, subordinateId: "outsider" },
			"reader-a",
		),
	).rejects.toThrow("Denied");
	expect(calls).toHaveLength(0);
	expect(queries).toHaveLength(0);
});

test("revocation during translation withholds the result", async () => {
	const access = new AccessService(db);
	let checks = 0;
	access.assertSubordinateMailbox = async () => {
		if (++checks > 1) throw new Error("Revoked");
	};
	await expect(
		new MailAssistService(db, access).read(
			{ ...input, subordinateId: "managed" },
			"reader-a",
		),
	).rejects.toThrow("暂不可用");
	expect(checks).toBe(2);
});
