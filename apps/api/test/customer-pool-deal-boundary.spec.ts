import { expect, test } from "bun:test";
import { type Db, Prisma } from "@crm/db";
import { NotFoundException } from "@nestjs/common";
import {
	assertDealAccess,
	assertPaymentAccess,
	assertQuotationAccess,
	assertSalesOrderAccess,
	assertSampleAccess,
} from "../src/crm/access";
import {
	dealCreateInput,
	dealListInput,
	orderCreateInput,
	paymentCreateInput,
	quotationCreateInput,
	sampleCreateInput,
} from "../src/deals/deals.contracts";
import { DealsService } from "../src/deals/deals.service";

test("ordinary inquiry lists, aggregates and details exclude public-pool companies without request context", async () => {
	let reads = 0;
	const check = (args: { where: { AND?: unknown[] } }) => {
		reads += 1;
		expect(args.where.AND).toContainEqual({
			company: { is: { poolState: "PRIVATE" } },
		});
	};
	const db = {
		deal: {
			findMany: async (args: { where: { AND?: unknown[] } }) => {
				check(args);
				return [];
			},
			count: async (args: { where: { AND?: unknown[] } }) => {
				check(args);
				return 0;
			},
			groupBy: async (args: { where: { AND?: unknown[] } }) => {
				check(args);
				return [];
			},
			findUnique: async (args: { where: unknown }) => {
				expect(args.where).toEqual({
					id: "public-deal",
					company: { is: { poolState: "PRIVATE" } },
				});
				return null;
			},
		},
	} as unknown as Db;
	const service = new DealsService(db, null as never, null as never);
	const result = await service.list(dealListInput.parse({}));
	expect(result.rows).toEqual([]);
	expect(result.total).toBe(0);
	expect(result.openValue).toEqual([]);
	expect(reads).toBeGreaterThan(5);
	await expect(service.byId("public-deal")).rejects.toBeInstanceOf(
		NotFoundException,
	);
	await expect(
		assertDealAccess(db, "actor", "public-deal"),
	).rejects.toBeInstanceOf(NotFoundException);
});

test("quotation mutations and inquiry deletion recheck access before transaction reads, writes or conversion receipts", async () => {
	let transactions = 0;
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		$queryRaw: async () => [{ available: false }],
		quotation: { findUnique: async () => null },
		deal: { findUnique: async () => null },
	};
	const db = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		quotation: {
			findUnique: async () => ({
				id: "quote",
				dealId: "deal",
				deal: { ownerId: "actor" },
			}),
		},
		deal: {
			findUnique: async () => ({
				id: "deal",
				ownerId: "actor",
				currency: "USD",
			}),
		},
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			transactions += 1;
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const service = new DealsService(db, null as never, null as never);
	await expect(
		service.updateQuotation("quote", {}, "actor"),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		service.convertQuotationToOrder("quote", "actor"),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		service.setQuotationStatus("quote", "SENT", "actor"),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		service.createQuotation(
			quotationCreateInput.parse({
				dealId: "deal",
				items: [{ productName: "product", quantity: 1, unitPriceCents: 100 }],
			}),
			"actor",
		),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(service.delete("deal", "actor")).rejects.toBeInstanceOf(
		NotFoundException,
	);
	await expect(
		service.setStage({ id: "deal", stage: "CONTACTED" }, "actor"),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		service.update("deal", { name: "changed" }, "actor"),
	).rejects.toBeInstanceOf(NotFoundException);
	expect(transactions).toBe(7);
});

test("reassigning an inquiry rejects a target company that entered the pool before the transaction", async () => {
	let writes = 0;
	const membership = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
	};
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		$queryRaw: async () => [{ available: false }],
		...membership,
		deal: {
			findUnique: async () => ({ id: "deal", ownerId: "actor" }),
			update: async () => {
				writes += 1;
			},
		},
		company: {
			findUnique: async (args: { where: unknown }) => {
				expect(args.where).toEqual({ id: "target", poolState: "PRIVATE" });
				return null;
			},
		},
	};
	const db = {
		...membership,
		deal: { findUnique: async () => ({ id: "deal", ownerId: "actor" }) },
		company: { findUnique: async () => ({ id: "target", ownerId: "actor" }) },
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const service = new DealsService(db, null as never, null as never);
	await expect(
		service.update("deal", { companyId: "target" }, "actor"),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		service.create(
			dealCreateInput.parse({
				name: "new",
				companyId: "target",
				ownerId: "actor",
			}),
			"actor",
		),
	).rejects.toBeInstanceOf(NotFoundException);
	expect(writes).toBe(0);
});

test("stage changes use transaction state for history and skip side effects on unchanged stages", async () => {
	let stage = "NEW_INQUIRY";
	let writes = 0;
	let touches = 0;
	let notifications = 0;
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		$queryRaw: async () => [{ available: false }],
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		deal: {
			findUnique: async (args: { where: unknown }) => {
				expect(args.where).toEqual({
					id: "deal",
					company: { is: { poolState: "PRIVATE" } },
				});
				return { id: "deal", ownerId: "actor", companyId: "company", stage };
			},
			update: async (args: { where: unknown; data: { stage: string } }) => {
				expect(args.where).toEqual({
					id: "deal",
					company: { is: { poolState: "PRIVATE" } },
				});
				writes += 1;
				stage = args.data.stage;
				return { id: "deal", stage };
			},
		},
		activity: {
			create: async (args: { data: { meta: unknown; companyId: string } }) => {
				writes += 1;
				expect(args.data.meta).toEqual({
					from: "NEW_INQUIRY",
					to: "CONTACTED",
				});
				expect(args.data.companyId).toBe("company");
			},
		},
	};
	const db = {
		...tx,
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const service = new DealsService(
		db,
		{
			touch: async () => {
				touches += 1;
			},
		} as never,
		{
			inquiryChanged: async () => {
				notifications += 1;
			},
		} as never,
	);
	expect(
		await service.setStage({ id: "deal", stage: "CONTACTED" }, "actor"),
	).toEqual({ id: "deal", stage: "CONTACTED", changed: true });
	expect(
		await service.setStage({ id: "deal", stage: "CONTACTED" }, "actor"),
	).toEqual({ id: "deal", stage: "CONTACTED", changed: false });
	expect(writes).toBe(2);
	expect(touches).toBe(1);
	expect(notifications).toBe(1);
});

test("quotation defaults are read inside the authorized transaction", async () => {
	let writes = 0;
	const membership = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
	};
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		$queryRaw: async () => [{ available: false }],
		...membership,
		$executeRaw: async () => 0,
		deal: {
			findUnique: async () => ({
				id: "deal",
				ownerId: "actor",
				currency: "EUR",
				incoterm: "FOB",
				originPort: "fresh port",
				destinationPort: null,
				paymentTerms: "fresh terms",
			}),
			update: async (args: { data: { currency: string } }) => {
				writes += 1;
				expect(args.data.currency).toBe("EUR");
			},
		},
		quotation: {
			findFirst: async () => null,
			create: async (args: {
				data: {
					currency: string;
					exchangeRate: string;
					originPort: string;
					paymentTerms: string;
					total: unknown;
				};
			}) => {
				writes += 1;
				expect(args.data.currency).toBe("EUR");
				expect(args.data.exchangeRate).toBe("750");
				expect(args.data.originPort).toBe("fresh port");
				expect(args.data.paymentTerms).toBe("fresh terms");
				return {
					id: "quote",
					quoteNumber: "Q-test",
					total: new Prisma.Decimal(String(args.data.total)),
				};
			},
		},
		orderExchangeRate: {
			findFirst: async () => ({ rate: new Prisma.Decimal(750) }),
		},
	};
	const db = {
		...membership,
		deal: {
			findUnique: async (args: { select: Record<string, boolean> }) => {
				expect(args.select.currency).toBeUndefined();
				return { id: "deal", ownerId: "actor" };
			},
		},
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const service = new DealsService(db, null as never, null as never);
	const result = await service.createQuotation(
		quotationCreateInput.parse({
			dealId: "deal",
			items: [{ productName: "product", quantity: 1, unitPriceCents: 100 }],
		}),
		"actor",
	);
	expect(result.totalCents).toBe(100);
	expect(writes).toBe(2);
});

test("related creation rechecks private-state access inside the serializable transaction", async () => {
	let writes = 0;
	let transactions = 0;
	const tx = {
		customerPoolSettings: { findUnique: async () => null },
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => null },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		$queryRaw: async () => [{ available: false }],
		deal: { findUnique: async () => null },
		salesOrder: {
			findUnique: async () => null,
			findFirst: async ({ where }: { where: unknown }) => {
				expect(where).toEqual({
					id: "order",
					legacySource: "FUMENG",
					legacyOwnerId: "actor",
				});
				return null;
			},
			create: async () => {
				writes += 1;
			},
		},
		sample: {
			create: async () => {
				writes += 1;
			},
		},
		payment: {
			create: async () => {
				writes += 1;
			},
		},
	};
	const db = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: { findUnique: async () => ({ disabledAt: null }) },
		deal: { findUnique: async () => ({ id: "deal", ownerId: "actor" }) },
		salesOrder: {
			findUnique: async () => ({
				id: "order",
				dealId: "deal",
				deal: { ownerId: "actor" },
			}),
		},
		$transaction: async (
			operation: (client: typeof tx) => Promise<unknown>,
			options: unknown,
		) => {
			transactions += 1;
			expect(options).toEqual({ isolationLevel: "Serializable" });
			return operation(tx);
		},
	} as unknown as Db;
	const service = new DealsService(db, null as never, null as never);
	await expect(
		service.createSample(
			sampleCreateInput.parse({
				dealId: "deal",
				product: "sample",
				quantity: 1,
			}),
			"actor",
		),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		service.createOrder(
			orderCreateInput.parse({
				dealId: "deal",
				currency: "USD",
				items: [{ description: "product", quantity: 1, unitPrice: 1 }],
			}),
			"actor",
		),
	).rejects.toBeInstanceOf(NotFoundException);
	await expect(
		service.createPayment(
			paymentCreateInput.parse({
				orderId: "order",
				kind: "DEPOSIT",
				amountCents: 100,
			}),
			"actor",
		),
	).rejects.toBeInstanceOf(NotFoundException);
	expect(transactions).toBe(3);
	expect(writes).toBe(0);
});

test("sample, order and payment guards respect their customer boundaries", async () => {
	const direct = {
		deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
	};
	let denied = 0;
	const related = {
		findMany: async (args: { where: unknown }) => {
			expect(args.where).toEqual({
				dealId: "public-deal",
				archivedAt: null,
				...direct,
			});
			return [];
		},
		findUnique: async (args: { where: unknown }) => {
			denied += 1;
			expect(args.where).toEqual({ id: "record", ...direct });
			return null;
		},
	};
	const db = {
		quotation: {
			...related,
			findUnique: async (args: { where: unknown }) => {
				denied += 1;
				expect(args.where).toEqual({
					id: "record",
					company: { is: { poolState: "PRIVATE" } },
				});
				return null;
			},
		},
		sample: related,
		salesOrder: {
			findMany: async (args: { where: unknown }) => {
				expect(args.where).toEqual({
					AND: [
						{ dealId: "public-deal" },
						{ company: { is: { poolState: "PRIVATE" } }, legacySource: null },
					],
				});
				return [];
			},
			findUnique: async (args: { where: unknown }) => {
				denied += 1;
				expect(args.where).toEqual({
					id: "record",
					legacySource: null,
					company: { is: { poolState: "PRIVATE" } },
				});
				return null;
			},
		},
		payment: {
			findUnique: async (args: { where: unknown }) => {
				denied += 1;
				expect(args.where).toEqual({
					id: "record",
					order: {
						is: {
							legacySource: null,
							company: { is: { poolState: "PRIVATE" } },
						},
					},
				});
				return null;
			},
		},
	} as unknown as Db;
	const service = new DealsService(db, null as never, null as never);
	expect(await service.samples("public-deal")).toEqual([]);
	expect(await service.orders("public-deal")).toEqual([]);
	for (const guard of [
		assertQuotationAccess,
		assertSampleAccess,
		assertSalesOrderAccess,
		assertPaymentAccess,
	])
		await expect(guard(db, "actor", "record")).rejects.toBeInstanceOf(
			NotFoundException,
		);
	expect(denied).toBe(4);
});
