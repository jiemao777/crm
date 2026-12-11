import { afterEach, expect, test } from "bun:test";
import { MailPushService } from "../src/mail-push/mail-push.service";
import type { MailPushTransport } from "../src/mail-push/mail-push.transport";

const configuration = {
	publicKey: "public-key",
	privateKey: "private-key",
	subject: "mailto:ops@example.test",
};

const saved = {
	publicKey: process.env.WEB_PUSH_PUBLIC_KEY,
	privateKey: process.env.WEB_PUSH_PRIVATE_KEY,
	subject: process.env.WEB_PUSH_SUBJECT,
};

afterEach(() => {
	if (saved.publicKey === undefined) delete process.env.WEB_PUSH_PUBLIC_KEY;
	else process.env.WEB_PUSH_PUBLIC_KEY = saved.publicKey;
	if (saved.privateKey === undefined) delete process.env.WEB_PUSH_PRIVATE_KEY;
	else process.env.WEB_PUSH_PRIVATE_KEY = saved.privateKey;
	if (saved.subject === undefined) delete process.env.WEB_PUSH_SUBJECT;
	else process.env.WEB_PUSH_SUBJECT = saved.subject;
});

function enable() {
	process.env.WEB_PUSH_PUBLIC_KEY = configuration.publicKey;
	process.env.WEB_PUSH_PRIVATE_KEY = configuration.privateKey;
	process.env.WEB_PUSH_SUBJECT = configuration.subject;
}

function disable() {
	delete process.env.WEB_PUSH_PUBLIC_KEY;
	delete process.env.WEB_PUSH_PRIVATE_KEY;
	delete process.env.WEB_PUSH_SUBJECT;
}

function database(
	options: {
		enabled?: boolean;
		subscriptions?: {
			id: string;
			endpoint: string;
			p256dh: string;
			auth: string;
			slug: string;
		}[];
		unread?: number;
	} = {},
) {
	const deleted: string[] = [];
	const incremented: string[] = [];
	const db = {
		mailPreference: {
			findUnique: async () => ({
				updatedAt: new Date("2027-01-01T00:00:00.000Z"),
				settings: {
					defaults: {
						desktopNewMailNotifications: options.enabled ?? true,
					},
				},
			}),
		},
		mailPushSubscription: {
			findMany: async () => options.subscriptions ?? [],
			deleteMany: async ({ where }: { where: { id?: string } }) => {
				if (where.id) deleted.push(where.id);
				return { count: where.id ? 1 : 0 };
			},
			updateMany: async ({ where }: { where: { id?: string } }) => {
				if (where.id) incremented.push(where.id);
				return { count: where.id ? 1 : 0 };
			},
			findUnique: async () => ({ failures: 5 }),
			upsert: async () => ({ id: "created" }),
		},
		emailMessage: {
			count: async () => options.unread ?? 0,
		},
	};
	return { db, deleted, incremented };
}

const mail = {
	threadId: "thread-1",
	fromEmail: "jack@pangoogroup.com",
	fromName: null,
	subject: "Nitrifying Bacteria",
};

test("without VAPID keys nothing is delivered and no public key is offered", async () => {
	disable();
	const sent: unknown[] = [];
	const { db } = database();
	const service = new MailPushService(
		db as never,
		{
			send: async (...args: unknown[]) => sent.push(args),
		} as unknown as MailPushTransport,
	);
	expect(service.publicKey()).toBeNull();
	expect(await service.notifyNewMail("owner", mail)).toBe(0);
	expect(sent).toHaveLength(0);
});

test("the desktop new mail preference gates delivery", async () => {
	enable();
	const sent: unknown[] = [];
	const { db } = database({
		enabled: false,
		subscriptions: [
			{
				id: "one",
				endpoint: "https://fcm.googleapis.com/fcm/send/one",
				p256dh: "p",
				auth: "a",
				slug: "okki-test",
			},
		],
	});
	const service = new MailPushService(
		db as never,
		{
			send: async (...args: unknown[]) => sent.push(args),
		} as unknown as MailPushTransport,
	);
	expect(await service.notifyNewMail("owner", mail)).toBe(0);
	expect(sent).toHaveLength(0);
});

test("every device receives sender, subject, unread count and its own mail link", async () => {
	enable();
	const sent: {
		configuration: unknown;
		target: { endpoint: string };
		payload: Record<string, unknown>;
	}[] = [];
	const { db } = database({
		unread: 21,
		subscriptions: [
			{
				id: "one",
				endpoint: "https://fcm.googleapis.com/fcm/send/one",
				p256dh: "p1",
				auth: "a1",
				slug: "okki-test",
			},
			{
				id: "two",
				endpoint: "https://fcm.googleapis.com/fcm/send/two",
				p256dh: "p2",
				auth: "a2",
				slug: "pangoo",
			},
		],
	});
	const service = new MailPushService(
		db as never,
		{
			send: (async (config, target, payload) => {
				sent.push({
					configuration: config,
					target,
					payload: JSON.parse(payload),
				});
			}) satisfies MailPushTransport["send"],
		} as unknown as MailPushTransport,
	);
	expect(await service.notifyNewMail("owner", mail)).toBe(2);
	expect(sent).toHaveLength(2);
	expect(sent[0]?.configuration).toEqual(configuration);
	expect(sent[0]?.payload).toMatchObject({
		title: "jack@pangoogroup.com",
		body: "Nitrifying Bacteria",
		unread: 21,
		url: "/okki-test/mail?thread=thread-1",
	});
	expect(sent[1]?.payload).toMatchObject({
		url: "/pangoo/mail?thread=thread-1",
	});
});

test("a sender name replaces the address and an empty subject stays readable", async () => {
	enable();
	const sent: Record<string, unknown>[] = [];
	const { db } = database({
		subscriptions: [
			{
				id: "one",
				endpoint: "https://fcm.googleapis.com/fcm/send/one",
				p256dh: "p",
				auth: "a",
				slug: "okki-test",
			},
		],
	});
	const service = new MailPushService(
		db as never,
		{
			send: (async (_config, _target, payload) => {
				sent.push(JSON.parse(payload));
			}) satisfies MailPushTransport["send"],
		} as unknown as MailPushTransport,
	);
	await service.notifyNewMail("owner", {
		...mail,
		fromName: "Jack",
		subject: "   ",
	});
	expect(sent[0]).toMatchObject({ title: "Jack", body: "无主题" });
});

test("expired subscriptions are dropped and repeated failures stay bounded", async () => {
	enable();
	const expired = database({
		subscriptions: [
			{
				id: "gone",
				endpoint: "https://fcm.googleapis.com/fcm/send/gone",
				p256dh: "p",
				auth: "a",
				slug: "okki-test",
			},
		],
	});
	const expiredService = new MailPushService(
		expired.db as never,
		{
			send: async () => {
				throw Object.assign(new Error("gone"), { statusCode: 410 });
			},
		} as unknown as MailPushTransport,
	);
	expect(await expiredService.notifyNewMail("owner", mail)).toBe(0);
	expect(expired.deleted).toEqual(["gone"]);

	const failing = database({
		subscriptions: [
			{
				id: "flaky",
				endpoint: "https://fcm.googleapis.com/fcm/send/flaky",
				p256dh: "p",
				auth: "a",
				slug: "okki-test",
			},
		],
	});
	const failingService = new MailPushService(
		failing.db as never,
		{
			send: async () => {
				throw Object.assign(new Error("down"), { statusCode: 500 });
			},
		} as unknown as MailPushTransport,
	);
	expect(await failingService.notifyNewMail("owner", mail)).toBe(0);
	expect(failing.incremented).toEqual(["flaky"]);
	expect(failing.deleted).toEqual(["flaky"]);
});

test("only known push services and https endpoints are accepted", async () => {
	enable();
	const { db } = database();
	const service = new MailPushService(
		db as never,
		{ send: async () => undefined } as unknown as MailPushTransport,
	);
	const rejected: string[] = [];
	for (const endpoint of [
		"http://fcm.googleapis.com/fcm/send/x",
		"https://127.0.0.1/push",
		"https://evil.example.test/push",
	]) {
		try {
			await service.subscribe("owner", {
				endpoint,
				p256dh: "p",
				auth: "a",
				slug: "okki-test",
			});
		} catch (error) {
			rejected.push(String((error as Error).message));
		}
	}
	expect(rejected).toEqual([
		"Unsupported push endpoint.",
		"Unsupported push endpoint.",
		"Unsupported push endpoint.",
	]);
	await expect(
		service.subscribe("owner", {
			endpoint: "https://fcm.googleapis.com/fcm/send/ok",
			p256dh: "p",
			auth: "a",
			slug: "okki-test",
		}),
	).resolves.toEqual({ subscribed: true });
});

test("a stored subscription outside the allowlist is never contacted", async () => {
	enable();
	const sent: unknown[] = [];
	const { db } = database({
		subscriptions: [
			{
				id: "bad",
				endpoint: "https://evil.example.test/push",
				p256dh: "p",
				auth: "a",
				slug: "okki-test",
			},
		],
	});
	const service = new MailPushService(
		db as never,
		{
			send: async (...args: unknown[]) => sent.push(args),
		} as unknown as MailPushTransport,
	);
	expect(await service.notifyNewMail("owner", mail)).toBe(0);
	expect(sent).toHaveLength(0);
});
