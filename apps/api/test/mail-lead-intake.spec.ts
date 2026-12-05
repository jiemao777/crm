import { describe, expect, it } from "bun:test";
import type { Db, Prisma } from "@crm/db";
import type { AgentTriggerService } from "../src/agent/agent-trigger.service";
import type { AiExtractService } from "../src/agent/ai-extract.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";

async function intakeQuery(parts: TemplateStringsArray | Prisma.Sql) {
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
}

function intakeDb(onCompanyCreate: () => void, configuredSources = 0): Db {
	const db = {
		$executeRaw: async () => 0,
		$queryRaw: intakeQuery,
		customerIntakeBlacklist: { findFirst: async () => null },
		user: { findUnique: async () => ({ disabledAt: null }) },
		accessPolicy: { findUnique: async () => null },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		customerSource: {
			findUnique: async () => null,
			count: async () => configuredSources,
		},
		member: {
			findUnique: async () => ({ role: "member" }),
		},
		emailThread: {
			findFirst: async () => ({
				id: "thread-1",
				subject: "Website inquiry",
				lastMessageAt: new Date("2026-08-24T10:00:00.000Z"),
				companyId: null,
				contactId: null,
				messages: [
					{
						fromEmail: "forms@example.test",
						fromName: "Website",
						subject: "Website inquiry",
						body: "Name: Ada Buyer\nEmail: ada@example.com",
					},
				],
			}),
		},
		company: {
			findMany: async () => [],
			findUnique: async () => null,
			create: async () => {
				onCompanyCreate();
				return { id: "company-1" };
			},
		},
		contact: { findUnique: async () => null, findMany: async () => [] },
		$transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db),
	} as unknown as Db;
	return db;
}

describe("mail lead intake", () => {
	it("requests manual review for an unconfigured extracted source before creating records", async () => {
		let writes = 0;
		const service = new MailLeadIntakeService(
			intakeDb(() => {
				writes += 1;
			}, 1),
			{
				extract: async () => ({
					name: "Source test",
					domain: "source.example.test",
					email: "buyer@source.example.test",
					personName: "Buyer",
					phone: null,
					leadSource: "Unknown",
					productInterest: null,
					targetMarket: null,
					uncertain: [],
				}),
			} as unknown as AiExtractService,
			{} as AgentTriggerService,
			{} as never,
		);
		expect(
			await service.createCustomerFromThread("thread-1", "member-1"),
		).toEqual({ status: "needs-review" });
		expect(writes).toBe(0);
	});
	it("rejects an invalid manual source before creating records", async () => {
		let writes = 0;
		const service = new MailLeadIntakeService(
			intakeDb(() => {
				writes += 1;
			}, 1),
			{} as AiExtractService,
			{} as AgentTriggerService,
			{} as never,
		);
		await expect(
			service.createCustomerFromThreadManual(
				"thread-1",
				{
					threadId: "thread-1",
					companyName: "Source test",
					email: "buyer@source.example.test",
					leadSource: "Unknown",
				},
				"member-1",
			),
		).rejects.toThrow("已配置");
		expect(writes).toBe(0);
	});
	it("keeps an unmatched thread intact when Agent extraction is unavailable", async () => {
		let companyWriteReached = false;
		const service = new MailLeadIntakeService(
			intakeDb(() => {
				companyWriteReached = true;
			}),
			{ extract: async () => null } as unknown as AiExtractService,
			{} as AgentTriggerService,
			{} as never,
		);

		const result = await service.createCustomerFromThread(
			"thread-1",
			"member-1",
		);

		expect(result).toEqual({ status: "unavailable" });
		expect(companyWriteReached).toBe(false);
	});

	it("files the Agent result instead of interpreting the mail in Nest", async () => {
		let blocked = false;
		const state: {
			company?: Record<string, unknown>;
			contact?: Record<string, unknown>;
			thread?: Record<string, unknown>;
			activity?: Record<string, unknown>;
		} = {};
		const db = {
			user: { findUnique: async () => ({ disabledAt: null }) },
			accessPolicy: { findUnique: async () => null },
			accessMember: { findUnique: async () => null },
			accessRole: { findMany: async () => [] },
			customerSource: { findUnique: async () => null, count: async () => 0 },
			customerCapacityLimit: { findUnique: async () => null },
			$executeRaw: async () => 0,
			$queryRaw: intakeQuery,
			customerIntakeBlacklist: {
				findFirst: async () => (blocked ? { id: "rule" } : null),
			},
			member: { findUnique: async () => ({ role: "member" }) },
			emailThread: {
				findFirst: async () => ({
					id: "thread-1",
					subject: "Website inquiry",
					lastMessageAt: new Date("2026-08-24T10:00:00.000Z"),
					companyId: null,
					contactId: null,
					messages: [
						{
							fromEmail: "forms@example.test",
							fromName: "Website",
							subject: "Website inquiry",
							body: "This body deliberately contains no structured fields.",
						},
					],
				}),
				updateMany: async (args: { data: Record<string, unknown> }) => {
					state.thread = args.data;
					return { count: 1 };
				},
			},
			company: {
				findMany: async () => [],
				findUnique: async () => null,
				create: async (args: { data: Record<string, unknown> }) => {
					state.company = args.data;
					return { id: "company-1" };
				},
				updateMany: async () => ({ count: 1 }),
			},
			contact: {
				findMany: async () => [],
				findUnique: async () => null,
				create: async (args: { data: Record<string, unknown> }) => {
					state.contact = args.data;
					return { id: "contact-1" };
				},
			},
			activity: {
				upsert: async (args: { create: Record<string, unknown> }) => {
					state.activity = args.create;
					return { id: "activity-1" };
				},
			},
			$transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db),
		} as unknown as Db;
		const triggered: string[] = [];
		const service = new MailLeadIntakeService(
			db,
			{
				extract: async () => ({
					name: "Agent Chosen Imports",
					domain: "agent-chosen.example",
					email: "ada@agent-chosen.example",
					personName: "Ada Buyer",
					phone: "+1 555 0100",
					leadSource: "Website inquiry",
					productInterest: "Borosilicate tumblers",
					targetMarket: null,
					uncertain: [],
				}),
			} as unknown as AiExtractService,
			{
				companyCreated: async () => {
					triggered.push("company");
				},
				contactCreated: async () => {
					triggered.push("contact");
				},
			} as unknown as AgentTriggerService,
			{ touch: async () => undefined } as never,
		);

		const result = await service.createCustomerFromThread(
			"thread-1",
			"member-1",
		);

		expect(result).toEqual({
			status: "created",
			companyId: "company-1",
			contactId: "contact-1",
		});
		expect(state.company).toMatchObject({
			name: "Agent Chosen Imports",
			domain: "agent-chosen.example",
			ownerId: "member-1",
		});
		expect(state.contact).toMatchObject({
			firstName: "Ada",
			lastName: "Buyer",
			email: "ada@agent-chosen.example",
		});
		expect(state.thread).toEqual({
			companyId: "company-1",
			contactId: "contact-1",
		});
		expect(state.activity).toMatchObject({
			companyId: "company-1",
			contactId: "contact-1",
		});
		expect(triggered).toEqual(["contact", "company"]);
		blocked = true;
		state.company = undefined;
		state.contact = undefined;
		state.thread = undefined;
		state.activity = undefined;
		await expect(
			service.createCustomerFromThread("thread-1", "member-1"),
		).rejects.toThrow("建档黑名单");
		expect(state).toEqual({
			company: undefined,
			contact: undefined,
			thread: undefined,
			activity: undefined,
		});
		expect(triggered).toEqual(["contact", "company"]);
	});

	it.each(["Email", "业务邮件"])(
		"creates a customer from manual input with the %s default source",
		async (expectedSource) => {
			let extractCalled = false;
			const state: {
				company?: Record<string, unknown>;
				contact?: Record<string, unknown>;
				thread?: Record<string, unknown>;
			} = {};
			const db = {
				$executeRaw: async () => 0,
				$queryRaw: intakeQuery,
				user: { findUnique: async () => ({ disabledAt: null }) },
				accessPolicy: { findUnique: async () => null },
				accessMember: { findUnique: async () => null },
				accessRole: { findMany: async () => [] },
				customerSource: {
					findMany: async () =>
						expectedSource === "业务邮件"
							? [
									{
										normalizedName: "业务邮件",
										enabled: true,
										parentId: null,
										targets: ["LEAD"],
									},
								]
							: [],
					findUnique: async ({
						where,
					}: {
						where: { normalizedName: string };
					}) =>
						expectedSource === "业务邮件" && where.normalizedName === "业务邮件"
							? {
									name: "业务邮件",
									enabled: true,
									targets: ["LEAD"],
									parent: null,
								}
							: null,
					count: async () => (expectedSource === "业务邮件" ? 1 : 0),
				},
				customerIntakeBlacklist: { findFirst: async () => null },
				customerCapacityLimit: { findUnique: async () => null },
				member: { findUnique: async () => ({ role: "member" }) },
				emailThread: {
					findFirst: async () => ({
						id: "thread-1",
						subject: "Quote request",
						lastMessageAt: new Date("2026-08-24T10:00:00.000Z"),
						companyId: null,
						contactId: null,
						messages: [
							{
								fromEmail: "buyer@acme-glass.com",
								fromName: "Ada Buyer",
								subject: "Quote request",
								body: "Please quote 5000 tumblers.",
							},
						],
					}),
					updateMany: async (args: { data: Record<string, unknown> }) => {
						state.thread = args.data;
						return { count: 1 };
					},
				},
				company: {
					findMany: async () => [],
					findUnique: async () => null,
					create: async (args: { data: Record<string, unknown> }) => {
						state.company = args.data;
						return { id: "company-1" };
					},
					updateMany: async () => ({ count: 1 }),
				},
				contact: {
					findMany: async () => [],
					findUnique: async () => null,
					create: async (args: { data: Record<string, unknown> }) => {
						state.contact = args.data;
						return { id: "contact-1" };
					},
				},
				activity: {
					upsert: async () => ({ id: "activity-1" }),
				},
				$transaction: async (run: (tx: unknown) => Promise<unknown>) => run(db),
			} as unknown as Db;
			const service = new MailLeadIntakeService(
				db,
				{
					extract: async () => {
						extractCalled = true;
						return null;
					},
				} as unknown as AiExtractService,
				{
					contactCreated: async () => undefined,
					companyCreated: async () => undefined,
				} as unknown as AgentTriggerService,
				{ touch: async () => undefined } as never,
			);

			const result = await service.createCustomerFromThreadManual(
				"thread-1",
				{
					threadId: "thread-1",
					companyName: "Acme Glass",
					email: "Buyer@Acme-Glass.com",
					firstName: "Ada",
					lastName: "Buyer",
				},
				"member-1",
			);

			expect(extractCalled).toBe(false);
			expect(result).toEqual({
				status: "created",
				companyId: "company-1",
				contactId: "contact-1",
			});
			expect(state.company).toMatchObject({
				name: "Acme Glass",
				domain: "acme-glass.com",
				ownerId: "member-1",
				leadSource: expectedSource,
			});
			expect(state.contact).toMatchObject({
				firstName: "Ada",
				lastName: "Buyer",
				email: "buyer@acme-glass.com",
			});
			expect(state.thread).toEqual({
				companyId: "company-1",
				contactId: "contact-1",
			});
		},
	);
});
