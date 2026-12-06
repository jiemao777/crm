import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { auth, type Session } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import type { AccessAction } from "@crm/db/access-policy";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	UnauthorizedException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { AccessService } from "../src/access/access.service";
import { CustomerAnalysisService } from "../src/companies/customer-analysis.service";
import { validateEnv } from "../src/config/env.validation";
import { MailWorkService } from "../src/mail-work/mail-work.service";
import { ProductImageController } from "../src/products/product-image.controller";
import { QuotationsService } from "../src/quotations/quotations.service";

afterEach(() => mock.restore());

const request = { headers: { cookie: "session=fixture" } } as Request;
const response = {} as Response;

function images(role: string | null, ...actions: AccessAction[]) {
	const membership = mock(async () => (role ? { role } : null));
	const db = {
		member: { findUnique: membership },
		user: { findUnique: async () => ({ disabledAt: null }) },
	} as unknown as Db;
	const authenticate = spyOn(auth.api, "getSession").mockResolvedValue({
		user: { id: "rep" },
	} as Session);
	const lookupGrants = spyOn(
		AccessService.prototype,
		"effective",
	).mockResolvedValue({
		enabled: true,
		grants: actions.map((action) => ({
			resource: "product",
			action,
			scope: "all",
		})),
	} as never);
	return {
		controller: new ProductImageController(db),
		authenticate,
		lookupGrants,
		membership,
	};
}

test("product images reject revoked sessions without using the cookie cache", async () => {
	const { controller, authenticate, membership } = images("member", "read");
	authenticate.mockResolvedValue(null);
	for (const call of [
		() => controller.upload(request),
		() => controller.read("key", undefined, request, response),
	]) {
		await expect(call()).rejects.toBeInstanceOf(UnauthorizedException);
	}
	expect(authenticate).toHaveBeenCalledTimes(2);
	expect(authenticate).toHaveBeenCalledWith(
		expect.objectContaining({
			query: { disableCookieCache: true },
		}),
	);
	expect(membership).not.toHaveBeenCalled();
});

test("product image reads reject non-members and members without product read access", async () => {
	const outsider = images(null, "read");
	await expect(
		outsider.controller.read("key", undefined, request, response),
	).rejects.toBeInstanceOf(ForbiddenException);
	expect(outsider.lookupGrants).not.toHaveBeenCalled();
	const member = images("member", "update");
	await expect(
		member.controller.read("key", undefined, request, response),
	).rejects.toBeInstanceOf(ForbiddenException);
});

test("product image uploads require either product create or update permission", async () => {
	const { controller, lookupGrants } = images("member", "read");
	await expect(controller.upload(request)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	const old = process.env.PRODUCT_IMAGE_STORAGE_DIR;
	delete process.env.PRODUCT_IMAGE_STORAGE_DIR;
	try {
		await expect(
			controller.read("key", undefined, request, response),
		).rejects.toThrow("产品图片存储尚未配置");
		for (const action of ["create", "update"] as const) {
			lookupGrants.mockResolvedValue({
				enabled: true,
				grants: [{ resource: "product", action, scope: "all" }],
			} as never);
			await expect(controller.upload(request)).rejects.toThrow(
				"产品图片存储尚未配置",
			);
		}
	} finally {
		if (old !== undefined) process.env.PRODUCT_IMAGE_STORAGE_DIR = old;
	}
});

function mailBatch(stale?: string) {
	const commits: string[][] = [];
	const locks: string[][] = [];
	const versions = new Map<string, number>();
	const transaction = mock(async (run: (tx: unknown) => Promise<unknown>) => {
		const updates: string[] = [];
		const locked: string[] = [];
		locks.push(locked);
		const result = await run({
			member: {
				findUnique: async () => ({ role: "member" }),
				findFirst: async () => ({ role: "member" }),
			},
			user: { findUnique: async () => ({ disabledAt: null }) },
			emailMessage: {
				count: async ({ where }: { where: { AND?: unknown } }) =>
					where.AND ? 0 : 1,
				findFirst: async () => null,
			},
			mailWork: {
				findUnique: async ({ where }: { where: { threadId: string } }) => ({
					...where,
					ownerId: "rep",
					status: "WAITING",
					version:
						where.threadId === stale ? 1 : (versions.get(where.threadId) ?? 0),
					snoozedUntil: null,
					followUpAt: null,
				}),
				update: async ({
					where,
					data,
				}: {
					where: { threadId: string };
					data: { status: string; snoozedUntil: Date | null };
				}) => {
					updates.push(where.threadId);
					return { ...where, ...data, updatedAt: new Date(), followUpAt: null };
				},
			},
			mailWorkEvent: { create: async () => {} },
			$queryRaw: async (_: TemplateStringsArray, threadId: string) =>
				locked.push(threadId),
		});
		for (const id of updates) versions.set(id, (versions.get(id) ?? 0) + 1);
		commits.push(updates);
		return result;
	});
	const service = new MailWorkService({
		$transaction: transaction,
	} as unknown as Db);
	const items = Array.from({ length: 203 }, (_, index) => ({
		threadId: String(index).padStart(3, "0"),
		expectedVersion: 0,
	})).reverse();
	return { service, items, commits, locks, transaction };
}

test("pending mail updates take at most 100 ordered locks per transaction", async () => {
	const { service, items, locks, commits } = mailBatch();
	expect(await service.changePending({ items, action: "done" }, "rep")).toEqual(
		{ changed: 203 },
	);
	expect(locks.map((chunk) => chunk.length)).toEqual([100, 100, 3]);
	expect(commits).toEqual(locks);
	expect(commits.flat()).toEqual(items.map((item) => item.threadId).reverse());
});

test("a later stale mail item rolls back its chunk, reports committed work and prevents stale replays", async () => {
	const { service, items, commits, locks } = mailBatch("102");
	const input = { items, action: "done" as const };
	await expect(service.changePending(input, "rep")).rejects.toThrow(
		"100 of 203 conversations were updated",
	);
	expect(commits.map((chunk) => chunk.length)).toEqual([100]);
	expect(locks.map((chunk) => chunk.length)).toEqual([100, 3]);
	await expect(service.changePending(input, "rep")).rejects.toBeInstanceOf(
		ConflictException,
	);
	expect(commits).toHaveLength(1);
	await expect(
		service.changePending(
			{
				items: [
					{ threadId: "duplicate", expectedVersion: 0 },
					{ threadId: "duplicate", expectedVersion: 0 },
				],
				action: "done",
			},
			"rep",
		),
	).rejects.toBeInstanceOf(BadRequestException);
	expect(locks).toHaveLength(3);
});

test("mail assignees use one access query over messages visible to the actor", async () => {
	const count = mock(async () => 1);
	const eligible = [{ id: "rep", name: "Rep" }];
	const lookup = mock(
		async (strings: TemplateStringsArray, ...values: unknown[]) => {
			const query = Prisma.sql(strings, ...values);
			expect(query.text).toContain('"m"."syncedByUserId" = candidate."userId"');
			expect(query.text).toContain('"recipientId" = candidate."userId"');
			expect(query.text).toContain('"providerDeletedAt" IS NULL');
			expect(query.text).toContain("IS NOT TRUE");
			expect(query.values).toContain("rep");
			expect(query.values).toContain("thread");
			expect(query.values).not.toContain("\0");
			return eligible;
		},
	);
	const service = new MailWorkService({
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		emailMessage: { count },
		$queryRaw: lookup,
	} as unknown as Db);
	expect(await service.assignees("thread", "rep")).toEqual(eligible);
	expect(count).toHaveBeenCalledTimes(1);
	expect(lookup).toHaveBeenCalledTimes(1);
});

test("filtered quotations fetch exchange rates once across multiple row batches", async () => {
	const today = new Date();
	const findMany = mock()
		.mockResolvedValueOnce(
			Array.from({ length: 200 }, (_, index) => ({
				id: String(index),
				currency: "USD",
				total: 10,
				createdAt: today,
			})),
		)
		.mockResolvedValueOnce([
			{ id: "last", currency: "EUR", total: 20, createdAt: today },
		]);
	const rates = mock(async () => [
		{ currency: "USD", effectiveDate: today, rate: new Prisma.Decimal(700) },
		{ currency: "EUR", effectiveDate: today, rate: new Prisma.Decimal(800) },
	]);
	const service = new QuotationsService({
		quotation: { findMany },
		orderExchangeRate: { findMany: rates },
	} as unknown as Db);
	const result = await service.list({
		status: "OK",
		q: "",
		page: 3,
		pageSize: 100,
	});
	expect(findMany).toHaveBeenCalledTimes(2);
	expect(rates).toHaveBeenCalledTimes(1);
	expect(result.total).toBe(201);
	expect(result.rows.map(({ id, rate }) => [id, rate.currentRate])).toEqual([
		["last", "800.0000"],
	]);
});

test.each([
	"network",
	"timeout",
	"bad HTTP status",
	"invalid JSON",
	"invalid report",
])(
	"customer analysis converts %s failures into AI_UNAVAILABLE without writing a report",
	async (failure) => {
		const save = mock();
		const service = new CustomerAnalysisService({
			appSetting: { findUnique: async () => ({ aiEnabled: true }) },
			$executeRaw: save,
		} as unknown as Db);
		spyOn(
			service as unknown as { material: () => Promise<unknown> },
			"material",
		).mockResolvedValue({ evidence: [{}] });
		const upstream = spyOn(globalThis, "fetch");
		if (failure === "network")
			upstream.mockRejectedValueOnce(new TypeError("Network failure"));
		else if (failure === "timeout")
			upstream.mockRejectedValueOnce(
				new DOMException("Timed out", "TimeoutError"),
			);
		else if (failure === "bad HTTP status")
			upstream.mockResolvedValueOnce(
				new globalThis.Response(null, { status: 502 }),
			);
		else if (failure === "invalid JSON")
			upstream.mockResolvedValueOnce(new globalThis.Response("invalid json"));
		else upstream.mockResolvedValueOnce(globalThis.Response.json({}));

		const original = process.env.AGENT_BRIDGE_SECRET;
		process.env.AGENT_BRIDGE_SECRET = "bridge-unit-key";
		try {
			await expect(
				service.generate("rep", { id: "company", language: "en" }),
			).rejects.toMatchObject({ status: 503, message: "AI_UNAVAILABLE" });
			expect(upstream).toHaveBeenCalledTimes(1);
			expect(save).not.toHaveBeenCalled();
		} finally {
			if (original === undefined) delete process.env.AGENT_BRIDGE_SECRET;
			else process.env.AGENT_BRIDGE_SECRET = original;
		}
	},
);

test("auth URL and the legacy model are optional typed settings", () => {
	const base = {
		DATABASE_URL: "local-test-database",
		BETTER_AUTH_SECRET: "x".repeat(32),
		ALLOWED_SIGN_IN: "example.test",
	};
	expect(validateEnv(base).BETTER_AUTH_URL).toBeUndefined();
	expect(validateEnv(base).ZAI_MODEL).toBeUndefined();
	expect(
		validateEnv({
			...base,
			BETTER_AUTH_URL: "http://localhost:3001",
			ZAI_MODEL: "test-model",
		}),
	).toMatchObject({
		BETTER_AUTH_URL: "http://localhost:3001",
		ZAI_MODEL: "test-model",
	});
	expect(() =>
		validateEnv({ ...base, BETTER_AUTH_URL: "ftp://example.test" }),
	).toThrow("Invalid environment configuration");
});
