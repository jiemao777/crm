import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	mock,
	spyOn,
	test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { WORKSPACE_ID } from "@crm/auth";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { MailSalesAnalysisService } from "../src/agent/mail-sales-analysis.service";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

let restoreWorkspace: (() => Promise<void>) | undefined;
const enabled =
	isOwnedTestDatabase() || process.env.RUN_MAIL_SALES_INTEGRATION === "1";
const suffix = randomUUID();
const userId = `sales-history-${suffix}`;
const email = `buyer-${suffix}@example.test`;
let threadId: string;
let firstId: string;
let secondId: string;
let calls = 0;
let gate: (() => Promise<void>) | null = null;
let fail = false;

class FakeAnalysis extends MailSalesAnalysisService {
	protected override async generate() {
		calls++;
		await gate?.();
		if (fail) throw new Error("offline");
		return `analysis ${calls}`;
	}
}
const service = new FakeAnalysis(db, new AccessService(db));
const input = () => ({ messageId: firstId, kind: "analysis" as const });

describe.skipIf(!enabled)("durable mail sales history", () => {
	beforeAll(async () => {
		if (
			!isOwnedTestDatabase() &&
			!new URL(process.env.DATABASE_URL ?? "").pathname.startsWith(
				"/crm_ingcho_preview_",
			)
		)
			throw new Error("Explicit isolated preview required");
		if (isOwnedTestDatabase())
			restoreWorkspace = await createOwnedCustomerWorkspace();
		await db.user.create({
			data: {
				id: userId,
				name: "Sales history test",
				email: `${userId}@example.test`,
			},
		});
		await db.member.create({
			data: {
				id: randomUUID(),
				userId,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: suffix,
				subject: "History fixture",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messageCount: 2,
			},
		});
		threadId = thread.id;
		const createMessage = (index: number) =>
			db.emailMessage.create({
				data: {
					threadId,
					rfcMessageId: `${suffix}-${index}`,
					syncedByUserId: userId,
					fromEmail: email,
					direction: "INBOUND",
					recipients: [],
					subject: `Fixture ${index}`,
					body: `Request ${index}`,
					sentAt: new Date(Date.now() - index * 10000),
				},
			});
		firstId = (await createMessage(1)).id;
		secondId = (await createMessage(2)).id;
	});
	afterEach(() => {
		mock.restore();
		gate = null;
		fail = false;
	});
	afterAll(async () => {
		if (threadId)
			await db.emailThread.deleteMany({
				where: { id: threadId, rootMessageId: suffix },
			});
		await db.user.deleteMany({ where: { id: userId } });
		await restoreWorkspace?.();
	});
	const allow = () =>
		spyOn(AccessService.prototype, "assert").mockResolvedValue({
			enabled: true,
		} as never);

	test("refresh and another message from the same correspondent reuse the saved result", async () => {
		allow();
		const first = await service.ensure(input(), userId);
		const refreshed = await service.ensure(input(), userId);
		const switched = await service.ensure(
			{ ...input(), messageId: secondId },
			userId,
		);
		expect(calls).toBe(1);
		expect(refreshed.records[0]?.id).toBe(first.records[0]?.id);
		expect(switched.records[0]?.body).toBe(first.records[0]?.body);
		expect(first.records[0]?.sourceCount).toBe(2);
	});

	test("simultaneous regeneration shares one durable in-flight request", async () => {
		allow();
		let release!: () => void;
		let started!: () => void;
		const entered = new Promise<void>((resolve) => {
			started = resolve;
		});
		const waiting = new Promise<void>((resolve) => {
			release = resolve;
		});
		gate = async () => {
			started();
			await waiting;
		};
		const request = { ...input(), requestId: randomUUID() };
		const pending = service.ensure(request, userId);
		await entered;
		const duplicate = await service.ensure(request, userId);
		expect(
			duplicate.records.filter((entry) => entry.status === "pending"),
		).toHaveLength(1);
		release();
		const result = await pending;
		expect(calls).toBe(2);
		expect(
			result.records.filter((entry) => entry.status === "succeeded"),
		).toHaveLength(2);
	});

	test("a provider failure preserves successful history and does not auto retry forever", async () => {
		allow();
		fail = true;
		const failed = await service.ensure(
			{ ...input(), requestId: randomUUID() },
			userId,
		);
		const before = calls;
		await service.ensure(input(), userId);
		expect(calls).toBe(before);
		expect(failed.records[0]?.status).toBe("failed");
		expect(
			failed.records.filter((entry) => entry.status === "succeeded"),
		).toHaveLength(2);
	});

	test("new correspondence creates a new version while retaining old history", async () => {
		allow();
		await db.emailMessage.create({
			data: {
				threadId,
				rfcMessageId: `${suffix}-new`,
				syncedByUserId: userId,
				fromEmail: email,
				direction: "INBOUND",
				recipients: [],
				body: "New requirements",
				sentAt: new Date(),
			},
		});
		const result = await service.ensure(input(), userId);
		expect(result.records[0]?.status).toBe("succeeded");
		expect(result.records[0]?.sourceCount).toBe(3);
		expect(
			result.records.some(
				(entry) => !entry.current && entry.status === "succeeded",
			),
		).toBe(true);
	});

	test("revoked access blocks generation and saved history", async () => {
		spyOn(AccessService.prototype, "assert").mockRejectedValue(
			new ForbiddenException("revoked"),
		);
		const before = calls;
		await expect(service.ensure(input(), userId)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(calls).toBe(before);
	});

	test("revocation during generation never saves or returns the generated body", async () => {
		let allowed = true;
		spyOn(AccessService.prototype, "assert").mockImplementation(async () => {
			if (!allowed) throw new ForbiddenException("revoked");
			return { enabled: true } as never;
		});
		gate = async () => {
			allowed = false;
		};
		const requestId = randomUUID();
		await expect(
			service.ensure({ ...input(), requestId }, userId),
		).rejects.toBeInstanceOf(ForbiddenException);
		const record = await db.mailSalesAnalysis.findFirst({
			where: { userId },
			orderBy: { createdAt: "desc" },
		});
		expect(record?.status).toBe("failed");
		expect(record?.body).toBeNull();
	});
});
