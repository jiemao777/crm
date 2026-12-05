import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { Client, type ClientSession } from "eve/client";
import { ConversationsService } from "../../api/src/conversations/conversations.service";
import { archivedEvents, classify } from "../../app/lib/agent-session";

const root = path.resolve(import.meta.dir, "../../..");
const evidence = path.join(root, ".verification");
const flags = [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until<T>(
	read: () => Promise<T>,
	accept: (value: T) => boolean,
	timeout = 25000,
): Promise<T> {
	const end = Date.now() + timeout;
	let last: T;
	do {
		last = await read();
		if (accept(last)) return last;
		await sleep(350);
	} while (Date.now() < end);
	throw new Error(
		"Timed out after " + timeout + "ms: " + JSON.stringify(last!).slice(-1000),
	);
}

export function streamReply(content = "owned simulated reply") {
	const frame = (delta: object, reason: string | null) =>
		JSON.stringify({
			id: "chatcmpl-owned",
			object: "chat.completion.chunk",
			created: 1,
			model: "owned-mock",
			choices: [{ index: 0, delta, finish_reason: reason }],
			...(reason
				? {
						usage: {
							prompt_tokens: 11,
							completion_tokens: 5,
							total_tokens: 16,
						},
					}
				: {}),
		});
	return new Response(
		"data: " +
			frame({ role: "assistant", content }, null) +
			"\n\ndata: " +
			frame({}, "stop") +
			"\n\ndata: [DONE]\n\n",
		{ headers: { "content-type": "text/event-stream" } },
	);
}

export async function openFixture(
	handler: (request: Request) => Response | Promise<Response>,
	options: { entry?: string; dockerHost?: string } = {},
) {
	assert(
		isOwnedTestDatabase() &&
			flags.every((k) => process.env[k] === "false") &&
			process.env.NODE_ENV === "production",
		"Owned production test environment required",
	);
	fs.mkdirSync(evidence, { recursive: true });
	const dir = fs.mkdtempSync(path.join(evidence, "runtime-"));
	const secret = randomUUID();
	const userId = "qa-" + randomUUID();
	const mock = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		idleTimeout: 240,
		fetch: handler,
	});
	const free = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch: () => new Response(),
	});
	const port = free.port!;
	const base = "http://127.0.0.1:" + port;
	await free.stop(true);
	const guard = path.join(dir, "guard.mjs");
	fs.writeFileSync(
		guard,
		[
			'import fs from "node:fs";',
			"const original = globalThis.fetch;",
			"globalThis.fetch = function(input, init) {",
			"const url = new URL(input.url ?? input);",
			'if (!["127.0.0.1","localhost","[::1]"].includes(url.hostname)) {',
			"fs.appendFileSync(" +
				JSON.stringify(path.join(dir, "blocked.txt")) +
				',url.origin+"\\n");',
			'throw Error("External fetch blocked in owned fixture");',
			"} return original(input, init); };",
		].join("\n"),
	);
	const env: Record<string, string> = {};
	for (const key of [
		"PATH",
		"SystemRoot",
		"ComSpec",
		"USERPROFILE",
		"APPDATA",
		"LOCALAPPDATA",
		"TMP",
		"TEMP",
		"HOME",
		"DATABASE_URL",
		"OWNED_TEST_DATABASE",
		...flags,
	]) {
		if (process.env[key]) env[key] = process.env[key]!;
	}
	Object.assign(env, {
		NODE_ENV: "production",
		NODE_OPTIONS: "--import=" + pathToFileURL(guard).href,
		PORT: String(port),
		HOST: "127.0.0.1",
		NITRO_HOST: "127.0.0.1",
		NITRO_PORT: String(port),
		WORKFLOW_LOCAL_DATA_DIR: path.join(dir, "workflow"),
		WORKFLOW_LOCAL_BASE_URL: base,
		AGENT_BRIDGE_SECRET: secret,
		ZAI_API_KEY: "owned-mock-key",
		ZAI_API_BASE_URL: "http://127.0.0.1:" + mock.port + "/v1",
		ZAI_MODEL: "owned-mock",
		NEXT_TELEMETRY_DISABLED: "1",
	});
	const node = spawnSync("node", ["-p", "process.execPath"], {
		encoding: "utf8",
		windowsHide: true,
	}).stdout.trim();
	const entry = path.resolve(
		options.entry ?? path.join(root, "apps/agent/.output/server/index.mjs"),
	);
	assert(
		fs
			.realpathSync(entry)
			.toLowerCase()
			.startsWith(fs.realpathSync(root).toLowerCase() + path.sep),
	);
	let child: ReturnType<typeof spawn> | undefined;
	let generation = 0;
	function stop() {
		if (child?.pid && child.exitCode === null && child.signalCode === null) {
			if (process.platform === "win32") {
				const killed = spawnSync(
					"taskkill.exe",
					["/PID", String(child.pid), "/T", "/F"],
					{ windowsHide: true, encoding: "utf8" },
				);
				assert.equal(killed.status, 0, killed.stderr);
			} else child.kill("SIGKILL");
		}
		child = undefined;
	}
	async function start(extra: { DOCKER_HOST?: string } = {}) {
		assert(!child);
		const dockerHost = extra.DOCKER_HOST ?? options.dockerHost;
		const log = fs.openSync(
			path.join(dir, "runtime-" + ++generation + ".log"),
			"w",
		);
		child = spawn(node, [entry], {
			cwd: dir,
			env: { ...env, ...(dockerHost ? { DOCKER_HOST: dockerHost } : {}) },
			windowsHide: true,
			stdio: ["ignore", log, log],
		});
		fs.closeSync(log);
		await until(
			async () => {
				if (child?.exitCode != null)
					throw Error("Agent exited: " + child.exitCode + " in " + dir);
				return await fetch(base + "/eve/v1/health", {
					signal: AbortSignal.timeout(1000),
				})
					.then((r) => r.status)
					.catch(() => 0);
			},
			(status) => status === 200,
		);
	}
	async function close() {
		stop();
		await mock.stop(true);
	}
	function client(
		attributes: Record<string, unknown> = {},
		principal = userId,
	) {
		const encode = (data: object) =>
			Buffer.from(JSON.stringify(data)).toString("base64url");
		const signed =
			encode({ alg: "HS256", typ: "JWT" }) +
			"." +
			encode({
				iss: "crm-app",
				aud: "crm-agent",
				sub: principal,
				exp: Math.floor(Date.now() / 1000) + 3600,
				...attributes,
			});
		const token =
			signed +
			"." +
			createHmac("sha256", secret).update(signed).digest("base64url");
		return new Client({
			baseUrl: base,
			headers: { authorization: "Bearer " + token },
		});
	}
	try {
		await db.organization.upsert({
			where: { id: WORKSPACE_ID },
			update: {},
			create: {
				id: WORKSPACE_ID,
				name: "Owned QA",
				slug: "owned-qa",
				createdAt: new Date(),
			},
		});
		await db.user.create({
			data: { id: userId, name: "Test Rep", email: userId + "@example.test" },
		});
		await db.member.create({
			data: {
				id: "m-" + userId,
				organizationId: WORKSPACE_ID,
				userId,
				role: "owner",
				createdAt: new Date(),
			},
		});
		await start();
		return { base, secret, userId, dir, start, stop, close, client };
	} catch (e) {
		await close();
		throw e;
	}
}

export const settled = (session: ClientSession, count = 1, timeout = 25000) =>
	until(
		() => session.snapshot({ signal: AbortSignal.timeout(6000) }),
		(snap) =>
			snap.events.filter((e) => e.type === "turn.settled").length >= count,
		timeout,
	);

async function verify() {
	const disabledOnly = process.argv.includes("--ai-disabled-only");
	type Body = { messages: { role: string; content: unknown }[] };
	const calls: {
		message: string;
		system: string;
		recordNames: string[];
		context: {
			contactId: boolean;
			sessionPreamble: boolean;
			assistantInstructions: boolean;
		};
	}[] = [];
	let targetContactId: string | undefined;
	let release: (() => void) | undefined;
	let hold = true;
	const fixture = await openFixture(async (request) => {
		assert.equal(new URL(request.url).pathname, "/v1/chat/completions");
		const body: Body = await request.json();
		const message = JSON.stringify(
			body.messages.filter((m) => m.role === "user").at(-1)?.content,
		);
		calls.push({
			message,
			context: {
				contactId:
					!!targetContactId &&
					JSON.stringify(body.messages).includes(targetContactId),
				sessionPreamble: JSON.stringify(body.messages).includes(
					"## This session",
				),
				assistantInstructions: JSON.stringify(body.messages).includes(
					"# CRM research agent",
				),
			},
			recordNames: [
				...new Set(
					JSON.stringify(body.messages).match(
						/(?:OwnedFirst|Changed)[a-f0-9]{8}/g,
					) ?? [],
				),
			],
			system: JSON.stringify(
				body.messages.filter(
					(m) => m.role === "system" || m.role === "developer",
				),
			),
		});
		if (message.includes("FAIL_MODEL"))
			return Response.json(
				{
					error: {
						message: "Owned deterministic failure",
						type: "invalid_request_error",
						code: "bad_request",
					},
				},
				{ status: 400 },
			);
		if (message.includes("CRASH_HOLD") && hold)
			await new Promise<void>((resolve) => {
				release = resolve;
				request.signal.addEventListener("abort", () => resolve(), {
					once: true,
				});
			});
		return streamReply("simulated reply " + message);
	});
	const { dir, userId } = fixture;
	const report: { name: string; passed: boolean; detail?: unknown }[] = [];
	const save = (name: string, value: unknown) =>
		fs.writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2));
	async function check(name: string, work: () => Promise<unknown>) {
		try {
			report.push({ name, passed: true, detail: await work() });
		} catch (error) {
			report.push({
				name,
				passed: false,
				detail: error instanceof Error ? error.message : String(error),
			});
		}
		save("results.json", report);
		console.log(JSON.stringify(report.at(-1)));
	}
	console.log("Evidence: " + dir);
	const marker = "OwnedFirst" + randomUUID().slice(0, 8);
	const changed = "Changed" + randomUUID().slice(0, 8);
	try {
		if (disabledOnly) {
			const prior = await db.appSetting.findUnique({ where: { id: "app" } });
			await db.appSetting.upsert({
				where: { id: "app" },
				update: { aiEnabled: false },
				create: { id: "app", aiEnabled: false },
			});
			try {
				await check("workspace AI disabled", async () => {
					const res = await fetch(fixture.base + "/internal/crm/dispatch", {
						method: "POST",
						headers: { authorization: "Bearer " + fixture.secret },
					});
					assert.equal(res.status, 412);
					let response: unknown;
					try {
						const { session } = await fixture
							.client()
							.sessions.create({ message: "DISABLED_MODEL" });
						const snap = await settled(session);
						save("disabled-stream.json", snap);
						response = snap.events.find((e) => e.type === "turn.settled")?.data;
					} catch (e) {
						response = e instanceof Error ? e.message : String(e);
					}
					save("disabled-evidence.json", {
						internal: res.status,
						response,
						modelCalls: calls.length,
					});
					assert.equal(
						calls.length,
						0,
						"Disabled workspace still reached model: " +
							JSON.stringify(response),
					);
					assert(
						/failed|关闭|disabled|412/i.test(JSON.stringify(response)),
						"No explicit rejection: " + JSON.stringify(response),
					);
					return { internal: res.status, response, modelCalls: calls.length };
				});
			} finally {
				if (prior)
					await db.appSetting.update({
						where: { id: "app" },
						data: { aiEnabled: prior.aiEnabled },
					});
				else await db.appSetting.delete({ where: { id: "app" } });
			}
			return;
		}
		const contact = await db.contact.create({
			data: { firstName: marker, ownerId: userId },
		});
		targetContactId = contact.id;
		const client = fixture.client({ contactId: contact.id });
		const first = await client.sessions.create({ message: "FIRST_TURN" });
		const id = first.session.id;
		const initial = await settled(first.session);
		save("first-stream.json", initial);
		await check("new conversation", async () => {
			assert.equal(classify(initial.events), "ready");
			assert(
				initial.events.some(
					(e) => e.type === "turn.settled" && e.data.outcome === "completed",
				),
			);
			assert.equal(calls.length, 1);
			return { sessionId: id, eventCount: initial.events.length };
		});
		await db.contact.update({
			where: { id: contact.id },
			data: { firstName: changed },
		});
		const cache = {
			get: async () => null,
			set: async () => {},
			del: async () => {},
		};
		const service = new ConversationsService(db, cache as never);
		const saved = await service.save(
			{
				contactId: contact.id,
				sessionId: id,
				streamIndex: initial.session.streamIndex,
				continuationToken: initial.session.inbox ?? null,
				messageCount: 2,
				title: "Owned conversation",
			},
			userId,
		);
		const row = await db.agentConversation.findUniqueOrThrow({
			where: { id: saved.id },
		});
		const archive = archivedEvents(
			await service.events({ id: saved.id, limit: 1000 }, userId),
		);
		save("first-archive.json", archive);
		await check("hydrate saved conversation and send", async () => {
			const { SessionStore } = await import("eve/client");
			const store = new SessionStore({
				client,
				initialSession: {
					sessionId: row.sessionId,
					streamIndex: row.streamIndex,
					...(row.continuationToken ? { inbox: row.continuationToken } : {}),
				},
				initialEvents: archive,
				followWhile: () => false,
			});
			const detach = store.observe();
			try {
				assert(JSON.stringify(store.snapshot.messages).includes("FIRST_TURN"));
				await store.resume();
				await store.send({
					message: "SECOND_TURN",
					signal: AbortSignal.timeout(10000),
				});
				const snap = await settled(first.session, 2);
				assert.equal(
					snap.events.filter(
						(e) => e.type === "turn.settled" && e.data.outcome === "completed",
					).length,
					2,
				);
				const state = await until(
					async () => store.snapshot,
					(s) =>
						s.status === "idle" &&
						JSON.stringify(s.messages).includes("simulated reply") &&
						s.messages.length >= 4,
				);
				save("second-stream.json", snap);
				return {
					messages: state.messages.length,
					sourceArchive: archive.length,
					streamIndex: state.session?.streamIndex,
				};
			} finally {
				detach();
			}
		});
		await check("hydrate from live stream and send", async () => {
			const { SessionStore } = await import("eve/client");
			const store = new SessionStore({
				client,
				initialSession: initial.session,
				initialEvents: initial.events,
				followWhile: () => false,
			});
			const detach = store.observe();
			try {
				await store.resume();
				assert(JSON.stringify(store.snapshot.messages).includes("FIRST_TURN"));
				await store.send({
					message: "SECOND_TURN_LIVE",
					signal: AbortSignal.timeout(10000),
				});
				const snap = await settled(first.session, 2);
				const state = await until(
					async () => store.snapshot,
					(s) => s.status === "idle" && s.messages.length >= 4,
				);
				save("second-live-stream.json", snap);
				return {
					messages: state.messages.length,
					streamIndex: state.session?.streamIndex,
				};
			} finally {
				detach();
			}
		});
		await check("preamble reuse on second turn", async () => {
			if (!calls.some((c) => c.message.includes("SECOND_TURN"))) {
				await first.session.send("SECOND_TURN_FALLBACK");
				await settled(first.session, 2);
			}
			const one = calls.find((c) => c.message.includes("FIRST_TURN"));
			const two = calls.find((c) => c.message.includes("SECOND_TURN"));
			assert(
				one?.system.includes(marker),
				"Initial preamble lacked original fixture name",
			);
			assert(
				two?.system.includes(marker) && !two.system.includes(changed),
				"Second preamble omitted cached name or included changed record",
			);
			return { originalName: marker, changedFixtureName: changed };
		});
		await check("successful usage", async () => {
			const usage = await until(
				() =>
					db.crmAiCall.findMany({
						where: { userId, id: { startsWith: "chat:" + id + ":" } },
					}),
				(rows) => rows.length > 0,
				4000,
			);
			assert(
				usage.every(
					(u) => u.succeeded && u.inputTokens === 11 && u.outputTokens === 5,
				),
			);
			return usage;
		});
		await check("end and start new", async () => {
			await first.session.end();
			const terminal = await until(
				async () => {
					try {
						return classify((await first.session.snapshot()).events);
					} catch (error) {
						if (
							error instanceof Error &&
							"status" in error &&
							error.status === 410
						)
							return "retired";
						throw error;
					}
				},
				(state) => state === "ended" || state === "retired",
			);
			const next = await client.sessions.create({ message: "FRESH_SESSION" });
			assert.notEqual(next.session.id, id);
			const snap = await settled(next.session);
			assert(
				snap.events.some(
					(e) => e.type === "turn.settled" && e.data.outcome === "completed",
				),
			);
			assert(!JSON.stringify(snap.events).includes("FIRST_TURN"));
			return { previous: id, terminal, next: next.session.id };
		});
		await check("failed usage", async () => {
			const { session } = await client.sessions.create({
				message: "FAIL_MODEL",
			});
			const failed = await until(
				() => db.agentEvent.findMany({ where: { sessionId: session.id } }),
				(events) => events.some((e) => e.type === "turn.settled"),
				10000,
			);
			save("failure-stream.json", failed);
			assert(
				failed.some(
					(e) =>
						e.type === "model.settled" &&
						JSON.stringify(e.data).includes('"failed"'),
				),
			);
			const rows = await until(
				() =>
					db.crmAiCall.findMany({
						where: { userId, id: { startsWith: "chat:" + session.id + ":" } },
					}),
				(v) => v.length > 0,
				4000,
			);
			assert(rows.every((row) => row.succeeded === false));
			return rows;
		});
		await check("hard kill then restart in-flight turn", async () => {
			const { session } = await client.sessions.create({
				message: "CRASH_HOLD",
			});
			await until(
				async () =>
					calls.filter((c) => c.message.includes("CRASH_HOLD")).length,
				(count) => count === 1,
			);
			const before = await session.snapshot();
			assert(!before.events.some((e) => e.type === "turn.settled"));
			save("crash-before.json", before);
			fixture.stop();
			hold = false;
			release?.();
			await fixture.start();
			const restored = client.sessions.attach(session.id);
			try {
				const after = await until(
					() => restored.snapshot({ signal: AbortSignal.timeout(6000) }),
					(snap) =>
						snap.events.some(
							(e) => e.type === "turn.settled" || e.type === "session.ended",
						),
					90000,
				);
				assert.deepEqual(
					after.events
						.slice(0, before.events.length)
						.map((e) => [e.meta.position, e.type, e.data]),
					before.events.map((e) => [e.meta.position, e.type, e.data]),
				);
				return {
					sessionId: session.id,
					terminal: after.events
						.filter(
							(e) => e.type === "turn.settled" || e.type === "session.ended",
						)
						.map((e) => e.data),
					modelAttempts: calls.filter((c) => c.message.includes("CRASH_HOLD"))
						.length,
				};
			} finally {
				save("crash-after.json", await restored.snapshot().catch(() => null));
			}
		});
		await check("retains contact context after crash", async () => {
			const attempts = calls.filter((c) => c.message.includes("CRASH_HOLD"));
			const names = attempts.map((c) => c.recordNames);
			save(
				"crash-context.json",
				attempts.map((c) => c.context),
			);
			save("crash-preamble.json", names);
			assert(
				attempts.length >= 2 && names[0]?.includes(changed),
				"Original crash attempt must see the fixture contact",
			);
			assert(
				names.at(-1)?.includes(changed),
				"Recovered model input omitted the contact present before the crash",
			);
			return names;
		});
	} finally {
		release?.();
		save("model-calls.json", calls);
		save("results.json", report);
		await fixture.close();
		await db.$disconnect();
		if (report.some((r) => !r.passed)) process.exitCode = 1;
	}
}

if (import.meta.main) await verify();
