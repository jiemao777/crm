import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { Prisma, PrismaClient } from "@crm/db";
import {
	CustomerNumberExhaustedError,
	reserveCustomerNumber,
} from "@crm/db/customer-number";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { assertAgentWrite } from "../../agent/agent/lib/access";
import { fileMailThread } from "../../agent/agent/lib/mail-intake";
import createCompanyTool from "../../agent/agent/tools/create_company";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CompaniesService } from "../src/companies/companies.service";
import { CompanyDirectoryService } from "../src/companies/company-directory.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { ContactsService } from "../src/contacts/contacts.service";
import { CalendarSyncService } from "../src/google/calendar-sync.service";
import { ConversationService } from "../src/google/conversation.service";
import { GoogleConnectionService } from "../src/google/google-connection.service";
import { GoogleMatchService } from "../src/google/google-match.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";
import { assertSingleToolResult } from "./support/assert-single-tool-result";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

test("customer numbering and identity matching stay atomic across CRM, mail and Google paths", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned database required");
	const require = createRequire(
		new URL("../../../packages/db/package.json", import.meta.url),
	);
	const { PrismaPg } = require("@prisma/adapter-pg");
	const log: Prisma.LogDefinition[] = [];
	const raw = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }),
		log,
	});
	const db = accessDatabase(raw);
	try {
		await useEmptyCustomerFieldCatalog(raw);
		await raw.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Fixture",
				slug: "fixture",
				createdAt: new Date(),
			},
		});
		await raw.user.createMany({
			data: ["writer", "hidden"].map((id) => ({
				id,
				name: id,
				email: `${id}@example.invalid`,
			})),
		});
		await raw.member.createMany({
			data: ["writer", "hidden"].map((id) => ({
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			})),
		});
		await raw.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true },
		});
		await raw.accessRole.create({
			data: {
				id: "writer-role",
				name: "Writer",
				grants: [
					...["read", "create", "update"].map((action) => ({
						resource: "company",
						action,
						scope: "own",
					})),
					{ resource: "contact", action: "create", scope: "own" },
					{ resource: "contact", action: "read", scope: "own" },
					{ resource: "contact", action: "update", scope: "own" },
					...["read", "create"].map((action) => ({
						resource: "customer_pool",
						action,
						scope: "all",
					})),
				],
			},
		});
		await raw.accessMember.create({
			data: { userId: "writer", roleIds: ["writer-role"] },
		});
		const access = new AccessService(db);
		const companyEvents: string[] = [];
		const agent = {
			companyCreated: async (id: string) => {
				companyEvents.push(id);
			},
			contactCreated: async () => {},
		};
		const companies = new CompaniesService(
			db,
			agent as never,
			{ isQueued: async () => false } as never,
			{ backfill: async () => {} } as never,
			null as never,
			null as never,
		);
		const importer = new CustomerImportService(db, access);
		const writer = new CustomerImportWriterService(db, access);
		const runner = new CustomerImportRunnerService(
			db,
			access,
			writer,
			agent as never,
		);
		const seed = await raw.company.create({
			data: {
				name: "Hidden numeric seed",
				customerNumber: "0009007199254740993",
				ownerId: "hidden",
			},
		});
		const create = async (name: string, customerNumber?: string) => {
			const scope = await access.requestContext(
				"writer",
				"companies.create",
				true,
			);
			if (!scope) throw Error("Enabled fixture context required");
			return withAccess(scope, () =>
				companies.create({ name, customerNumber }, "writer"),
			);
		};
		const previewScope = await access.requestContext(
			"writer",
			"companies.customerNumberPreview",
			false,
		);
		expect(previewScope?.action).toBe("create");
		const preview = () =>
			withAccess(previewScope, () => companies.customerNumberPreview("writer"));
		expect(await Promise.all([preview(), preview()])).toEqual([
			"9007199254740994",
			"9007199254740994",
		]);
		expect(
			await raw.customerNumberSequence.findUnique({
				where: { id: WORKSPACE_ID },
			}),
		).toBeNull();
		const first = await create("First automatic");
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: first.id } }))
				.customerNumber,
		).toBe("9007199254740994");
		expect(await preview()).toBe("9007199254740995");
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: seed.id } }))
				.customerNumber,
		).toBe("0009007199254740993");
		const custom = await create("Supplied textual", " C-2026-01 ");
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: custom.id } }))
				.customerNumber,
		).toBe("C-2026-01");
		const explicit = await create("Supplied numeric", "0009007199254741000");
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: explicit.id } }))
				.customerNumber,
		).toBe("0009007199254741000");
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe("9007199254741000");
		const imported = async (
			csv: string,
			target: "PRIVATE" | "PUBLIC" = "PRIVATE",
		) => {
			const input = {
				csv,
				target,
				mapping: [
					{ field: "name" as const, column: 0 },
					{ field: "contactFirstName" as const, column: 1 },
					{ field: "contactEmail" as const, column: 2 },
				],
			};
			const preview = await importer.preview("writer", input);
			const job = await importer.start("writer", {
				...input,
				requestId: crypto.randomUUID(),
				expectedValidRecordNumbers: preview.rows
					.filter((row) => row.valid)
					.map((row) => row.recordNumber),
			});
			return { job, result: await runner.run("writer", job.id) };
		};
		const grouped = await imported(
			"Name,Contact,Email\nGrouped automatic,First,first@number.example.test\nGrouped automatic,Second,second@number.example.test",
		);
		expect(grouped.result.imported).toBe(2);
		const groupedRows = await raw.customerImportRow.findMany({
			where: { jobId: grouped.job.id },
			orderBy: { recordNumber: "asc" },
		});
		expect(groupedRows[0]!.companyId).toBe(groupedRows[1]!.companyId);
		expect(
			(
				await raw.company.findUniqueOrThrow({
					where: { id: groupedRows[0]!.companyId! },
				})
			).customerNumber,
		).toBe("9007199254741001");
		expect(
			await raw.contact.count({
				where: { companyId: groupedRows[0]!.companyId },
			}),
		).toBe(2);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe("9007199254741001");
		await runner.run("writer", grouped.job.id);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe("9007199254741001");
		const publicJob = await imported(
			"Name,Contact,Email\nPublic automatic,,",
			"PUBLIC",
		);
		expect(publicJob.result.imported).toBe(1);
		expect(
			await raw.company.findFirst({
				where: { name: "Public automatic" },
				select: { ownerId: true, poolState: true, customerNumber: true },
			}),
		).toEqual({
			ownerId: null,
			poolState: "PUBLIC",
			customerNumber: "9007199254741002",
		});
		const groupedCompanyId = groupedRows[0]?.companyId;
		if (!groupedCompanyId) throw Error("Grouped company fixture required");
		await raw.company.update({
			where: { id: groupedCompanyId },
			data: { customerType: "CUSTOMER" },
		});
		const failed = await imported(
			"Name,Contact,Email\nRolled back automatic,Other,first@number.example.test",
		);
		expect(failed.result.failed).toBe(1);
		expect(
			await raw.company.count({ where: { name: "Rolled back automatic" } }),
		).toBe(0);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe("9007199254741002");
		const afterFailure = await create("After rollback");
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: afterFailure.id } }))
				.customerNumber,
		).toBe("9007199254741003");
		const context = await access.requestContext(
			"writer",
			"companies.update",
			true,
		);
		if (!context) throw Error("Enabled fixture context required");
		await withAccess(context, () =>
			companies.update(
				first.id,
				{ customerNumber: "009007199254741050" },
				"writer",
			),
		);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: first.id } }))
				.customerNumber,
		).toBe("009007199254741050");
		await withAccess(context, () =>
			companies.update(first.id, { customerNumber: "" }, "writer"),
		);
		expect(
			(await raw.company.findUniqueOrThrow({ where: { id: first.id } }))
				.customerNumber,
		).toBeNull();
		const allocate = async (index: number) => {
			for (let attempt = 0; attempt < 25; attempt++) {
				try {
					return await raw.$transaction(
						async (tx) => {
							const number = await reserveCustomerNumber(tx);
							await tx.company.create({
								data: {
									name: `Concurrent ${index}`,
									customerNumber: number,
									ownerId: "writer",
								},
							});
							return number!;
						},
						{
							isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
							timeout: 10000,
						},
					);
				} catch (error) {
					if (
						!(error instanceof Prisma.PrismaClientKnownRequestError) ||
						error.code !== "P2034" ||
						attempt === 24
					)
						throw error;
				}
			}
			throw Error("Retry budget exhausted");
		};
		const concurrent = await Promise.all(
			Array.from({ length: 12 }, (_, index) => allocate(index)),
		);
		expect(new Set(concurrent).size).toBe(12);
		expect(
			concurrent.map((value) => BigInt(value)).sort((a, b) => (a < b ? -1 : 1)),
		).toEqual(
			Array.from(
				{ length: 12 },
				(_, index) => 9007199254741051n + BigInt(index),
			),
		);
		expect(
			await raw.company.count({
				where: { name: { startsWith: "Concurrent " } },
			}),
		).toBe(12);
		const session = {
			auth: { current: { principalType: "user", principalId: "writer" } },
		};
		if (!createCompanyTool.execute) throw Error("Agent creation tool missing");
		const toolResult = await createCompanyTool.execute(
			{ name: "Agent automatic", customerType: "LEAD" },
			{ session } as never,
		);
		assertSingleToolResult(toolResult);
		expect(toolResult.created).toBe(true);
		expect(
			(
				await raw.company.findFirstOrThrow({
					where: { name: "Agent automatic" },
				})
			).customerNumber,
		).toBe("9007199254741063");
		const now = new Date();
		const thread = await raw.emailThread.create({
			data: {
				rootMessageId: "number-thread@example.invalid",
				firstMessageAt: now,
				lastMessageAt: now,
				messages: {
					create: {
						rfcMessageId: "number-message@example.invalid",
						syncedByUserId: "writer",
						direction: "INBOUND",
						fromEmail: "mail@number-intake.example.test",
						recipients: [],
						body: "Owned fixture inquiry",
						sentAt: now,
					},
				},
			},
		});
		const filingInput = {
			threadId: thread.id,
			category: "INQUIRY" as const,
			evidence: "Owned fixture",
			newCustomer: {
				name: "Mail automatic",
				email: "mail@number-intake.example.test",
				personName: "Mail Fixture",
			},
		};
		const filing = await fileMailThread(
			filingInput,
			"writer",
			true,
			raw,
			false,
			(tx, target) => assertAgentWrite(session, target, tx),
		);
		expect(filing.filed).toBe(true);
		expect(
			(
				await raw.company.findFirstOrThrow({
					where: { name: "Mail automatic" },
				})
			).customerNumber,
		).toBe("9007199254741064");
		expect(
			(await raw.emailThread.findUniqueOrThrow({ where: { id: thread.id } }))
				.companyId,
		).not.toBeNull();
		await fileMailThread(
			filingInput,
			"writer",
			true,
			raw,
			false,
			(tx, target) => assertAgentWrite(session, target, tx),
		);
		expect(await raw.company.count({ where: { name: "Mail automatic" } })).toBe(
			1,
		);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe("9007199254741064");
		const directory = new CompanyDirectoryService(db, agent as never);
		const contacts = new ContactsService(
			db,
			directory,
			agent as never,
			{ isQueued: async () => false } as never,
			{ touch: async () => {} } as never,
		);
		const contactScope = await access.requestContext(
			"writer",
			"contacts.create",
			true,
		);
		if (!contactScope) throw Error("Enabled fixture context required");
		const inferredContact = await withAccess(contactScope, () =>
			contacts.create(
				{
					firstName: "Directory",
					email: "directory@number-directory.example.test",
				},
				"writer",
			),
		);
		const inferred = await raw.contact.findUniqueOrThrow({
			where: { id: inferredContact.id },
			include: { company: true },
		});
		expect(inferred.company?.customerNumber).toBe("9007199254741065");
		expect(inferred.company?.ownerId).toBe("writer");
		await withAccess(contactScope, () =>
			contacts.create(
				{
					firstName: "Directory second",
					email: "second@number-directory.example.test",
				},
				"writer",
			),
		);
		expect(
			await raw.company.count({
				where: { domain: "number-directory.example.test" },
			}),
		).toBe(1);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe("9007199254741065");
		const apiThread = await raw.emailThread.create({
			data: {
				rootMessageId: "api-number-thread@example.invalid",
				firstMessageAt: now,
				lastMessageAt: now,
				messages: {
					create: {
						rfcMessageId: "api-number-message@example.invalid",
						syncedByUserId: "writer",
						direction: "INBOUND",
						fromEmail: "api@number-api.example.test",
						recipients: [],
						body: "Owned API fixture",
						sentAt: now,
					},
				},
			},
		});
		const intake = new MailLeadIntakeService(
			db,
			{} as never,
			agent as never,
			{ touch: async () => {} } as never,
		);
		const apiInput = {
			threadId: apiThread.id,
			companyName: "API mail automatic",
			email: "api@number-api.example.test",
			firstName: "API",
			leadSource: null,
		};
		const apiResult = await intake.createCustomerFromThreadManual(
			apiThread.id,
			apiInput,
			"writer",
		);
		expect(apiResult.status).toBe("created");
		if (apiResult.status !== "created" || !apiResult.companyId)
			throw Error("Created API company required");
		expect(
			(
				await raw.company.findUniqueOrThrow({
					where: { id: apiResult.companyId },
				})
			).customerNumber,
		).toBe("9007199254741066");
		expect(
			(
				await intake.createCustomerFromThreadManual(
					apiThread.id,
					apiInput,
					"writer",
				)
			).status,
		).toBe("already-linked");
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe("9007199254741066");
		let beforeRollback = (
			await raw.customerNumberSequence.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
			})
		).value.toString();
		await raw.$executeRawUnsafe(
			`ALTER TABLE contact ADD CONSTRAINT number_contact_failure CHECK (email NOT LIKE '%@number-failure.example.test')`,
		);
		await expect(
			withAccess(contactScope, () =>
				contacts.create(
					{
						firstName: "Rollback directory",
						email: "directory@number-failure.example.test",
					},
					"writer",
				),
			),
		).rejects.toThrow();
		expect(
			await raw.company.count({
				where: { domain: "number-failure.example.test" },
			}),
		).toBe(0);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe(beforeRollback);
		const failingThread = await raw.emailThread.create({
			data: {
				rootMessageId: "api-number-failure@example.invalid",
				firstMessageAt: now,
				lastMessageAt: now,
				messages: {
					create: {
						rfcMessageId: "api-number-failure-message@example.invalid",
						syncedByUserId: "writer",
						direction: "INBOUND",
						fromEmail: "api@number-failure.example.test",
						recipients: [],
						body: "Owned failure fixture",
						sentAt: now,
					},
				},
			},
		});
		await expect(
			intake.createCustomerFromThreadManual(
				failingThread.id,
				{
					...apiInput,
					threadId: failingThread.id,
					email: "api@number-failure.example.test",
					companyName: "Rollback API mail",
				},
				"writer",
			),
		).rejects.toThrow();
		expect(
			await raw.company.count({
				where: { domain: "number-failure.example.test" },
			}),
		).toBe(0);
		expect(
			(
				await raw.emailThread.findUniqueOrThrow({
					where: { id: failingThread.id },
				})
			).companyId,
		).toBeNull();
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe(beforeRollback);
		await raw.$executeRawUnsafe(
			"ALTER TABLE contact DROP CONSTRAINT number_contact_failure",
		);
		await raw.$executeRawUnsafe('DROP INDEX IF EXISTS "contact_email_key"');
		const ambiguousContacts = await Promise.all(
			["First", "Second"].map((firstName) =>
				raw.contact.create({
					data: {
						firstName,
						email: "api@number-failure.example.test",
						ownerId: "writer",
						companyId: apiResult.companyId,
					},
				}),
			),
		);
		const ambiguousInput = {
			threadId: failingThread.id,
			category: "INQUIRY" as const,
			evidence: "Owned ambiguous sender fixture",
			newCustomer: {
				name: "Ambiguous customer",
				domain: "number-failure.example.test",
				email: "api@number-failure.example.test",
			},
		};
		const rejectAmbiguity = async (kind: "contact" | "company") => {
			const google = new GoogleMatchService(
				db,
				directory,
				agent as never,
				{ record: async () => {} } as never,
			);
			const googleResult = await google.resolve(
				{
					participants: [
						{ email: "api@number-failure.example.test", name: "Ambiguous" },
					],
					allowCreate: true,
					source: "EMAIL",
					ownerId: "writer",
				},
				{
					ourAddresses: new Set(),
					ourDomains: new Set(),
					suppressedDomains: new Set(),
					suppressedEmails: new Set(),
				},
			);
			expect(googleResult.companyId).toBeNull();
			expect(googleResult.contactId).toBeNull();
			if (kind === "contact") {
				const googleContext = {
					ourAddresses: new Set<string>(),
					ourDomains: new Set<string>(),
					suppressedDomains: new Set<string>(),
					suppressedEmails: new Set<string>(),
				};
				const uniqueGoogleInput = {
					participants: [
						{ email: "new@number-api.example.test", name: "Distinct Buyer" },
					],
					allowCreate: true,
					source: "EMAIL" as const,
					ownerId: "writer",
				};
				const uniqueGoogleResult = await google.resolve(
					uniqueGoogleInput,
					googleContext,
				);
				expect(uniqueGoogleResult.companyId).toBe(apiResult.companyId);
				expect(uniqueGoogleResult.contactId).not.toBeNull();
				expect(
					(await google.resolve(uniqueGoogleInput, googleContext)).contactId,
				).toBe(uniqueGoogleResult.contactId);
				expect(
					await raw.contact.count({
						where: { email: "new@number-api.example.test" },
					}),
				).toBe(1);
				let matchingTransactions = 0;
				const racedDatabase = new Proxy(raw, {
					get(target, property) {
						if (property === "$transaction")
							return async (
								write: (tx: Prisma.TransactionClient) => Promise<unknown>,
								options?: Parameters<typeof raw.$transaction>[1],
							) => {
								if (++matchingTransactions === 2)
									await raw.contact.createMany({
										data: ["Race A", "Race B"].map((firstName) => ({
											firstName,
											email: "race@number-api.example.test",
											ownerId: "writer",
											companyId: apiResult.companyId,
										})),
									});
								return target.$transaction(write, options);
							};
						const value = Reflect.get(target, property);
						return typeof value === "function" ? value.bind(target) : value;
					},
				});
				const racedGoogle = new GoogleMatchService(
					racedDatabase,
					directory,
					agent as never,
					{ record: async () => {} } as never,
				);
				const racedResult = await racedGoogle.resolve(
					{
						...uniqueGoogleInput,
						participants: [
							{ email: "race@number-api.example.test", name: "Race" },
						],
					},
					googleContext,
				);
				expect(racedResult.companyId).toBe(apiResult.companyId);
				expect(matchingTransactions).toBeGreaterThanOrEqual(2);
				expect(racedResult.contactId).toBeNull();
				expect(
					await raw.contact.count({
						where: { email: "race@number-api.example.test" },
					}),
				).toBe(2);
				await raw.contact.deleteMany({
					where: { email: "race@number-api.example.test" },
				});
				await raw.$executeRawUnsafe(
					`CREATE UNIQUE INDEX contact_collision_fixture_key ON contact(email) WHERE email='collision@number-api.example.test'`,
				);
				let collisionContactId: string | null = null;
				let collisionEmail = "collision@number-api.example.test";
				let collisionCompanyId: string | null = apiResult.companyId;
				const collisionDatabase = {
					contact: raw.contact,
					company: raw.company,
					$transaction: async (
						operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
						options?: { isolationLevel?: Prisma.TransactionIsolationLevel },
					) =>
						raw.$transaction(
							async (tx) =>
								operation(
									new Proxy(tx, {
										get(target, property) {
											if (property === "contact")
												return new Proxy(target.contact, {
													get(delegate, method) {
														if (method === "findMany")
															return async (
																args: Parameters<
																	typeof raw.contact.findMany
																>[0],
															) => {
																const rows = await delegate.findMany(args);
																if (!collisionContactId && args?.take === 2)
																	collisionContactId = (
																		await raw.contact.create({
																			data: {
																				firstName: "Concurrent",
																				email: collisionEmail,
																				ownerId: "writer",
																				companyId: collisionCompanyId,
																			},
																		})
																	).id;
																return rows;
															};
														return Reflect.get(delegate, method);
													},
												});
											const value = Reflect.get(target, property);
											return typeof value === "function"
												? value.bind(target)
												: value;
										},
									}),
								),
							options,
						),
				} as unknown as typeof db;
				const collisionGoogle = new GoogleMatchService(
					collisionDatabase,
					directory,
					agent as never,
					{ record: async () => {} } as never,
				);
				const collisionResult = await collisionGoogle.resolve(
					{
						...uniqueGoogleInput,
						participants: [
							{
								email: "collision@number-api.example.test",
								name: "Concurrent",
							},
						],
					},
					googleContext,
				);
				expect(collisionResult.contactId).toBe(collisionContactId);
				expect(collisionResult.companyId).toBe(apiResult.companyId);
				expect(
					await raw.contact.count({
						where: { email: "collision@number-api.example.test" },
					}),
				).toBe(1);
				await raw.$executeRawUnsafe("DROP INDEX contact_collision_fixture_key");
				collisionContactId = null;
				collisionEmail = "buyer@number-google-root-race.example.test";
				collisionCompanyId = null;
				await raw.$executeRawUnsafe(
					`CREATE UNIQUE INDEX contact_root_collision_fixture_key ON contact(email) WHERE email='buyer@number-google-root-race.example.test'`,
				);
				const rootCollisionResult = await collisionGoogle.resolve(
					{
						...uniqueGoogleInput,
						participants: [{ email: collisionEmail, name: "Root race" }],
					},
					googleContext,
				);
				expect(collisionContactId).not.toBeNull();
				expect(rootCollisionResult.contactId).toBe(collisionContactId);
				expect(rootCollisionResult.companyId).toBeNull();
				expect(
					await raw.contact.count({ where: { email: collisionEmail } }),
				).toBe(1);
				expect(
					await raw.company.count({
						where: { domain: "number-google-root-race.example.test" },
					}),
				).toBe(0);
				expect(
					(
						await raw.customerNumberSequence.findUniqueOrThrow({
							where: { id: WORKSPACE_ID },
						})
					).value.toString(),
				).toBe(beforeRollback);
				await raw.$executeRawUnsafe(
					"DROP INDEX contact_root_collision_fixture_key",
				);
				const conversations = new ConversationService(db, google, {
					touch: async () => {},
				} as never);
				const outbound = await conversations.recordOutbound(
					{
						messageId: "ambiguous-outbound@example.invalid",
						fromEmail: "writer@example.invalid",
						to: [{ email: "api@number-failure.example.test" }],
						cc: [],
						bcc: [],
						subject: "Owned outbound recording",
						body: "No email was submitted",
						sentAt: now,
					},
					"writer",
				);
				const outboundThread = await raw.emailThread.findUniqueOrThrow({
					where: { id: outbound.threadId },
				});
				expect(outboundThread.companyId).toBeNull();
				expect(outboundThread.contactId).toBeNull();
				await Promise.all(
					ambiguousContacts.map((contact, index) =>
						raw.contact.update({
							where: { id: contact.id },
							data: {
								imageUrl: `https://example.invalid/owned-avatar-${index}.png`,
							},
						}),
					),
				);
				expect(
					(await conversations.thread(failingThread.id, "writer")).messages[0]
						?.fromImageUrl,
				).toBeNull();
				await conversations.relinkUnmatched(200, "writer");
				expect(
					(
						await raw.emailThread.findUniqueOrThrow({
							where: { id: failingThread.id },
						})
					).contactId,
				).toBeNull();
				await raw.user.create({
					data: {
						id: "calendar-internal",
						name: "Internal fixture",
						email: "api@number-failure.example.test",
					},
				});
				const calendarRow = await raw.mailboxSync.create({
					data: { userId: "writer", source: "calendar", autoCreate: false },
				});
				const startsAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
				const calendar = new CalendarSyncService(
					db,
					{
						listEvents: async () => ({
							outcome: "ok",
							data: {
								items: [
									{
										id: "owned-calendar",
										iCalUID: "owned-calendar@example.invalid",
										summary: "Owned calendar fixture",
										start: { dateTime: startsAt.toISOString() },
										end: {
											dateTime: new Date(
												startsAt.getTime() + 3600000,
											).toISOString(),
										},
										attendees: [
											{ email: "api@number-failure.example.test" },
											{ email: "api@number-api.example.test" },
										],
									},
								],
								nextSyncToken: "owned-token",
							},
						}),
					} as never,
					{
						accessTokenFor: async () => ({
							outcome: "ok",
							accessToken: "owned-fixture",
						}),
					} as never,
					google,
					{ markRunning: async () => {}, settle: async () => {} } as never,
					{ touch: async () => {} } as never,
					agent as never,
				);
				expect((await calendar.sync(calendarRow)).status).toBe("synced");
				const ambiguousAttendee = await raw.calendarAttendee.findFirstOrThrow({
					where: { email: "api@number-failure.example.test" },
				});
				expect(ambiguousAttendee.contactId).toBeNull();
				expect(
					(
						await raw.calendarAttendee.findFirstOrThrow({
							where: { email: "api@number-api.example.test" },
						})
					).contactId,
				).toBe(apiResult.contactId);
				await raw.user.delete({ where: { id: "calendar-internal" } });
			}
			const companyScope = await access.requestContext(
				"writer",
				"companies.create",
				true,
			);
			if (!companyScope) throw Error("Company creation context required");
			const manualCreation = await withAccess(companyScope, () =>
				companies.create(
					{
						name: "Ambiguous API creation fixture",
						...(kind === "company"
							? { domain: "number-failure.example.test" }
							: {
									contact: {
										firstName: "Ambiguous",
										email: "api@number-failure.example.test",
									},
								}),
					},
					"writer",
				),
			);
			expect(manualCreation.name).toBe("Ambiguous API creation fixture");
			const afterManualCreation = (
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString();
			expect(afterManualCreation).toBe(
				(BigInt(beforeRollback) + 1n).toString(),
			);
			await raw.contact.deleteMany({ where: { companyId: manualCreation.id } });
			await raw.company.delete({ where: { id: manualCreation.id } });
			beforeRollback = afterManualCreation;
			if (kind === "company")
				await expect(
					withAccess(contactScope, () =>
						contacts.create(
							{
								firstName: "Directory ambiguity",
								email: "directory@number-failure.example.test",
							},
							"writer",
						),
					),
				).rejects.toThrow("域名匹配多个客户");
			if (!createCompanyTool.execute)
				throw Error("Agent creation tool missing");
			const resultFromTool = await createCompanyTool.execute(
				{
					name: "Ambiguous tool fixture",
					customerType: "LEAD",
					...(kind === "company"
						? { domain: "number-failure.example.test" }
						: {
								contact: {
									firstName: "Ambiguous",
									email: "api@number-failure.example.test",
								},
							}),
				},
				{ session } as never,
			);
			assertSingleToolResult(resultFromTool);
			expect(resultFromTool.created).toBe(true);
			if (!resultFromTool.created)
				throw Error("Explicit Agent creation required");
			const afterToolCreation = (
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString();
			expect(afterToolCreation).toBe((BigInt(beforeRollback) + 1n).toString());
			await raw.contact.deleteMany({
				where: { companyId: resultFromTool.companyId },
			});
			await raw.company.delete({ where: { id: resultFromTool.companyId } });
			beforeRollback = afterToolCreation;
			await expect(
				intake.createCustomerFromThreadManual(
					failingThread.id,
					{
						...apiInput,
						threadId: failingThread.id,
						email: "api@number-failure.example.test",
						companyName: "Ambiguous API customer",
					},
					"writer",
				),
			).rejects.toThrow("邮箱或域名匹配多个客户或联系人");
			const result = await fileMailThread(ambiguousInput, "writer", true, raw);
			expect(result).toEqual({
				filed: false,
				reason:
					"Multiple customers or contacts match this sender. Select the customer and contact explicitly.",
			});
			expect(
				(
					await raw.emailThread.findUniqueOrThrow({
						where: { id: failingThread.id },
					})
				).contactId,
			).toBeNull();
			expect(
				(
					await raw.customerNumberSequence.findUniqueOrThrow({
						where: { id: WORKSPACE_ID },
					})
				).value.toString(),
			).toBe(beforeRollback);
		};
		await rejectAmbiguity("contact");
		await raw.contact.deleteMany({
			where: { id: { in: ambiguousContacts.map((contact) => contact.id) } },
		});
		await raw.$executeRawUnsafe(
			'CREATE UNIQUE INDEX "contact_email_key" ON contact(email)',
		);
		await raw.$executeRawUnsafe('DROP INDEX IF EXISTS "company_domain_key"');
		const ambiguousCompanies = await Promise.all(
			["First", "Second"].map((name) =>
				raw.company.create({
					data: {
						name,
						domain: "number-failure.example.test",
						ownerId: "writer",
					},
				}),
			),
		);
		await rejectAmbiguity("company");
		const chosen = ambiguousCompanies[0];
		if (!chosen) throw Error("Ambiguous company fixture required");
		const explicitContact = await withAccess(contactScope, () =>
			contacts.create(
				{
					firstName: "Explicit customer",
					email: "explicit@number-failure.example.test",
					companyId: chosen.id,
				},
				"writer",
			),
		);
		expect(
			(
				await raw.contact.findUniqueOrThrow({
					where: { id: explicitContact.id },
				})
			).companyId,
		).toBe(chosen.id);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe(beforeRollback);
		const connection = new GoogleConnectionService(
			raw,
			{} as never,
			{} as never,
			new GoogleMatchService(
				raw,
				directory,
				agent as never,
				{ record: async () => {} } as never,
			),
			{ recomputeAll: async () => {} } as never,
		);
		await expect(
			connection.suppressDomain(
				"number-failure.example.test",
				{ purge: true },
				"writer",
			),
		).rejects.toThrow();
		const purgeTargets = [
			...ambiguousCompanies.map((company) => company.id),
			apiResult.companyId,
		];
		const purgeThreads = await Promise.all(
			purgeTargets.map((companyId, index) =>
				raw.emailThread.create({
					data: {
						rootMessageId: `purge-owned-${index}@example.invalid`,
						firstMessageAt: now,
						lastMessageAt: now,
						companyId,
					},
				}),
			),
		);
		const purgeEvents = await Promise.all(
			purgeTargets.map((companyId, index) =>
				raw.calendarEvent.create({
					data: {
						iCalUid: `purge-owned-${index}@example.invalid`,
						originalStartTime: now,
						startsAt: now,
						endsAt: new Date(now.getTime() + 3600000),
						syncedByUserId: "writer",
						companyId,
						status: "confirmed",
					},
				}),
			),
		);
		await raw.member.update({
			where: {
				organizationId_userId: {
					organizationId: WORKSPACE_ID,
					userId: "writer",
				},
			},
			data: { role: "owner" },
		});
		expect(
			(
				await connection.suppressDomain(
					"number-failure.example.test",
					{ purge: true },
					"writer",
				)
			).purged,
		).toBe(4);
		expect(
			await raw.suppressedDomain.count({
				where: { domain: "number-failure.example.test" },
			}),
		).toBe(1);
		expect(
			await raw.emailThread.count({ where: { id: purgeThreads[2]?.id } }),
		).toBe(1);
		expect(
			await raw.calendarEvent.count({ where: { id: purgeEvents[2]?.id } }),
		).toBe(1);
		await raw.member.update({
			where: {
				organizationId_userId: {
					organizationId: WORKSPACE_ID,
					userId: "writer",
				},
			},
			data: { role: "member" },
		});
		await raw.company.deleteMany({
			where: { id: { in: ambiguousCompanies.map((company) => company.id) } },
		});
		await raw.$executeRawUnsafe(
			'CREATE UNIQUE INDEX "company_domain_key" ON company(domain)',
		);
		await expect(
			raw.$transaction(async (tx) => {
				await reserveCustomerNumber(tx);
				throw Error("Deliberate transaction failure");
			}),
		).rejects.toThrow("Deliberate transaction failure");
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe(beforeRollback);
		await raw.accessRole.update({
			where: { id: "writer-role" },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		await expect(create("Revoked allocation")).rejects.toThrow();
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe(beforeRollback);
		expect(
			await raw.company.count({ where: { name: "Revoked allocation" } }),
		).toBe(0);
		const boundary = await raw.company.create({
			data: {
				name: "Boundary seed",
				customerNumber: "9".repeat(100),
				ownerId: "hidden",
			},
		});
		await expect(
			raw.$transaction((tx) => reserveCustomerNumber(tx)),
		).rejects.toBeInstanceOf(CustomerNumberExhaustedError);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe(beforeRollback);
		await raw.company.update({
			where: { id: boundary.id },
			data: { customerNumber: "1".repeat(101) },
		});
		await expect(
			raw.$transaction((tx) => reserveCustomerNumber(tx)),
		).rejects.toBeInstanceOf(CustomerNumberExhaustedError);
		expect(
			(
				await raw.customerNumberSequence.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).value.toString(),
		).toBe(beforeRollback);
	} finally {
		await raw.$disconnect();
	}
}, 120000);
