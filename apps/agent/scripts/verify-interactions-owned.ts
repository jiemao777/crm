import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "@crm/db";
import { type ClientSession, conversationOf, SessionStore } from "eve/client";
import { activeTurn, turns } from "eve/events";
import { classify, composerState } from "../../app/lib/agent-session";
import { pendingInputs } from "../../app/lib/agent-transcript";
import {
	openFixture,
	settled,
	streamReply,
	until,
} from "./verify-recovery-owned";

const runId = randomUUID();
const evidence = path.resolve(import.meta.dir, "../../../.verification");
const modes = process.argv.slice(2);
const filter = (key: string) => !modes.length || modes.includes(key);
const results: Record<
	string,
	{ passed: boolean; evidence?: unknown; error?: string }
> = {};
const ids = new Set<string>();
const requests: Array<{
	key: string;
	toolReplies: unknown[];
	available: string[];
	user: string | undefined;
}> = [];
const contacts = new Map<string, string>();
const fileText = `Byte proof ${runId}`;
const clock = () => AbortSignal.timeout(30000);
const hold = new AbortController();
let held = false;
let server: Awaited<ReturnType<typeof openFixture>>;

function persist() {
	writeFileSync(
		path.join(evidence, `interactions-${runId}.json`),
		JSON.stringify(
			{ runId, dir: server?.dir, ids: [...ids], results, requests },
			null,
			2,
		),
	);
}

function tool(name: string, args: object) {
	const id = `chatcmpl-${randomUUID()}`;
	const chunk = (delta: object, finish_reason: string | null) =>
		"data: " +
		JSON.stringify({
			id,
			object: "chat.completion.chunk",
			created: 1,
			model: "owned-mock",
			choices: [{ index: 0, delta, finish_reason }],
		}) +
		"\n\n";
	return new Response(
		chunk(
			{
				role: "assistant",
				tool_calls: [
					{
						index: 0,
						id: `call_${randomUUID().slice(0, 8)}`,
						type: "function",
						function: { name, arguments: JSON.stringify(args) },
					},
				],
			},
			null,
		) +
			chunk({}, "tool_calls") +
			"data: [DONE]\n\n",
		{ headers: { "content-type": "text/event-stream" } },
	);
}

async function model(request: Request) {
	assert.equal(new URL(request.url).pathname, "/v1/chat/completions");
	const body = (await request.json()) as {
		messages: Array<{ role?: string; content?: unknown }>;
		tools?: Array<{ function?: { name?: string } }>;
	};
	const messages = body.messages;
	const userIndex = messages.findLastIndex(
		(m) => m.role === "user" && JSON.stringify(m.content).includes("INTQA-"),
	);
	const last =
		userIndex < 0 ? "" : JSON.stringify(messages[userIndex]?.content);
	const key = /INTQA-([A-Z]+)/.exec(last)?.[1] ?? "";
	const tools = messages.slice(userIndex + 1).filter((m) => m.role === "tool");
	const names =
		body.tools
			?.map((t) => t.function?.name)
			.filter((n): n is string => typeof n === "string") ?? [];
	requests.push({
		key,
		toolReplies: tools.map((m) => m.content),
		available: names.filter((n) => /record_fact|read_file/.test(n)),
		user: key.startsWith("FILE") ? last : undefined,
	});
	persist();
	if (key === "HOLD" && !hold.signal.aborted) {
		held = true;
		const response = new ReadableStream({
			async start(controller) {
				const frame = (delta: object, finish_reason: string | null) =>
					new TextEncoder().encode(
						"data: " +
							JSON.stringify({
								id: "chatcmpl-hold",
								object: "chat.completion.chunk",
								created: 1,
								model: "owned-mock",
								choices: [{ index: 0, delta, finish_reason }],
							}) +
							"\n\n",
					);
				controller.enqueue(
					frame({ role: "assistant", content: "Started " }, null),
				);
				await Promise.any(
					[hold.signal, request.signal].map(
						(signal) =>
							new Promise((resolve) =>
								signal.aborted
									? resolve(undefined)
									: signal.addEventListener("abort", resolve, { once: true }),
							),
					),
				);
				try {
					controller.enqueue(frame({ content: "released" }, "stop"));
					controller.enqueue(new TextEncoder().encode("data: [DONE]\n\n"));
					controller.close();
				} catch {}
			},
		});
		return new Response(response, {
			headers: { "content-type": "text/event-stream" },
		});
	}
	if (contacts.has(key) && !tools.length) {
		const name =
			names.find((n: string) => n === "record_fact") ?? "record_fact";
		return tool(name, {
			contactId: contacts.get(key),
			field: "title",
			value: `Fixture ${key}`,
			evidence: [
				{ kind: "crm.signature-block", detail: "Synthetic signature." },
			],
			method: "crm.thread",
		});
	}
	if (key === "FILEON" && !tools.length) {
		const match =
			/(?:\/workspace\/)?\.eve\/attachments\/[A-Za-z0-9]+\/fixture\.txt/.exec(
				last,
			);
		if (match) return tool("read_file", { path: match[0] });
	}
	return streamReply(`ack-${key}`);
}

async function capture(session: ClientSession, suffix: string) {
	const snap = await session.snapshot({ signal: clock() });
	writeFileSync(
		path.join(evidence, `interaction-${session.id}-${suffix}.json`),
		JSON.stringify(snap, null, 2),
	);
	return snap;
}

async function check(name: string, test: () => Promise<unknown>) {
	if (!filter(name)) return;
	try {
		results[name] = { passed: true, evidence: await test() };
	} catch (error) {
		results[name] = { passed: false, error: String(error) };
	}
	console.log(name, JSON.stringify(results[name]));
	persist();
}

async function approval(key: string) {
	const contact = await db.contact.create({
		data: { firstName: `Fixture ${key}`, ownerId: server.userId },
	});
	contacts.set(key, contact.id);
	const client = server.client({ contactId: contact.id });
	const { session, delivery } = await client.sessions.create({
		message: `INTQA-${key}`,
		signal: clock(),
	});
	ids.add(session.id);
	const first = await delivery.result({ signal: clock() });
	const snap = await capture(session, "waiting");
	assert.equal(first.status, "awaiting-input", JSON.stringify(first));
	const state = new SessionStore({
		client,
		initialEvents: snap.events,
		initialSession: snap.session,
	}).snapshot;
	const pending = pendingInputs(state.messages);
	assert.equal(pending.length, 1, "CRM pendingInputs");
	const { request, toolName } = pending[0];
	assert.equal(toolName, "record_fact");
	assert.equal(request.request.kind, "approval");
	const options = request.request.options!.map((o) => o.id);
	assert(options.includes("deny"));
	assert.equal(
		await db.contactFact.count({ where: { contactId: contact.id } }),
		0,
	);
	const choice =
		key === "APPROVE" ? options.find((id) => id !== "deny")! : "deny";
	let second: typeof first;
	if (key === "CANCEL") {
		second = await (await session.cancel({ signal: clock() })).result({
			signal: clock(),
		});
	} else {
		const answer = await session.respond(
			[{ interactionId: request.interactionId, optionId: choice }],
			{ signal: clock() },
		);
		if (key === "SKIP") {
			const follow = await session.send("INTQA-NEW", { signal: clock() });
			assert.equal((await follow.result({ signal: clock() })).reply, "ack-NEW");
		}
		second = await answer.result({ signal: clock() });
	}
	const tail = await capture(session, "after");
	const facts = await db.contactFact.findMany({
		where: { contactId: contact.id },
		select: { value: true, status: true },
	});
	assert.equal(facts.length, key === "APPROVE" ? 1 : 0, JSON.stringify(second));
	if (key === "APPROVE") assert.equal(facts[0]!.value, `Fixture ${key}`);
	if (key === "CANCEL")
		assert(
			tail.events.some(
				(e) => e.type === "turn.settled" && e.data.outcome === "cancelled",
			),
		);
	assert.equal(pendingInputs(conversationOf(tail.events).messages).length, 0);
	const locked = composerState(
		{
			status: classify(snap.events),
			session: snap.session,
			events: snap.events,
		},
		state.status !== "idle",
	).locked;
	if (key === "SKIP")
		assert.equal(locked, false, "CRM composer locked on record_fact");
	return {
		id: session.id,
		storeStatus: state.status,
		composerLocked: locked,
		options,
		result: second.status,
		facts,
	};
}

async function pause() {
	const client = server.client();
	const { session } = await client.sessions.create({
		message: "INTQA-HOLD",
		signal: clock(),
	});
	ids.add(session.id);
	await until(async () => held, Boolean);
	const before = await capture(session, "busy");
	assert.equal(classify(before.events), "working");
	const delivery = await session.cancel({ signal: clock() });
	try {
		const snap = await settled(session, 1, 18000);
		const state = new SessionStore({
			client,
			initialEvents: snap.events,
			initialSession: snap.session,
		}).snapshot;
		assert.equal(turns(state.view).at(-1)?.outcome, "cancelled");
		assert.equal(state.status, "idle");
		assert.equal(activeTurn(state.view), undefined);
		assert.equal(classify(snap.events), "ready");
	} finally {
		hold.abort();
	}
	await delivery.result({ signal: clock() });
	const next = await session.send("INTQA-CONTINUE", { signal: clock() });
	assert.equal((await next.result({ signal: clock() })).reply, "ack-CONTINUE");
	await capture(session, "continued");
	return { id: session.id, paused: true, continued: true };
}

async function file(enabled: boolean) {
	const client = server.client();
	const key = enabled ? "FILEON" : "FILEOFF";
	const { session, delivery } = await client.sessions.create({
		message: [
			{ type: "text", text: `INTQA-${key}` },
			{
				type: "file",
				filename: "fixture.txt",
				mediaType: "text/plain",
				data: Buffer.from(fileText).toString("base64"),
			},
		],
		signal: clock(),
	});
	ids.add(session.id);
	const outcome = await delivery.result({ signal: clock() });
	await capture(session, "attachment");
	const modelCalls = requests.filter((r) => r.key === key);
	const detail = {
		id: session.id,
		status: outcome.status,
		reason: outcome.error,
		modelCalls,
	};
	if (enabled) {
		assert.equal(outcome.status, "completed", JSON.stringify(outcome));
		assert(
			JSON.stringify(modelCalls).includes(fileText),
			"file bytes missing from read_file result: " +
				JSON.stringify(detail).slice(-1400),
		);
	} else {
		assert(
			outcome.status === "failed" ||
				/unavailable|could not|not (?:saved|available|staged)|no sandbox/i.test(
					JSON.stringify(modelCalls),
				),
			`Docker failure not explicit: ${JSON.stringify(detail).slice(-1400)}`,
		);
	}
	return detail;
}

try {
	server = await openFixture(model);
	console.log("fixture", server.dir);
	for (const key of ["APPROVE", "DENY", "CANCEL", "SKIP"])
		await check(key, () => approval(key));
	await check("PAUSE", pause);
	await check("FILEON", () => file(true));
	if (filter("FILEOFF")) {
		await server.stop();
		await server.start({ DOCKER_HOST: "tcp://127.0.0.1:1" });
		await check("FILEOFF", () => file(false));
	}
} finally {
	hold.abort();
	if (server) {
		for (const id of ids) {
			try {
				await server
					.client()
					.sessions.attach(id)
					.end({ signal: AbortSignal.timeout(4000) });
			} catch {}
		}
		await server.close();
	}
	await db.$disconnect();
	persist();
}
if (Object.values(results).some((r) => !r.passed)) process.exitCode = 1;
