import { describe, expect, it } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import { APP_AUTH } from "../agent/lib/app-auth";
import { fileMailThread } from "../agent/lib/mail-intake";
import { approveMailFiling } from "../agent/tools/file_mail_thread";

describe("agent mail intake", () => {
	it("denies unattended customer creation unless the mailbox enabled it", () => {
		const decision = approveMailFiling({
			session: {
				auth: {
					current: {
						...APP_AUTH,
						attributes: {
							taskKind: "mail-intake",
							emailThreadId: "thread-1",
							allowCreate: "false",
						},
					},
				},
			},
			toolInput: {
				threadId: "thread-1",
				category: "INQUIRY",
				evidence: "Buyer asked for a quote.",
				newCustomer: {
					name: "Buyer Imports",
					email: "buyer@example.test",
				},
			},
		} as never);

		expect(decision).toEqual({
			type: "denied",
			reason: "Customer creation is disabled for this mailbox task.",
		});
	});

	it("does not create a customer when the mailbox policy forbids it", async () => {
		const result = await fileMailThread(
			{
				threadId: "thread-1",
				category: "INQUIRY",
				evidence: "The buyer asked for a quotation.",
				newCustomer: {
					name: "Buyer Imports",
					email: "buyer@example.test",
				},
			},
			"member-1",
			false,
			{} as Db,
		);

		expect(result).toEqual({
			filed: false,
			reason: "Customer creation is disabled for this mailbox task.",
		});
	});

	it("classifies a thread without inventing a CRM link", async () => {
		let threadUpdate: Record<string, unknown> | undefined;
		let activityCreate: Record<string, unknown> | undefined;
		const client = {
			$executeRaw: async () => 0,
			$queryRaw: async () => [],
			user: { findUnique: async () => ({ id: "member-1" }) },
			member: { findUnique: async () => ({ id: "membership-1" }) },
			emailThread: {
				findFirst: async () => ({
					id: "thread-1",
					subject: "Newsletter",
					lastMessageAt: new Date("2026-08-24T10:00:00.000Z"),
					companyId: null,
					contactId: null,
					messages: [{ body: "August product newsletter" }],
				}),
				updateMany: async (args: { data: Record<string, unknown> }) => {
					threadUpdate = args.data;
					return { count: 1 };
				},
			},
			activity: {
				upsert: async (args: { create: Record<string, unknown> }) => {
					activityCreate = args.create;
					return { id: "activity-1" };
				},
			},
			$transaction: async (operation: (tx: Db) => Promise<unknown>) =>
				operation(client),
		} as unknown as Db;

		const result = await fileMailThread(
			{
				threadId: "thread-1",
				category: "PROMOTION",
				evidence: "The message calls itself a monthly newsletter.",
			},
			"member-1",
			false,
			client,
		);

		expect(result).toEqual({
			filed: true,
			threadId: "thread-1",
			category: "PROMOTION",
			companyId: null,
			contactId: null,
			created: false,
		});
		expect(threadUpdate).toEqual({
			category: "PROMOTION",
			companyId: null,
			contactId: null,
		});
		expect(activityCreate).toMatchObject({
			emailThreadId: "thread-1",
			meta: {
				synced: true,
				source: "mail-intake-agent",
				evidence: "The message calls itself a monthly newsletter.",
			},
		});
	});

	it("creates and links a customer only when the mailbox policy allows it", async () => {
		let blocked = false;
		let ambiguity: "contact" | "company" | null = null;
		let companyCreate: Record<string, unknown> | undefined;
		let contactCreate: Record<string, unknown> | undefined;
		let threadUpdate: Record<string, unknown> | undefined;
		const client = {
			customerCapacityLimit: { findUnique: async () => null },
			$executeRaw: async () => 0,
			$queryRaw: async (parts: TemplateStringsArray | Prisma.Sql) => {
				const sql = ("strings" in parts ? parts.strings : parts).join("");
				if (sql.includes("FROM company c WHERE c.id="))
					return [
						{
							customerType: "LEAD",
							name: "Owned unit fixture",
							contactEmails: [],
							contactPhones: [],
							contactSocial: [],
						},
					];
				if (sql.includes('FROM "company"'))
					return [{ maximum: "0", overflow: false }];
				if (sql.includes('INSERT INTO "customerNumberSequence"'))
					return [{ value: "1" }];
				return [];
			},
			accessAudit: { create: async () => ({ id: "receipt" }) },
			customerIntakeBlacklist: {
				findFirst: async () => (blocked ? { id: "rule" } : null),
			},
			user: { findUnique: async () => ({ id: "member-1" }) },
			member: { findUnique: async () => ({ id: "membership-1" }) },
			emailThread: {
				findFirst: async () => ({
					id: "thread-1",
					subject: "Quotation request",
					lastMessageAt: new Date("2026-08-24T10:00:00.000Z"),
					companyId: null,
					contactId: null,
					messages: [{ body: "Please quote 500 tumblers." }],
				}),
				updateMany: async (args: { data: Record<string, unknown> }) => {
					threadUpdate = args.data;
					return { count: 1 };
				},
			},
			company: {
				findMany: async () =>
					ambiguity === "company"
						? [{ id: "company-a" }, { id: "company-b" }]
						: [],
				create: async (args: { data: Record<string, unknown> }) => {
					companyCreate = args.data;
					return { id: "company-1" };
				},
				updateMany: async () => ({ count: 1 }),
			},
			contact: {
				findMany: async () =>
					ambiguity === "contact"
						? [{ id: "contact-a" }, { id: "contact-b" }]
						: [],
				create: async (args: { data: Record<string, unknown> }) => {
					contactCreate = args.data;
					return { id: "contact-1" };
				},
				updateMany: async () => ({ count: 1 }),
			},
			activity: { upsert: async () => ({ id: "activity-1" }) },
			$transaction: async (
				run: ((tx: unknown) => Promise<unknown>) | Promise<unknown>[],
			) => (Array.isArray(run) ? Promise.all(run) : run(client)),
		} as unknown as Db;

		const result = await fileMailThread(
			{
				threadId: "thread-1",
				category: "INQUIRY",
				evidence: "The sender asks for a quotation from their own address.",
				newCustomer: {
					name: "Buyer Imports",
					domain: "buyer.example",
					email: "ada@buyer.example",
					personName: "Ada Buyer",
					phone: "+1 555 0100",
				},
			},
			"member-1",
			true,
			client,
		);

		expect(result).toEqual({
			filed: true,
			threadId: "thread-1",
			category: "INQUIRY",
			companyId: "company-1",
			contactId: "contact-1",
			created: true,
		});
		expect(companyCreate).toMatchObject({
			name: "Buyer Imports",
			domain: "buyer.example",
			ownerId: "member-1",
		});
		expect(contactCreate).toMatchObject({
			firstName: "Ada",
			lastName: "Buyer",
			email: "ada@buyer.example",
		});
		expect(threadUpdate).toMatchObject({
			category: "INQUIRY",
			companyId: "company-1",
			contactId: "contact-1",
		});
		blocked = true;
		companyCreate = undefined;
		contactCreate = undefined;
		threadUpdate = undefined;
		await expect(
			fileMailThread(
				{
					threadId: "thread-1",
					category: "INQUIRY",
					evidence: "Isolated blocked intake",
					newCustomer: { name: "Buyer Imports", email: "ada@buyer.example" },
				},
				"member-1",
				true,
				client,
			),
		).rejects.toThrow("建档黑名单");
		expect(companyCreate).toBeUndefined();
		expect(contactCreate).toBeUndefined();
		expect(threadUpdate).toBeUndefined();
		blocked = false;
		for (const kind of ["contact", "company"] as const) {
			ambiguity = kind;
			const ambiguous = await fileMailThread(
				{
					threadId: "thread-1",
					category: "INQUIRY",
					evidence: "Isolated ambiguous intake",
					newCustomer: {
						name: "Buyer Imports",
						domain: "buyer.example",
						email: "ada@buyer.example",
					},
				},
				"member-1",
				true,
				client,
			);
			expect(ambiguous).toEqual({
				filed: false,
				reason:
					"Multiple customers or contacts match this sender. Select the customer and contact explicitly.",
			});
			expect(companyCreate).toBeUndefined();
			expect(contactCreate).toBeUndefined();
			expect(threadUpdate).toBeUndefined();
		}
	});
});
