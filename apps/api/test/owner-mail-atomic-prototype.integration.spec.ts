import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import { OwnerMailAtomicPrototype } from "./support/owner-mail-atomic-prototype";

const engine = new OwnerMailAtomicPrototype(db);
const prefix = randomUUID();
const source = `${prefix}-source`,
	a = `${prefix}-a`,
	b = `${prefix}-b`,
	c = `${prefix}-c`;
beforeAll(async () => {
	await engine.install();
	for (const id of [source, a, b, c])
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test`, emailVerified: true },
		});
});
afterAll(async () => {
	await db.$disconnect();
});

async function fixture() {
	const company = await db.company.create({
		data: { name: randomUUID(), ownerId: a, poolState: "PRIVATE" },
	});
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: randomUUID(),
			companyId: company.id,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	const message = await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: randomUUID(),
			syncedByUserId: source,
			direction: "INBOUND",
			fromEmail: "customer@example.test",
			recipients: [],
			sentAt: new Date(),
		},
	});
	await db.emailMessageSync.createMany({
		data: [
			{ messageId: message.id, userId: source, source: "import" },
			{
				messageId: message.id,
				userId: a,
				source: "crm-distribution",
				inbox: true,
				direction: "INBOUND",
				providerSent: false,
			},
		],
	});
	await db.mailDistribution.create({
		data: { actorId: source, recipientId: a, messageId: message.id },
	});
	await db.mailPersonalState.create({
		data: { userId: a, messageId: message.id, isRead: true, starred: false },
	});
	return {
		messageId: message.id,
		request: {
			id: randomUUID(),
			companyId: company.id,
			oldOwner: a,
			newOwner: b,
			sourceOwner: source,
		},
	};
}
async function visible(userId: string, id: string) {
	return db.emailMessage.count({
		where: { id, AND: [ownMailMessages(userId)] },
	});
}

test("atomic transfer revokes CRM access, keeps source and marks target read; exact rollback", async () => {
	const f = await fixture();
	const old = await db.emailMessageSync.findMany({
		where: { messageId: f.messageId },
		orderBy: { id: "asc" },
	});
	expect(await engine.execute(f.request)).toBe("applied");
	expect(await visible(a, f.messageId)).toBe(0);
	expect(await visible(b, f.messageId)).toBe(1);
	expect(await visible(source, f.messageId)).toBe(1);
	expect(
		(
			await db.mailPersonalState.findUniqueOrThrow({
				where: { userId_messageId: { userId: b, messageId: f.messageId } },
			})
		).isRead,
	).toBe(true);
	expect(await engine.rollback(f.request.id)).toBe("reverted");
	expect(
		await db.emailMessageSync.findMany({
			where: { messageId: f.messageId },
			orderBy: { id: "asc" },
		}),
	).toEqual(old);
	expect(await visible(b, f.messageId)).toBe(0);
	expect(await engine.rollback(f.request.id)).toBe("already-reverted");
});

test("interruption after revoke and before commit rolls back; fresh worker resumes request", async () => {
	for (const fail of ["after-revoke", "before-commit"] as const) {
		const f = await fixture();
		await expect(engine.execute({ ...f.request, fail })).rejects.toThrow(
			"Injected interruption",
		);
		expect(await visible(a, f.messageId)).toBe(1);
		expect(await visible(b, f.messageId)).toBe(0);
		expect(
			(
				await db.company.findUniqueOrThrow({
					where: { id: f.request.companyId },
				})
			).ownerId,
		).toBe(a);
		const restarted = new OwnerMailAtomicPrototype(db);
		expect(await restarted.execute(f.request)).toBe("applied");
	}
});

test("competing A to B and A to C transfers commit only one recipient", async () => {
	const f = await fixture();
	const result = await Promise.allSettled([
		engine.execute(f.request),
		engine.execute({ ...f.request, id: randomUUID(), newOwner: c }),
	]);
	expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect(await visible(a, f.messageId)).toBe(0);
	expect(
		(await visible(b, f.messageId)) + (await visible(c, f.messageId)),
	).toBe(1);
});

test("replayed request is idempotent", async () => {
	const f = await fixture();
	await engine.execute(f.request);
	expect(await engine.execute(f.request)).toBe("already-applied");
	expect(
		await db.mailDistribution.count({
			where: { messageId: f.messageId, recipientId: b },
		}),
	).toBe(1);
});

test("retention and original personal copies preserve independent access", async () => {
	const retained = await fixture();
	await engine.execute({ ...retained.request, retain: true });
	expect(await visible(a, retained.messageId)).toBe(1);
	const original = await fixture();
	await db.emailMessageSync.create({
		data: { messageId: original.messageId, userId: a, source: "imap" },
	});
	await engine.execute(original.request);
	expect(await visible(a, original.messageId)).toBe(1);
	expect(
		await db.emailMessageSync.count({
			where: {
				messageId: original.messageId,
				userId: a,
				source: "crm-distribution",
			},
		}),
	).toBe(0);
});

test("dependency conflict blocks transfer and later personal changes block rollback", async () => {
	const blocked = await fixture();
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: a, messageId: blocked.messageId } },
		data: { starred: true },
	});
	await expect(engine.execute(blocked.request)).rejects.toThrow(
		"Dependency conflict",
	);
	expect(await visible(a, blocked.messageId)).toBe(1);
	const changed = await fixture();
	await engine.execute(changed.request);
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: b, messageId: changed.messageId } },
		data: { isRead: false },
	});
	await expect(engine.rollback(changed.request.id)).rejects.toThrow(
		"Rollback conflict",
	);
	expect(await visible(b, changed.messageId)).toBe(1);
});

test("later transfer prevents stale rollback", async () => {
	const f = await fixture();
	await engine.execute(f.request);
	await engine.execute({
		...f.request,
		id: randomUUID(),
		oldOwner: b,
		newOwner: c,
	});
	await expect(engine.rollback(f.request.id)).rejects.toThrow(
		"Rollback conflict",
	);
	expect(await visible(b, f.messageId)).toBe(0);
	expect(await visible(c, f.messageId)).toBe(1);
});

test("terminated worker releases its transaction; a new process can retry safely", async () => {
	const f = await fixture();
	const directory = mkdtempSync(join(tmpdir(), "owned-transfer-"));
	const signal = join(directory, "ready");
	const child = spawn(
		process.execPath,
		["run", "test/support/owner-mail-crash-worker.ts"],
		{
			cwd: process.cwd(),
			env: {
				...process.env,
				OWNED_TRANSFER_REQUEST: JSON.stringify(f.request),
				OWNED_TRANSFER_SIGNAL: signal,
			},
			windowsHide: true,
			stdio: "ignore",
		},
	);
	const exited = new Promise<void>((resolve) =>
		child.once("exit", () => resolve()),
	);
	try {
		const deadline = Date.now() + 10000;
		while (
			!existsSync(signal) &&
			Date.now() < deadline &&
			child.exitCode === null
		)
			await Bun.sleep(25);
		expect(existsSync(signal)).toBe(true);
		expect(await visible(a, f.messageId)).toBe(1);
		expect(await visible(b, f.messageId)).toBe(0);
		child.kill("SIGKILL");
		await exited;
		expect(await new OwnerMailAtomicPrototype(db).execute(f.request)).toBe(
			"applied",
		);
		expect(await visible(a, f.messageId)).toBe(0);
		expect(await visible(b, f.messageId)).toBe(1);
	} finally {
		if (child.exitCode === null) {
			child.kill("SIGKILL");
			await exited;
		}
		rmSync(signal, { force: true });
		const { rmdirSync } = await import("node:fs");
		rmdirSync(directory);
	}
}, 20000);

test("target original copy survives both transfer and precise rollback", async () => {
	const f = await fixture();
	const original = await db.emailMessageSync.create({
		data: { messageId: f.messageId, userId: b, source: "imap" },
	});
	await engine.execute(f.request);
	await engine.rollback(f.request.id);
	expect(
		await db.emailMessageSync.findUnique({ where: { id: original.id } }),
	).toEqual(original);
	expect(await visible(a, f.messageId)).toBe(1);
	expect(await visible(b, f.messageId)).toBe(1);
});

test("A to B to A uses fresh receipts and cannot roll back the superseded transfer", async () => {
	const f = await fixture();
	await engine.execute(f.request);
	await engine.execute({
		...f.request,
		id: randomUUID(),
		oldOwner: b,
		newOwner: a,
	});
	expect(await visible(a, f.messageId)).toBe(1);
	expect(await visible(b, f.messageId)).toBe(0);
	await expect(engine.rollback(f.request.id)).rejects.toThrow(
		"Rollback conflict",
	);
});

test("missing source and disabled target fail without moving ownership", async () => {
	const f = await fixture();
	await db.emailMessageSync.updateMany({
		where: { messageId: f.messageId, userId: source },
		data: { providerDeletedAt: new Date() },
	});
	await expect(engine.execute(f.request)).rejects.toThrow(
		"Source coverage conflict",
	);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.request.companyId } }))
			.ownerId,
	).toBe(a);
	const g = await fixture();
	await db.user.update({ where: { id: c }, data: { disabledAt: new Date() } });
	await expect(engine.execute({ ...g.request, newOwner: c })).rejects.toThrow(
		"Disabled recipient",
	);
	await db.user.update({ where: { id: c }, data: { disabledAt: null } });
});

test("request reuse with a different retention rule is rejected", async () => {
	const f = await fixture();
	await engine.execute(f.request);
	await expect(engine.execute({ ...f.request, retain: true })).rejects.toThrow(
		"Request conflict",
	);
});
