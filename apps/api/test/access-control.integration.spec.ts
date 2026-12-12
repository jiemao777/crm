import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, type Prisma } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { WORKSPACE_ID } from "@crm/db/workspace";
import ExcelJS from "exceljs";
import { taskAccessAllowed } from "../../agent/agent/lib/access";
import { searchCrm } from "../../agent/agent/lib/lookup";
import { withReadAccess } from "../../agent/agent/lib/read-access";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import {
	type CompanyListInput,
	companyListInput,
} from "../src/companies/companies.contracts";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerBulkFieldsService } from "../src/companies/customer-bulk-fields.service";
import { customerCommunicationAnalyticsInput } from "../src/companies/customer-communication-analytics.contracts";
import { CustomerCommunicationAnalyticsService } from "../src/companies/customer-communication-analytics.service";
import { CustomerDocumentMailArchiveService } from "../src/companies/customer-document-mail-archive.service";
import { readVerifiedCustomerDocument } from "../src/companies/customer-document-storage";
import { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";
import { CustomerFollowsService } from "../src/companies/customer-follows.service";
import { customerGroupSaveInput } from "../src/companies/customer-groups.contracts";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";
import { CustomerHistoryService } from "../src/companies/customer-history.service";
import { customerImportStartInput } from "../src/companies/customer-import.contracts";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { customerSalesAnalyticsInput } from "../src/companies/customer-sales-analytics.contracts";
import { CustomerSalesAnalyticsService } from "../src/companies/customer-sales-analytics.service";
import { customerSegmentSaveInput } from "../src/companies/customer-segments.contracts";
import { CustomerSegmentsService } from "../src/companies/customer-segments.service";
import {
	customerTagListInput,
	customerTagSaveInput,
} from "../src/companies/customer-tags.contracts";
import { CustomerTagsService } from "../src/companies/customer-tags.service";
import { resolveOwnerId } from "../src/crm/access";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { SalesOrderDocumentGenerationService } from "../src/deals/sales-order-document-generation.service";
import { salesOrderDocumentSnapshot } from "../src/deals/sales-order-document-snapshot";
import { SalesOrderDocumentTemplatesService } from "../src/deals/sales-order-document-templates.service";
import { ConversationService } from "../src/google/conversation.service";
import { EmailDraftService } from "../src/google/email-draft.service";
import { MailComposeService } from "../src/google/mail-compose.service";
import { MailInquiryService } from "../src/google/mail-inquiry.service";
import { SearchService } from "../src/search/search.service";
import { WorkspaceService } from "../src/workspace/workspace.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

const suffix = randomUUID();
const ids = {
	owner: `access-owner-${suffix}`,
	sales: `access-sales-${suffix}`,
	other: `access-other-${suffix}`,
	readonly: `access-readonly-${suffix}`,
};
const service = new AccessService(db);
const guarded = accessDatabase(db);
let ownCompany = "";
let otherCompany = "";
let foreignParentContact = "";
const extraRoles: string[] = [];
const extraTeams: string[] = [];
const extraThreads: string[] = [];
const database = new URL(process.env.DATABASE_URL ?? "");
if (
	!isOwnedTestDatabase() &&
	(database.hostname !== "127.0.0.1" ||
		!["55440", "55441"].includes(database.port) ||
		database.pathname !== "/crm_access_control_20261006")
)
	throw new Error("Dedicated authorization test database required.");
const users = Object.values(ids);
let beforePolicy:
	| Prisma.AccessPolicyGetPayload<Record<string, never>>
	| null
	| undefined;
let workspaceCreated = false;
let windowsXlsxWakeup: ReturnType<typeof setInterval> | undefined;

beforeAll(async () => {
	if (process.platform === "win32")
		windowsXlsxWakeup = setInterval(() => {}, 10);
	await useEmptyCustomerFieldCatalog(db);
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Access checks",
				slug: "access-checks",
				createdAt: new Date(),
			},
		});
		workspaceCreated = true;
	}
	for (const [role, id] of Object.entries(ids)) {
		await db.user.create({
			data: { id, name: role, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: "workspace",
				createdAt: new Date(),
				role: role === "owner" ? "owner" : "member",
			},
		});
	}
	await service.initialize(ids.owner);
	await service.assign(ids.owner, {
		userId: ids.sales,
		roleIds: ["access-sales"],
		teamIds: [],
		version: 0,
	});
	await service.assign(ids.owner, {
		userId: ids.readonly,
		roleIds: ["access-readonly"],
		teamIds: [],
		version: 0,
	});
	ownCompany = (
		await db.company.create({
			data: {
				name: `Own ${suffix}`,
				ownerId: ids.sales,
				leadSource: "Website",
			},
		})
	).id;
	otherCompany = (
		await db.company.create({
			data: {
				name: `Hidden ${suffix}`,
				ownerId: ids.other,
				leadSource: "Referral",
			},
		})
	).id;
	foreignParentContact = (
		await db.contact.create({
			data: {
				firstName: `Own contact ${suffix}`,
				ownerId: ids.sales,
				companyId: otherCompany,
			},
		})
	).id;
	const hiddenPrimary = await db.contact.create({
		data: {
			firstName: `Foreign contact ${suffix}`,
			email: `hidden-primary-${suffix}@example.test`,
			ownerId: ids.other,
			companyId: ownCompany,
		},
	});
	await db.company.update({
		where: { id: ownCompany },
		data: { primaryContactId: hiddenPrimary.id },
	});
	await db.accessPolicy.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
});

afterAll(async () => {
	try {
		await db.$transaction(
			async (tx) => {
				const imported = await tx.company.findMany({
					where: { importRow: { job: { createdById: { in: users } } } },
					select: { id: true },
				});
				const companyIds = [
					ownCompany,
					otherCompany,
					...imported.map((row) => row.id),
				];
				await tx.agentTask.deleteMany({
					where: {
						OR: [
							{ userId: { in: users } },
							{ companyId: { in: companyIds } },
							{ emailThreadId: { in: extraThreads } },
						],
					},
				});
				await tx.accessAudit.deleteMany({ where: { actorId: { in: users } } });
				await tx.company.deleteMany({
					where: { id: { in: companyIds } },
				});
				await tx.customerImportJob.deleteMany({
					where: { createdById: { in: users } },
				});
				await tx.contact.deleteMany({ where: { ownerId: { in: users } } });
				await tx.emailThread.deleteMany({
					where: { id: { in: extraThreads } },
				});
				await tx.accessMember.deleteMany({ where: { userId: { in: users } } });
				await tx.accessMailboxGrant.deleteMany({
					where: {
						OR: [{ ownerId: { in: users } }, { recipientId: { in: users } }],
					},
				});
				await tx.accessRecordShare.deleteMany({
					where: { userId: { in: users } },
				});
				await tx.accessRole.deleteMany({ where: { id: { in: extraRoles } } });
				await tx.accessTeam.deleteMany({ where: { id: { in: extraTeams } } });
				await tx.member.deleteMany({ where: { userId: { in: users } } });
				await tx.user.deleteMany({ where: { id: { in: users } } });
				if (beforePolicy !== undefined) {
					if (beforePolicy)
						await tx.accessPolicy.upsert({
							where: { id: WORKSPACE_ID },
							create: beforePolicy,
							update: beforePolicy,
						});
					else
						await tx.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
				}
				if (
					workspaceCreated &&
					(await tx.member.count({
						where: { organizationId: WORKSPACE_ID },
					})) === 0
				)
					await tx.organization.deleteMany({ where: { id: WORKSPACE_ID } });
			},
			{ timeout: 15000 },
		);
		expect(
			await db.accessAudit.count({ where: { actorId: { in: users } } }),
		).toBe(0);
		expect(await db.agentTask.count({ where: { userId: { in: users } } })).toBe(
			0,
		);
		if (beforePolicy !== undefined)
			expect(
				await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
			).toEqual(beforePolicy);
	} finally {
		await db.$disconnect().finally(() => clearInterval(windowsXlsxWakeup));
	}
});

describe("authorization across query surfaces", () => {
	it("order document generation writes real XLSX and recovers a single authorized receipt", async () => {
		const root = await mkdtemp(join(tmpdir(), "crm-order-generation-"));
		const previousRoot = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
		const deal = await db.deal.create({
			data: {
				name: "Generation fixture",
				companyId: ownCompany,
				ownerId: ids.sales,
			},
		});
		const order = await db.salesOrder.create({
			data: {
				companyId: deal.companyId,
				orderNumber: `SO-${suffix}`,
				status: "CONFIRMED",
				dealId: deal.id,
				totalAmount: "0.10",
				items: {
					create: {
						description: "Generated product",
						quantity: "1.000",
						unitPrice: "0.10",
						totalPrice: "0.10",
					},
				},
			},
		});
		let templateId: string | undefined;
		const originalGenerationMember = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		try {
			const book = new ExcelJS.Workbook();
			book.addWorksheet("PI").getCell("A1").value = "Template";
			const template = await new SalesOrderDocumentTemplatesService(db).save(
				ids.sales,
				{
					requestId: randomUUID(),
					name: "Generate PI fixture",
					filename: "PI.xlsx",
					bindings: {
						sheet: "PI",
						cells: { A1: "order.number" },
						items: {
							startRow: 3,
							capacity: 5,
							columns: { A: "description", B: "totalPrice" },
						},
					},
				},
				Buffer.from(await book.xlsx.writeBuffer()),
			);
			templateId = template.id;
			const input = {
				requestId: randomUUID(),
				companyId: ownCompany,
				orderId: order.id,
				templateId,
				templateVersion: 1,
				folderId: null,
			};
			const generator = new SalesOrderDocumentGenerationService(db);
			const previewInput = {
				companyId: ownCompany,
				orderId: order.id,
				templateId,
				templateVersion: 1,
			};
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			const previewFile = await generator.previewFile(ids.sales, previewInput);
			process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
			expect(previewFile.filename).toBe(`${order.orderNumber}-PI.xlsx`);
			const previewWorkbook = new ExcelJS.Workbook();
			await previewWorkbook.xlsx.load(
				Uint8Array.from(previewFile.content).buffer,
			);
			expect(previewWorkbook.getWorksheet("PI")?.getCell("A1").value).toBe(
				order.orderNumber,
			);
			expect(previewWorkbook.getWorksheet("PI")?.getCell("A3").value).toBe(
				"Generated product",
			);
			expect((await readdir(root)).length).toBe(0);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { orderId: order.id },
				}),
			).toBe(0);
			expect(
				await db.customerDocument.count({ where: { sourceOrderId: order.id } }),
			).toBe(0);
			await expect(
				generator.previewFile(ids.readonly, previewInput),
			).rejects.toThrow();
			await expect(
				generator.previewFile(ids.sales, {
					...previewInput,
					expectedSnapshotSha256: "0".repeat(64),
				}),
			).rejects.toThrow();
			const concurrent = await Promise.all([
				generator.generate(ids.sales, input),
				generator.generate(ids.sales, input),
			]);
			expect(concurrent[0]).toEqual(concurrent[1]);
			const receipt = concurrent[0];
			if (!receipt) throw new Error("Generation receipt missing");
			expect(await generator.generate(ids.sales, input)).toEqual(receipt);
			const document = await db.customerDocument.findUniqueOrThrow({
				where: { id: receipt.id },
			});
			expect(document.source).toBe("SALES_ORDER");
			expect(document.sourceOrderId).toBe(order.id);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { requestId: input.requestId },
				}),
			).toBe(1);
			expect(
				await db.accessAudit.count({
					where: {
						action: "customer_document.generate_order",
						targetId: document.id,
					},
				}),
			).toBe(1);
			expect((await readdir(root)).length).toBe(1);
			const generated = new ExcelJS.Workbook();
			await generated.xlsx.load(
				Uint8Array.from(
					await readVerifiedCustomerDocument(
						root,
						document.storageKey,
						document,
						1024 * 1024,
					),
				).buffer,
			);
			expect(generated.getWorksheet("PI")?.getCell("A1").value).toBe(
				order.orderNumber,
			);
			expect(generated.getWorksheet("PI")?.getCell("A3").value).toBe(
				"Generated product",
			);
			expect(generated.getWorksheet("PI")?.getCell("B3").value).toBe(0.1);
			await expect(generator.generate(ids.readonly, input)).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, {
					...input,
					requestId: randomUUID(),
					companyId: otherCompany,
				}),
			).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, {
					...input,
					requestId: randomUUID(),
					folderId: "missing",
				}),
			).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, {
					...input,
					requestId: randomUUID(),
					expectedSnapshotSha256: "0".repeat(64),
				}),
			).rejects.toThrow();
			let transactions = 0;
			const uncertain = new SalesOrderDocumentGenerationService(
				new Proxy(db, {
					get(target, property, receiver) {
						if (property === "$transaction")
							return async (operation: unknown, options: unknown) => {
								transactions++;
								const committed = await Reflect.apply(
									target.$transaction,
									target,
									[operation, options],
								);
								if (transactions === 2)
									throw new Error(
										"Injected committed generation response failure",
									);
								return committed;
							};
						return Reflect.get(target, property, receiver);
					},
				}),
			);
			const recovered = await uncertain.generate(ids.sales, {
				...input,
				requestId: randomUUID(),
			});
			expect(transactions).toBe(3);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { documentId: recovered.id },
				}),
			).toBe(1);
			expect((await readdir(root)).length).toBe(2);
			let changedTransactions = 0;
			const changedOrder = new SalesOrderDocumentGenerationService(
				new Proxy(db, {
					get(target, property, receiver) {
						if (property === "$transaction")
							return async (operation: unknown, options: unknown) => {
								changedTransactions++;
								if (changedTransactions === 2)
									await target.salesOrder.update({
										where: { id: order.id },
										data: { notes: "Changed before generation commit" },
									});
								return Reflect.apply(target.$transaction, target, [
									operation,
									options,
								]);
							};
						return Reflect.get(target, property, receiver);
					},
				}),
			);
			await expect(
				changedOrder.generate(ids.sales, { ...input, requestId: randomUUID() }),
			).rejects.toThrow();
			expect((await readdir(root)).length).toBe(2);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { orderId: order.id },
				}),
			).toBe(2);
			await db.salesOrder.update({
				where: { id: order.id },
				data: { notes: null },
			});
			let revokedTransactions = 0;
			const revokedRequestId = randomUUID();
			const revokedGenerator = new SalesOrderDocumentGenerationService(
				new Proxy(db, {
					get(target, property, receiver) {
						if (property === "$transaction")
							return async (operation: unknown, options: unknown) => {
								revokedTransactions++;
								if (revokedTransactions === 2) {
									const member = await target.accessMember.findUniqueOrThrow({
										where: { userId: ids.sales },
									});
									await service.assign(ids.owner, {
										userId: ids.sales,
										roleIds: ["access-readonly"],
										teamIds: member.teamIds,
										managedTeamIds: member.managedTeamIds,
										version: member.version,
									});
								}
								return Reflect.apply(target.$transaction, target, [
									operation,
									options,
								]);
							};
						return Reflect.get(target, property, receiver);
					},
				}),
			);
			const revokedResult = await revokedGenerator
				.generate(ids.sales, { ...input, requestId: revokedRequestId })
				.then(
					() => null,
					(error) => error,
				);
			expect(revokedResult?.getStatus()).toBe(403);
			expect(revokedTransactions).toBe(3);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { requestId: revokedRequestId },
				}),
			).toBe(0);
			expect(
				await db.customerDocument.count({ where: { sourceOrderId: order.id } }),
			).toBe(2);
			expect(
				await db.accessAudit.count({
					where: {
						action: "customer_document.generate_order",
						after: { path: ["requestId"], equals: revokedRequestId },
					},
				}),
			).toBe(0);
			expect((await readdir(root)).length).toBe(2);
			const revokedMember = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: originalGenerationMember.roleIds,
				teamIds: originalGenerationMember.teamIds,
				managedTeamIds: originalGenerationMember.managedTeamIds,
				version: revokedMember.version,
			});
			revokedTransactions = 0;
			const revokedPreview = await revokedGenerator
				.previewFile(ids.sales, previewInput)
				.then(
					() => null,
					(error) => error,
				);
			expect(revokedPreview?.getStatus()).toBe(403);
			expect(revokedTransactions).toBe(2);
			expect((await readdir(root)).length).toBe(2);
			const previewRevokedMember = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: originalGenerationMember.roleIds,
				teamIds: originalGenerationMember.teamIds,
				managedTeamIds: originalGenerationMember.managedTeamIds,
				version: previewRevokedMember.version,
			});
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: new Date() },
			});
			await expect(generator.generate(ids.sales, input)).rejects.toThrow();
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			await db.salesOrder.update({
				where: { id: order.id },
				data: { notes: "Changed order snapshot" },
			});
			await expect(generator.generate(ids.sales, input)).rejects.toThrow();
			expect((await readdir(root)).length).toBe(2);
			await new SalesOrderDocumentTemplatesService(db).remove(ids.sales, {
				templateId,
				expectedVersion: 1,
			});
			expect(
				await db.salesOrderDocumentTemplateVersion.count({
					where: { templateId },
				}),
			).toBe(1);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { orderId: order.id },
				}),
			).toBe(2);
			expect(
				await db.customerDocument.count({ where: { sourceOrderId: order.id } }),
			).toBe(2);
			expect(
				await readVerifiedCustomerDocument(
					root,
					document.storageKey,
					document,
					1024 * 1024,
				),
			).toBeInstanceOf(Buffer);
			await expect(
				generator.previewFile(ids.sales, previewInput),
			).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, { ...input, requestId: randomUUID() }),
			).rejects.toThrow();
			expect((await readdir(root)).length).toBe(2);
		} finally {
			const currentGenerationMember = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			if (
				JSON.stringify(currentGenerationMember.roleIds) !==
				JSON.stringify(originalGenerationMember.roleIds)
			)
				await service.assign(ids.owner, {
					userId: ids.sales,
					roleIds: originalGenerationMember.roleIds,
					teamIds: originalGenerationMember.teamIds,
					managedTeamIds: originalGenerationMember.managedTeamIds,
					version: currentGenerationMember.version,
				});
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			await db.salesOrderDocumentGeneration.deleteMany({
				where: { orderId: order.id },
			});
			await db.customerDocument.deleteMany({
				where: { sourceOrderId: order.id },
			});
			if (templateId) {
				await db.salesOrderDocumentTemplateVersion.deleteMany({
					where: { templateId },
				});
				await db.salesOrderDocumentTemplate.delete({
					where: { id: templateId },
				});
			}
			await db.deal.delete({ where: { id: deal.id } });
			for (const filename of await readdir(root)) {
				expect(filename).toMatch(/^[a-f0-9-]{36}(\.partial)?$/);
				await unlink(join(root, filename));
			}
			await rmdir(root);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { orderId: order.id },
				}),
			).toBe(0);
			expect(
				await db.customerDocument.count({ where: { sourceOrderId: order.id } }),
			).toBe(0);
			if (previousRoot === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousRoot;
		}
	}, 30000);
	it("order document generation writes real XLSX export edits without changing the template", async () => {
		const root = await mkdtemp(join(tmpdir(), "crm-export-edits-"));
		const previousRoot = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
		const deal = await db.deal.create({
			data: {
				name: "Export edits fixture",
				companyId: ownCompany,
				ownerId: ids.sales,
			},
		});
		const order = await db.salesOrder.create({
			data: {
				companyId: deal.companyId,
				orderNumber: `EXPORT-${suffix}`,
				status: "CONFIRMED",
				dealId: deal.id,
				totalAmount: "0.00",
			},
		});
		const book = new ExcelJS.Workbook();
		book.addWorksheet("PI").getCell("A1").value = "Original template";
		const source = Buffer.from(await book.xlsx.writeBuffer());
		const templates = new SalesOrderDocumentTemplatesService(db);
		const template = await templates.save(
			ids.sales,
			{
				requestId: randomUUID(),
				name: "Export edits",
				filename: "PI.xlsx",
				bindings: { sheet: "PI", cells: { A1: "order.number" } },
			},
			source,
		);
		const generator = new SalesOrderDocumentGenerationService(db);
		const edits = [
			{
				sheet: "PI",
				address: "A1",
				value: "Edited export",
				style: { underline: true },
				merge: { endAddress: "B1", discardOtherValues: false },
			},
		];
		const printSettings = [
			{ sheet: "PI", paperSize: "A4", header: "Export header" },
		];
		const input = {
			requestId: randomUUID(),
			companyId: ownCompany,
			orderId: order.id,
			templateId: template.id,
			templateVersion: 1,
			edits,
			printSettings,
		};
		try {
			const preview = await generator.previewFile(ids.sales, {
				companyId: ownCompany,
				orderId: order.id,
				templateId: template.id,
				templateVersion: 1,
				edits,
			});
			const previewBook = new ExcelJS.Workbook();
			await previewBook.xlsx.load(Uint8Array.from(preview.content).buffer);
			expect(previewBook.getWorksheet("PI")?.getCell("A1").value).toBe(
				"Edited export",
			);
			expect(previewBook.getWorksheet("PI")?.getCell("B1").master.address).toBe(
				"A1",
			);
			const receipt = await generator.generate(ids.sales, input);
			expect(await generator.generate(ids.sales, input)).toEqual(receipt);
			await expect(
				generator.generate(ids.sales, {
					...input,
					edits: [{ sheet: "PI", address: "A1", value: "Different" }],
				}),
			).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, { ...input, edits: undefined }),
			).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, {
					...input,
					edits: [
						{
							...edits[0],
							merge: { endAddress: "C1", discardOtherValues: false },
						},
					],
				}),
			).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, { ...input, printSettings: undefined }),
			).rejects.toThrow();
			await expect(
				generator.generate(ids.sales, {
					...input,
					printSettings: [{ sheet: "PI", header: "Different header" }],
				}),
			).rejects.toThrow();
			const document = await db.customerDocument.findUniqueOrThrow({
				where: { id: receipt.id },
			});
			const exported = new ExcelJS.Workbook();
			await exported.xlsx.load(
				Uint8Array.from(
					await readVerifiedCustomerDocument(
						root,
						document.storageKey,
						document,
						1024 * 1024,
					),
				).buffer,
			);
			expect(exported.getWorksheet("PI")?.getCell("A1").value).toBe(
				"Edited export",
			);
			expect(exported.getWorksheet("PI")?.getCell("A1").font.underline).toBe(
				true,
			);
			expect(exported.getWorksheet("PI")?.getCell("B1").master.address).toBe(
				"A1",
			);
			expect(exported.getWorksheet("PI")?.pageSetup.paperSize).toBe(9);
			expect(exported.getWorksheet("PI")?.headerFooter.oddHeader).toBe(
				"&CExport header",
			);
			expect(
				(await templates.asset(ids.sales, template.id, 1)).content,
			).toEqual(source);
			expect(
				await db.salesOrderDocumentTemplateVersion.count({
					where: { templateId: template.id },
				}),
			).toBe(1);
			expect(
				await db.salesOrderDocumentGeneration.count({
					where: { orderId: order.id },
				}),
			).toBe(1);
			expect((await readdir(root)).length).toBe(1);
		} finally {
			await db.salesOrderDocumentGeneration.deleteMany({
				where: { orderId: order.id },
			});
			await db.customerDocument.deleteMany({
				where: { sourceOrderId: order.id },
			});
			await db.salesOrderDocumentTemplateVersion.deleteMany({
				where: { templateId: template.id },
			});
			await db.salesOrderDocumentTemplate.delete({
				where: { id: template.id },
			});
			await db.deal.delete({ where: { id: deal.id } });
			for (const filename of await readdir(root))
				await unlink(join(root, filename));
			await rmdir(root);
			if (previousRoot === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousRoot;
		}
	}, 30000);

	it("order template revisions preserve assets and reject foreign or stale writes", async () => {
		const book = new ExcelJS.Workbook();
		book.addWorksheet("PI").getCell("A1").value = "Original template";
		const bytes = Buffer.from(await book.xlsx.writeBuffer());
		const templates = new SalesOrderDocumentTemplatesService(db);
		const input = {
			requestId: randomUUID(),
			name: "Isolated PI",
			filename: "PI.xlsx",
			bindings: { sheet: "PI", cells: { A1: "order.number" } },
		};
		let templateId: string | undefined;
		try {
			const original = await templates.save(ids.sales, input, bytes);
			templateId = original.id;
			expect(await templates.save(ids.sales, input, bytes)).toEqual(original);
			expect(
				await db.salesOrderDocumentTemplateVersion.count({
					where: { templateId },
				}),
			).toBe(1);
			expect((await templates.asset(ids.sales, templateId, 1)).content).toEqual(
				bytes,
			);
			expect(
				(await templates.list(ids.sales)).some(
					(template) => template.id === templateId,
				),
			).toBe(true);
			expect(
				(await templates.list(ids.other)).some(
					(template) => template.id === templateId,
				),
			).toBe(false);
			await expect(templates.asset(ids.other, templateId, 1)).rejects.toThrow();
			await expect(
				templates.save(ids.sales, { ...input, name: "Changed request" }, bytes),
			).rejects.toThrow();
			await expect(
				templates.save(
					ids.other,
					{ ...input, requestId: randomUUID(), templateId, expectedVersion: 1 },
					bytes,
				),
			).rejects.toThrow();
			const nextInput = {
				...input,
				requestId: randomUUID(),
				templateId,
				expectedVersion: 1,
				name: "Revised PI",
			};
			const revision = await templates.save(ids.sales, nextInput, bytes);
			expect(revision.version).toBe(2);
			expect((await templates.asset(ids.sales, templateId, 1)).content).toEqual(
				bytes,
			);
			expect(await templates.save(ids.sales, input, bytes)).toEqual(original);
			await expect(
				templates.save(
					ids.sales,
					{ ...nextInput, requestId: randomUUID() },
					bytes,
				),
			).rejects.toThrow();
			expect(
				await db.salesOrderDocumentTemplateVersion.count({
					where: { templateId },
				}),
			).toBe(2);
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: new Date() },
			});
			await expect(templates.asset(ids.sales, templateId, 1)).rejects.toThrow();
			await expect(
				templates.save(ids.sales, nextInput, bytes),
			).rejects.toThrow();
			await expect(
				templates.remove(ids.sales, { templateId, expectedVersion: 2 }),
			).rejects.toThrow();
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			await expect(
				templates.remove(ids.other, { templateId, expectedVersion: 2 }),
			).rejects.toThrow();
			await expect(
				templates.remove(ids.sales, { templateId, expectedVersion: 1 }),
			).rejects.toThrow();
			let deleteTransactions = 0;
			const uncertainDeletion = new SalesOrderDocumentTemplatesService(
				new Proxy(db, {
					get(target, property, receiver) {
						if (property === "$transaction")
							return async (operation: unknown, options: unknown) => {
								deleteTransactions++;
								const result = await Reflect.apply(
									target.$transaction,
									target,
									[operation, options],
								);
								if (deleteTransactions === 1)
									throw new Error(
										"Injected committed template deletion response failure",
									);
								return result;
							};
						return Reflect.get(target, property, receiver);
					},
				}),
			);
			const removed = await uncertainDeletion.remove(ids.sales, {
				templateId,
				expectedVersion: 2,
			});
			expect(deleteTransactions).toBe(2);
			expect(removed).toEqual({ id: templateId, version: 3 });
			expect(
				await templates.remove(ids.sales, { templateId, expectedVersion: 2 }),
			).toEqual(removed);
			expect(
				await db.accessAudit.count({
					where: {
						action: "sales_order_document_template.delete",
						targetId: templateId,
					},
				}),
			).toBe(1);
			expect(
				(await templates.list(ids.sales)).some(
					(template) => template.id === templateId,
				),
			).toBe(false);
			expect(
				await db.salesOrderDocumentTemplateVersion.count({
					where: { templateId },
				}),
			).toBe(2);
			expect(
				Buffer.from(
					(
						await db.salesOrderDocumentTemplateVersion.findUniqueOrThrow({
							where: { templateId_version: { templateId, version: 1 } },
						})
					).content,
				),
			).toEqual(bytes);
			await expect(templates.asset(ids.sales, templateId, 1)).rejects.toThrow();
			await expect(
				templates.save(ids.sales, nextInput, bytes),
			).rejects.toThrow();
		} finally {
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			if (templateId) {
				await db.salesOrderDocumentTemplateVersion.deleteMany({
					where: { templateId },
				});
				await db.salesOrderDocumentTemplate.delete({
					where: { id: templateId },
				});
				expect(
					await db.salesOrderDocumentTemplateVersion.count({
						where: { templateId },
					}),
				).toBe(0);
			}
		}
	}, 30000);
	it("customer bulk fields enforce actual scope and preserve history on denied batches", async () => {
		const bulk = new CustomerBulkFieldsService(db, service);
		const input = {
			companyIds: [ownCompany],
			field: "customerStarRating" as const,
			value: 4,
		};
		const historyCount = () =>
			db.customerHistoryEvent.count({ where: { companyId: ownCompany } });
		const initialHistory = await historyCount();
		try {
			const result = await bulk.apply(ids.sales, input);
			expect(result.updated).toBe(1);
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: ownCompany } }))
					.customerStarRating,
			).toBe(4);
			expect(await historyCount()).toBe(initialHistory + 1);
			await bulk.apply(ids.sales, input);
			expect(await historyCount()).toBe(initialHistory + 1);
			await expect(
				bulk.apply(ids.readonly, { ...input, value: 5 }),
			).rejects.toThrow();
			await expect(
				bulk.apply(ids.sales, {
					...input,
					companyIds: [ownCompany, otherCompany],
					value: 5,
				}),
			).rejects.toThrow();
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: ownCompany } }))
					.customerStarRating,
			).toBe(4);
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: otherCompany } }))
					.customerStarRating,
			).toBeNull();
			expect(await historyCount()).toBe(initialHistory + 1);
			await db.company.update({
				where: { id: ownCompany },
				data: { poolState: "PUBLIC", ownerId: null, poolEnteredAt: new Date() },
			});
			await expect(
				bulk.apply(ids.sales, { ...input, value: 5 }),
			).rejects.toThrow();
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: ownCompany } }))
					.customerStarRating,
			).toBe(4);
			expect(await historyCount()).toBe(initialHistory + 1);
		} finally {
			await db.company.update({
				where: { id: ownCompany },
				data: {
					poolState: "PRIVATE",
					ownerId: ids.sales,
					poolEnteredAt: null,
					customerStarRating: null,
				},
			});
		}
	});

	it("customer bulk fields enforce actual scope for configured fields and history", async () => {
		const bulk = new CustomerBulkFieldsService(db, service);
		const original = await db.company.findUniqueOrThrow({
			where: { id: ownCompany },
		});
		const type = await db.customerBusinessType.create({
			data: { name: `bulk-${suffix}`.slice(0, 32) },
		});
		const stage = await db.customerStage.create({
			data: { name: `bulk-${suffix}`.slice(0, 32), color: "#0A6AFF" },
		});
		const history = () =>
			db.customerHistoryEvent.findMany({
				where: { companyId: ownCompany },
				orderBy: { createdAt: "asc" },
			});
		const initial = await history();
		try {
			for (const change of [
				{ field: "purchaseIntent" as const, value: "HIGH" as const },
				{ field: "annualPurchaseBand" as const, value: "USD_OVER_5M" as const },
				{ field: "businessTypeId" as const, value: type.id },
				{ field: "customerStageId" as const, value: stage.id },
			]) {
				const result = await bulk.apply(ids.sales, {
					companyIds: [ownCompany],
					...change,
				});
				expect(result.updated).toBe(1);
				expect(
					(await db.company.findUniqueOrThrow({ where: { id: ownCompany } }))[
						change.field
					],
				).toBe(change.value);
				const count = (await history()).length;
				await bulk.apply(ids.sales, { companyIds: [ownCompany], ...change });
				expect((await history()).length).toBe(count);
			}
			const events = (await history()).filter(
				(event) => !initial.some((previous) => previous.id === event.id),
			);
			expect(events).toHaveLength(4);
			expect(events.flatMap((event) => event.changes)).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ field: "purchaseIntent", after: "HIGH" }),
					expect.objectContaining({
						field: "annualPurchaseBand",
						after: "USD_OVER_5M",
					}),
					expect.objectContaining({ field: "businessType", after: type.name }),
					expect.objectContaining({ field: "stage", after: stage.name }),
				]),
			);
			const beforeDenied = await db.company.findUniqueOrThrow({
				where: { id: ownCompany },
			});
			for (const field of ["businessTypeId", "customerStageId"] as const) {
				await expect(
					bulk.apply(ids.sales, {
						companyIds: [ownCompany],
						field,
						value: `missing-${suffix}`,
					}),
				).rejects.toThrow();
			}
			expect(
				await db.company.findUniqueOrThrow({ where: { id: ownCompany } }),
			).toEqual(beforeDenied);
			expect((await history()).length).toBe(initial.length + 4);
		} finally {
			await db.company.update({
				where: { id: ownCompany },
				data: {
					purchaseIntent: original.purchaseIntent,
					annualPurchaseBand: original.annualPurchaseBand,
					businessTypeId: original.businessTypeId,
					customerStageId: original.customerStageId,
				},
			});
			await db.customerBusinessType.delete({ where: { id: type.id } });
			await db.customerStage.delete({ where: { id: stage.id } });
		}
	});

	it("customer bulk fields enforce actual scope and roll back failed history writes", async () => {
		const original = await db.company.findUniqueOrThrow({
			where: { id: ownCompany },
		});
		const second = await db.company.create({
			data: { name: `Bulk rollback ${suffix}`, ownerId: ids.sales },
		});
		const companyIds = [ownCompany, second.id];
		const historyCount = () =>
			db.customerHistoryEvent.count({
				where: { companyId: { in: companyIds } },
			});
		const initialHistory = await historyCount();
		const before = await db.company.findMany({
			where: { id: { in: companyIds } },
			orderBy: { id: "asc" },
		});
		let historyWrites = 0;
		const failingDb = new Proxy(db, {
			get(target, property, receiver) {
				if (property === "$transaction")
					return async (
						operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
						options: unknown,
					) =>
						Reflect.apply(target.$transaction, target, [
							async (tx: Prisma.TransactionClient) =>
								operation(
									new Proxy(tx, {
										get(transaction, key, transactionReceiver) {
											if (key === "customerHistoryEvent")
												return new Proxy(transaction.customerHistoryEvent, {
													get(delegate, method, delegateReceiver) {
														if (method === "create")
															return async (...args: unknown[]) => {
																historyWrites++;
																if (historyWrites === 2)
																	throw new Error(
																		"Injected second customer history write failure",
																	);
																return Reflect.apply(
																	delegate.create,
																	delegate,
																	args,
																);
															};
														return Reflect.get(
															delegate,
															method,
															delegateReceiver,
														);
													},
												});
											return Reflect.get(transaction, key, transactionReceiver);
										},
									}),
								),
							options,
						]);
				return Reflect.get(target, property, receiver);
			},
		});
		try {
			await expect(
				new CustomerBulkFieldsService(failingDb, service).apply(ids.sales, {
					companyIds,
					field: "customerStarRating",
					value: original.customerStarRating === 5 ? 4 : 5,
				}),
			).rejects.toThrow("Injected second customer history write failure");
			expect(historyWrites).toBe(2);
			expect(
				await db.company.findMany({
					where: { id: { in: companyIds } },
					orderBy: { id: "asc" },
				}),
			).toEqual(before);
			expect(await historyCount()).toBe(initialHistory);
		} finally {
			await db.company.delete({ where: { id: second.id } });
		}
	});

	it("order template revisions preserve assets during structural edits", async () => {
		const book = new ExcelJS.Workbook();
		book.addWorksheet("PI").getCell("B3").value = "Original";
		const bytes = Buffer.from(await book.xlsx.writeBuffer());
		const templates = new SalesOrderDocumentTemplatesService(db);
		const original = await templates.save(
			ids.sales,
			{
				requestId: randomUUID(),
				name: "Structure",
				filename: "PI.xlsx",
				bindings: { sheet: "PI", cells: { B3: "order.number" } },
			},
			bytes,
		);
		const input = {
			templateId: original.id,
			expectedVersion: 1,
			requestId: randomUUID(),
			name: "Shifted",
			operations: [
				{ sheet: "PI", axis: "ROW", action: "INSERT", position: 2, count: 2 },
			],
		};
		try {
			await expect(templates.editStructure(ids.other, input)).rejects.toThrow();
			const revision = await templates.editStructure(ids.sales, input);
			expect(revision.version).toBe(2);
			expect(await templates.editStructure(ids.sales, input)).toEqual(revision);
			const edited = await templates.asset(ids.sales, original.id, 2);
			expect(edited.bindings).toEqual({
				sheet: "PI",
				cells: { B5: "order.number" },
			});
			const workbook = new ExcelJS.Workbook();
			await workbook.xlsx.load(Uint8Array.from(edited.content).buffer);
			expect(workbook.getWorksheet("PI")?.getCell("B5").value).toBe("Original");
			expect(
				(await templates.asset(ids.sales, original.id, 1)).content,
			).toEqual(bytes);
			await expect(
				templates.editStructure(ids.sales, {
					...input,
					requestId: randomUUID(),
				}),
			).rejects.toThrow();
			const removal = {
				...input,
				expectedVersion: 2,
				requestId: randomUUID(),
				operations: [
					{ sheet: "PI", axis: "ROW", action: "DELETE", position: 5, count: 1 },
				],
			};
			await expect(templates.editStructure(ids.sales, removal)).rejects.toThrow(
				"需要确认",
			);
			expect(
				await db.salesOrderDocumentTemplateVersion.count({
					where: { templateId: original.id },
				}),
			).toBe(2);
			const deleted = await templates.editStructure(ids.sales, {
				...removal,
				confirmRemovedBindings: true,
			});
			expect(deleted.removedBindings).toHaveLength(1);
			expect(deleted.version).toBe(3);
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: new Date() },
			});
			await expect(templates.editStructure(ids.sales, input)).rejects.toThrow();
		} finally {
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			await db.salesOrderDocumentTemplateVersion.deleteMany({
				where: { templateId: original.id },
			});
			await db.salesOrderDocumentTemplate.delete({
				where: { id: original.id },
			});
		}
	}, 30000);
	it("order template revisions preserve assets during web cell edits", async () => {
		const book = new ExcelJS.Workbook();
		book.addWorksheet("PI").getCell("A1").value = "Original";
		const bytes = Buffer.from(await book.xlsx.writeBuffer());
		const templates = new SalesOrderDocumentTemplatesService(db);
		const original = await templates.save(
			ids.sales,
			{
				requestId: randomUUID(),
				name: "Web edit",
				filename: "PI.xlsx",
				bindings: { sheet: "PI", cells: { A1: "order.number" } },
			},
			bytes,
		);
		const input = {
			templateId: original.id,
			expectedVersion: 1,
			requestId: randomUUID(),
			name: "Edited",
			edits: [
				{ sheet: "PI", address: "A1", value: "=literal" },
				{ sheet: "PI", address: "A2", value: { formula: "1+2" } },
			],
		};
		try {
			await expect(templates.editCells(ids.other, input)).rejects.toThrow();
			let transactions = 0;
			const uncertain = new SalesOrderDocumentTemplatesService(
				new Proxy(db, {
					get(target, property, receiver) {
						if (property === "$transaction")
							return async (operation: unknown, options: unknown) => {
								transactions++;
								const result = await Reflect.apply(
									target.$transaction,
									target,
									[operation, options],
								);
								if (transactions === 2)
									throw new Error("Injected committed edit response failure");
								return result;
							};
						return Reflect.get(target, property, receiver);
					},
				}),
			);
			const revision = await uncertain.editCells(ids.sales, input);
			expect(transactions).toBe(3);
			expect(revision.version).toBe(2);
			expect(await templates.editCells(ids.sales, input)).toEqual(revision);
			expect(
				(await templates.asset(ids.sales, original.id, 1)).content,
			).toEqual(bytes);
			const edited = await templates.asset(ids.sales, original.id, 2);
			const workbook = new ExcelJS.Workbook();
			await workbook.xlsx.load(Uint8Array.from(edited.content).buffer);
			expect(workbook.getWorksheet("PI")?.getCell("A1").value).toBe("=literal");
			expect(workbook.getWorksheet("PI")?.getCell("A2").formula).toBe("1+2");
			expect(workbook.getWorksheet("PI")?.getCell("A2").result).toBeUndefined();
			expect(
				await db.salesOrderDocumentTemplateVersion.count({
					where: { templateId: original.id },
				}),
			).toBe(2);
			expect(
				await db.accessAudit.count({
					where: {
						action: "sales_order_document_template.save",
						targetId: input.requestId,
					},
				}),
			).toBe(1);
			await expect(
				templates.editCells(ids.sales, { ...input, requestId: randomUUID() }),
			).rejects.toThrow();
			await expect(
				templates.editCells(ids.sales, {
					...input,
					edits: [{ ...input.edits[0], value: "different" }],
				}),
			).rejects.toThrow();
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: new Date() },
			});
			await expect(templates.editCells(ids.sales, input)).rejects.toThrow();
		} finally {
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			await db.salesOrderDocumentTemplateVersion.deleteMany({
				where: { templateId: original.id },
			});
			await db.salesOrderDocumentTemplate.delete({
				where: { id: original.id },
			});
		}
	}, 30000);
	it("order document snapshots preserve decimals and apply current read permissions", async () => {
		const deal = await db.deal.create({
			data: {
				name: "Isolated document snapshot",
				companyId: ownCompany,
				ownerId: ids.sales,
			},
		});
		const order = await db.salesOrder.create({
			data: {
				companyId: deal.companyId,
				orderNumber: `snapshot-${suffix}`,
				approvalState: "APPROVED",
				dealId: deal.id,
				totalAmount: "999999999999.99",
				items: {
					create: [
						{
							id: `snapshot-b-${suffix}`,
							description: "Second",
							quantity: "1.125",
							unitPrice: "0.10",
							totalPrice: "0.11",
							createdAt: new Date("2030-01-01"),
						},
						{
							id: `snapshot-a-${suffix}`,
							description: "First",
							quantity: "0.001",
							unitPrice: "999999999999.99",
							totalPrice: "999999999.99",
							createdAt: new Date("2030-01-01"),
						},
					],
				},
			},
		});
		try {
			const first = await salesOrderDocumentSnapshot(db, ids.sales, order.id);
			expect(first.snapshot.order.totalAmount).toBe("999999999999.99");
			expect(first.snapshot.items.map((item) => item.description)).toEqual([
				"First",
				"Second",
			]);
			expect(first.snapshot.items[0]?.quantity).toBe("0.001");
			expect(first.snapshot.items[0]?.unitPrice).toBe("999999999999.99");
			expect(first.snapshot.customer.id).toBe(ownCompany);
			expect(await salesOrderDocumentSnapshot(db, ids.sales, order.id)).toEqual(
				first,
			);
			await db.deal.update({
				where: { id: deal.id },
				data: { companyId: otherCompany },
			});
			await expect(
				salesOrderDocumentSnapshot(db, ids.sales, order.id),
			).rejects.toThrow();
			await db.deal.update({
				where: { id: deal.id },
				data: { companyId: ownCompany },
			});
			await db.salesOrder.update({
				where: { id: order.id },
				data: { notes: "New document version" },
			});
			expect(
				(await salesOrderDocumentSnapshot(db, ids.sales, order.id)).sha256,
			).not.toBe(first.sha256);
			await db.company.update({
				where: { id: ownCompany },
				data: { poolState: "PUBLIC", ownerId: null, poolEnteredAt: new Date() },
			});
			await expect(
				salesOrderDocumentSnapshot(db, ids.owner, order.id),
			).rejects.toThrow();
		} finally {
			await db.company.update({
				where: { id: ownCompany },
				data: { poolState: "PRIVATE", ownerId: ids.sales, poolEnteredAt: null },
			});
			await db.deal.delete({ where: { id: deal.id } });
			expect(await db.salesOrder.count({ where: { id: order.id } })).toBe(0);
		}
	});
	it("recent contact filtering uses actual contact times without exposing unreadable mail", async () => {
		const companies = new CompaniesService(
			guarded,
			{} as never,
			{ queuedCompanies: async () => new Set<string>() } as never,
			{} as never,
			{} as never,
			{} as never,
		);
		const activities: string[] = [];
		const threads: string[] = [];
		const now = new Date();
		const list = async () => {
			const context = await service.requestContext(
				ids.sales,
				"companies.list",
				false,
			);
			if (!context) throw new Error("Enabled policy required");
			return withAccess(context, () =>
				companies.list(
					companyListInput.parse({ q: suffix, contactWindow: "last7days" }),
					ids.sales,
				),
			);
		};
		try {
			for (const event of [
				{
					type: "CALL" as const,
					occurredAt: new Date(now.getTime() - 8 * 86400000),
				},
				{
					type: "MEETING" as const,
					occurredAt: new Date(now.getTime() + 86400000),
				},
				{ type: "NOTE" as const, occurredAt: now },
			]) {
				const row = await db.activity.create({
					data: { ...event, companyId: ownCompany, createdById: ids.sales },
				});
				activities.push(row.id);
			}
			expect((await list()).total).toBe(0);
			const recent = await db.activity.create({
				data: {
					type: "CALL",
					companyId: ownCompany,
					createdById: ids.sales,
					occurredAt: null,
					createdAt: now,
				},
			});
			activities.push(recent.id);
			const contacted = await list();
			expect(contacted.rows.map((row) => row.id)).toEqual([ownCompany]);
			expect(contacted.facetCounts?.contactWindow?.last7days).toBe(1);
			expect(contacted.rows[0]?.lastContactAt).toBe(now.toISOString());
			await db.activity.delete({ where: { id: recent.id } });
			const thread = await db.emailThread.create({
				data: {
					rootMessageId: `recent-filter-${suffix}`,
					companyId: ownCompany,
					firstMessageAt: now,
					lastMessageAt: now,
					messages: {
						create: {
							rfcMessageId: `recent-hidden-${suffix}`,
							syncedByUserId: ids.other,
							direction: "INBOUND",
							fromEmail: "fixture@example.test",
							recipients: [],
							sentAt: now,
							syncs: { create: { userId: ids.other, source: "fixture" } },
						},
					},
				},
			});
			threads.push(thread.id);
			extraThreads.push(thread.id);
			expect((await list()).total).toBe(0);
			await db.emailMessage.create({
				data: {
					threadId: thread.id,
					rfcMessageId: `recent-visible-${suffix}`,
					syncedByUserId: ids.sales,
					direction: "INBOUND",
					fromEmail: "fixture@example.test",
					recipients: [],
					sentAt: now,
					syncs: { create: { userId: ids.sales, source: "fixture" } },
				},
			});
			expect((await list()).total).toBe(1);
			const role = await service.saveRole(ids.owner, {
				name: `Company only ${suffix}`,
				grants: [{ resource: "company", action: "read", scope: "own" }],
				version: 0,
			});
			extraRoles.push(role.id);
			const current = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: [role.id],
				teamIds: [],
				version: current.version,
			});
			expect((await list()).total).toBe(0);
			expect((await list()).facetCounts?.contactWindow?.last7days).toBe(0);
		} finally {
			const current = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: ["access-sales"],
				teamIds: [],
				version: current.version,
			});
			await db.activity.deleteMany({
				where: { id: { in: activities }, createdById: ids.sales },
			});
			await db.emailThread.deleteMany({ where: { id: { in: threads } } });
		}
	});

	it("country filters and country facets exclude unreadable customers", async () => {
		const companies = new CompaniesService(
			guarded,
			{} as never,
			{ queuedCompanies: async () => new Set<string>() } as never,
			{} as never,
			{} as never,
			{} as never,
		);
		const previous = await db.company.findMany({
			where: { id: { in: [ownCompany, otherCompany] } },
			select: { id: true, country: true },
		});
		const ownCountry = `Country A ${suffix}`;
		const foreignCountry = `Country B ${suffix}`;
		const list = async (
			userId: string,
			country: string,
			criteria?: CompanyListInput["criteria"],
			segment?: string,
		) => {
			const context = await service.requestContext(
				userId,
				"companies.list",
				false,
			);
			if (!context) throw new Error("Enabled policy required");
			return withAccess(context, () =>
				companies.list(
					companyListInput.parse({ q: suffix, country, criteria, segment }),
					userId,
				),
			);
		};
		try {
			await db.company.update({
				where: { id: ownCompany },
				data: { country: ownCountry },
			});
			await db.company.update({
				where: { id: otherCompany },
				data: { country: foreignCountry },
			});
			const own = await list(ids.sales, ownCountry);
			const anyCountry = await list(ids.sales, "all", {
				kind: "group",
				conjunction: "or",
				children: [
					{ kind: "condition", field: "country", operator: "is_null" },
					{ kind: "condition", field: "country", operator: "not_null" },
				],
			});
			expect(anyCountry.rows.map((row) => row.id)).toEqual([ownCompany]);
			expect(anyCountry.total).toBe(1);
			expect(anyCountry.facetCounts?.country?.[foreignCountry]).toBeUndefined();
			const segments = new CustomerSegmentsService(guarded, service);
			const saved = await segments.save(
				ids.sales,
				customerSegmentSaveInput.parse({
					name: `Country ${suffix.slice(0, 16)}`,
					filters: {
						criteria: {
							kind: "condition",
							field: "country",
							operator: "not_null",
						},
					},
				}),
			);
			const savedResult = await list(ids.sales, "all", undefined, saved.id);
			expect(savedResult.rows.map((row) => row.id)).toEqual([ownCompany]);
			expect(
				savedResult.facetCounts?.country?.[foreignCountry],
			).toBeUndefined();
			await expect(list(ids.owner, "all", undefined, saved.id)).rejects.toThrow(
				"客群不存在",
			);
			expect(own.rows.map((row) => row.id)).toEqual([ownCompany]);
			expect(own.total).toBe(1);
			expect(own.facetCounts?.country).toEqual({ [ownCountry]: 1 });
			const hidden = await list(ids.sales, foreignCountry);
			expect(hidden.total).toBe(0);
			expect(hidden.rows).toEqual([]);
			expect(hidden.facetCounts?.country?.[foreignCountry]).toBeUndefined();
			const all = await list(ids.owner, foreignCountry);
			expect(all.rows.map((row) => row.id)).toEqual([otherCompany]);
			expect(all.facetCounts?.country?.[foreignCountry]).toBe(1);
		} finally {
			for (const row of previous)
				await db.company.update({
					where: { id: row.id },
					data: { country: row.country },
				});
			await db.customerSegment.deleteMany({ where: { userId: ids.sales } });
		}
	});

	it("customer follows remain personal and cannot expand the current customer read scope", async () => {
		const follows = new CustomerFollowsService(guarded, service);
		const companies = new CompaniesService(
			guarded,
			{} as never,
			{
				queuedCompanies: async () => new Set<string>(),
				isQueued: async () => false,
			} as never,
			{} as never,
			{} as never,
			{} as never,
		);
		const followedList = async (userId: string) => {
			const context = await service.requestContext(
				userId,
				"companies.list",
				false,
			);
			if (!context) throw new Error("Enabled policy required");
			return withAccess(context, () =>
				companies.list(
					companyListInput.parse({ scope: "followed", q: suffix }),
					userId,
				),
			);
		};
		try {
			await expect(
				follows.set(ids.sales, { id: otherCompany, followed: true }),
			).rejects.toThrow();
			expect(
				await db.customerFollow.count({ where: { userId: ids.sales } }),
			).toBe(0);
			await follows.set(ids.sales, { id: ownCompany, followed: true });
			await follows.set(ids.sales, { id: ownCompany, followed: true });
			await follows.set(ids.owner, { id: ownCompany, followed: true });
			expect(
				await db.customerFollow.count({ where: { companyId: ownCompany } }),
			).toBe(2);
			const own = await followedList(ids.sales);
			expect(own.rows.map((row) => row.id)).toEqual([ownCompany]);
			expect(own.rows[0]?.followed).toBe(true);
			const detailContext = await service.requestContext(
				ids.sales,
				"companies.byId",
				false,
			);
			if (!detailContext) throw new Error("Enabled policy required");
			const detail = await withAccess(detailContext, () =>
				companies.byId(ownCompany, ids.sales),
			);
			expect(detail.followed).toBe(true);
			expect("customerFollows" in detail).toBe(false);
			expect(own.total).toBe(1);
			expect((await followedList(ids.other)).total).toBe(0);
			await follows.set(ids.owner, { id: ownCompany, followed: false });
			expect(
				await db.customerFollow.count({
					where: { companyId: ownCompany, userId: ids.sales },
				}),
			).toBe(1);
			await db.company.update({
				where: { id: ownCompany },
				data: { ownerId: ids.other },
			});
			expect((await followedList(ids.sales)).total).toBe(0);
			await expect(
				follows.set(ids.sales, { id: ownCompany, followed: true }),
			).rejects.toThrow();
			await db.company.update({
				where: { id: ownCompany },
				data: { ownerId: ids.sales },
			});
			await db.company.update({
				where: { id: ownCompany },
				data: { ownerId: ids.readonly },
			});
			await follows.set(ids.readonly, { id: ownCompany, followed: true });
			expect(
				await db.customerFollow.count({
					where: { companyId: ownCompany, userId: ids.readonly },
				}),
			).toBe(1);
			await db.company.update({
				where: { id: ownCompany },
				data: { ownerId: ids.sales },
			});
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: new Date() },
			});
			await expect(
				follows.set(ids.sales, { id: ownCompany, followed: false }),
			).rejects.toThrow("停用");
		} finally {
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			await db.company.update({
				where: { id: ownCompany },
				data: { ownerId: ids.sales },
			});
			await db.customerFollow.deleteMany({ where: { userId: { in: users } } });
		}
	});

	it("department scopes distinguish descendants from explicit supervised departments", async () => {
		const before = await db.accessMember.findMany({
			where: { userId: { in: [ids.sales, ids.other, ids.readonly] } },
		});
		const root = await db.accessTeam.create({
			data: { name: `Scope root ${suffix}` },
		});
		const child = await db.accessTeam.create({
			data: { name: `Scope child ${suffix}`, parentId: root.id },
		});
		extraTeams.push(root.id, child.id);
		const role = await service.saveRole(ids.owner, {
			name: `Department scope ${suffix}`,
			version: 0,
			grants: [{ resource: "company", action: "read", scope: "department" }],
		});
		extraRoles.push(role.id);
		try {
			await db.accessMember.update({
				where: { userId: ids.sales },
				data: { teamIds: [root.id] },
			});
			await db.accessMember.update({
				where: { userId: ids.other },
				data: { teamIds: [child.id] },
			});
			const actor = before.find((row) => row.userId === ids.readonly);
			if (!actor) throw new Error("Fixture member missing");
			await service.assign(ids.owner, {
				userId: ids.readonly,
				roleIds: [role.id],
				teamIds: [root.id],
				managedTeamIds: [],
				version: actor.version,
			});
			expect(
				await recordActionAllowed(
					db,
					ids.readonly,
					"company",
					ownCompany,
					"read",
				),
			).toBe(true);
			expect(
				await recordActionAllowed(
					db,
					ids.readonly,
					"company",
					otherCompany,
					"read",
				),
			).toBe(false);
			const treeRole = await service.saveRole(ids.owner, {
				...role,
				version: role.version,
				grants: [
					{ resource: "company", action: "read", scope: "department_tree" },
				],
			});
			expect(
				await recordActionAllowed(
					db,
					ids.readonly,
					"company",
					otherCompany,
					"read",
				),
			).toBe(true);
			expect(
				await recordActionAllowed(
					db,
					ids.readonly,
					"company",
					otherCompany,
					"update",
				),
			).toBe(false);
			await service.saveRole(ids.owner, {
				...treeRole,
				version: treeRole.version,
				grants: [
					{
						resource: "company",
						action: "read",
						scope: "managed_department_tree",
					},
				],
			});
			expect(
				await recordActionAllowed(
					db,
					ids.readonly,
					"company",
					ownCompany,
					"read",
				),
			).toBe(false);
			const current = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.readonly },
			});
			await service.assign(ids.owner, {
				userId: ids.readonly,
				roleIds: [role.id],
				teamIds: [root.id],
				managedTeamIds: [child.id],
				version: current.version,
			});
			expect(
				await recordActionAllowed(
					db,
					ids.readonly,
					"company",
					otherCompany,
					"read",
				),
			).toBe(true);
			expect(
				await recordActionAllowed(
					db,
					ids.readonly,
					"company",
					ownCompany,
					"read",
				),
			).toBe(false);
		} finally {
			for (const member of before)
				await db.accessMember.update({
					where: { userId: member.userId },
					data: {
						roleIds: member.roleIds,
						teamIds: member.teamIds,
						managedTeamIds: member.managedTeamIds,
					},
				});
		}
	});

	it("bulk follows reject mixed access selections atomically and preserve other actors", async () => {
		const follows = new CustomerFollowsService(guarded, service);
		try {
			const context = await service.requestContext(
				ids.readonly,
				"companies.setFollows",
				true,
			);
			expect(context?.action).toBe("read");
			await follows.setMany(ids.owner, {
				ids: [ownCompany, otherCompany],
				followed: true,
			});
			await expect(
				follows.setMany(ids.sales, {
					ids: [ownCompany, otherCompany],
					followed: true,
				}),
			).rejects.toThrow();
			expect(
				await db.customerFollow.count({ where: { userId: ids.sales } }),
			).toBe(0);
			await follows.setMany(ids.sales, { ids: [ownCompany], followed: true });
			await follows.setMany(ids.sales, { ids: [ownCompany], followed: true });
			expect(
				await db.customerFollow.count({
					where: { companyId: ownCompany, userId: ids.sales },
				}),
			).toBe(1);
			await follows.setMany(ids.owner, { ids: [ownCompany], followed: false });
			expect(
				await db.customerFollow.count({
					where: { companyId: ownCompany, userId: ids.sales },
				}),
			).toBe(1);
			expect(
				await db.customerFollow.count({
					where: { companyId: otherCompany, userId: ids.owner },
				}),
			).toBe(1);
			await db.company.update({
				where: { id: ownCompany },
				data: { ownerId: ids.readonly },
			});
			await expect(
				follows.setMany(ids.sales, { ids: [ownCompany], followed: false }),
			).rejects.toThrow();
			expect(
				await db.customerFollow.count({
					where: { companyId: ownCompany, userId: ids.sales },
				}),
			).toBe(1);
			await follows.setMany(ids.readonly, {
				ids: [ownCompany],
				followed: true,
			});
			expect(
				await db.customerFollow.count({
					where: { companyId: ownCompany, userId: ids.readonly },
				}),
			).toBe(1);
			await db.user.update({
				where: { id: ids.readonly },
				data: { disabledAt: new Date() },
			});
			await expect(
				follows.setMany(ids.readonly, { ids: [ownCompany], followed: false }),
			).rejects.toThrow("停用");
		} finally {
			await db.user.update({
				where: { id: ids.readonly },
				data: { disabledAt: null },
			});
			await db.company.update({
				where: { id: ownCompany },
				data: { ownerId: ids.sales },
			});
			await db.customerFollow.deleteMany({ where: { userId: { in: users } } });
		}
	});

	it("saved customer segments remain personal and enforce versions even when policy is disabled", async () => {
		const segments = new CustomerSegmentsService(guarded, service);
		const policy = await db.accessPolicy.findUniqueOrThrow({
			where: { id: WORKSPACE_ID },
		});
		try {
			const input = customerSegmentSaveInput.parse({
				name: `Segment ${suffix.slice(0, 16)}`,
				filters: { scope: "mine", contactWindow: "last7days" },
			});
			const saved = await segments.save(ids.sales, input);
			expect((await segments.list(ids.sales)).map((row) => row.id)).toContain(
				saved.id,
			);
			expect(
				(await segments.list(ids.owner)).map((row) => row.id),
			).not.toContain(saved.id);
			await expect(segments.save(ids.sales, input)).rejects.toThrow("同名");
			await expect(
				segments.save(ids.sales, {
					...input,
					id: saved.id,
					version: saved.version + 1,
				}),
			).rejects.toThrow("已更新");
			await expect(segments.delete(ids.owner, saved)).rejects.toThrow("不存在");
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: false },
			});
			expect(
				(await segments.list(ids.owner)).map((row) => row.id),
			).not.toContain(saved.id);
			await expect(
				segments.save(ids.owner, {
					...input,
					id: saved.id,
					version: saved.version,
				}),
			).rejects.toThrow("不存在");
			const updated = await segments.save(ids.sales, {
				...input,
				id: saved.id,
				version: saved.version,
				name: `Renamed ${suffix.slice(0, 16)}`,
			});
			expect(updated.version).toBe(saved.version + 1);
			await expect(segments.delete(ids.sales, saved)).rejects.toThrow("已更新");
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: new Date() },
			});
			await expect(segments.delete(ids.sales, updated)).rejects.toThrow("停用");
		} finally {
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: policy.enabled },
			});
			await db.customerSegment.deleteMany({ where: { userId: { in: users } } });
		}
	});

	it("import tasks bind approval and retries while denying foreign access even with policy disabled", async () => {
		const imports = new CustomerImportService(guarded, service);
		const input = customerImportStartInput.parse({
			csv: `Name\nImport ${suffix}`,
			mapping: [{ column: 0, field: "name" }],
			requestId: randomUUID(),
			expectedValidRecordNumbers: [2],
		});
		const jobs: string[] = [];
		try {
			await expect(imports.start(ids.readonly, input)).rejects.toThrow();
			await expect(
				imports.start(ids.sales, { ...input, expectedValidRecordNumbers: [3] }),
			).rejects.toThrow("重新预览");
			expect(
				await db.customerImportJob.count({
					where: { createdById: ids.sales, requestId: input.requestId },
				}),
			).toBe(0);
			const job = await imports.start(ids.sales, input);
			jobs.push(job.id);
			expect((await imports.start(ids.sales, input)).id).toBe(job.id);
			expect(
				await db.customerImportRow.count({ where: { jobId: job.id } }),
			).toBe(1);
			await expect(
				imports.start(ids.sales, { ...input, csv: `Name\nChanged ${suffix}` }),
			).rejects.toThrow("不同");
			await expect(imports.job(ids.owner, job.id)).rejects.toThrow("不存在");
			await expect(imports.errors(ids.owner, job.id)).rejects.toThrow("不存在");
			await expect(imports.cancel(ids.owner, job.id)).rejects.toThrow("不存在");
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: false },
			});
			await expect(imports.job(ids.other, job.id)).rejects.toThrow("不存在");
			await expect(imports.errors(ids.other, job.id)).rejects.toThrow("不存在");
			expect(
				(await imports.history(ids.other, { page: 1, pageSize: 20 })).rows.some(
					(row) => row.id === job.id,
				),
			).toBe(false);
			expect((await imports.job(ids.sales, job.id)).rows[0]?.status).toBe(
				"PENDING",
			);
		} finally {
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: true },
			});
			await db.customerImportJob.deleteMany({
				where: { id: { in: jobs }, createdById: ids.sales },
			});
		}
	});

	it("import row writes recover expired leases without duplication and reject cancellation or revoked create access", async () => {
		const imports = new CustomerImportService(guarded, service);
		const writer = new CustomerImportWriterService(guarded, service);
		const input = () =>
			customerImportStartInput.parse({
				csv: `Name\nLease ${suffix}`,
				mapping: [{ column: 0, field: "name" }],
				requestId: randomUUID(),
				expectedValidRecordNumbers: [2],
			});
		const jobs: string[] = [];
		try {
			const job = await imports.start(ids.sales, input());
			jobs.push(job.id);
			const row = job.rows[0];
			if (!row) throw new Error("Import row required");
			const leaseToken = randomUUID();
			await db.customerImportJob.update({
				where: { id: job.id },
				data: {
					status: "RUNNING",
					leaseToken,
					leaseExpiresAt: new Date(Date.now() - 1000),
				},
			});
			await expect(
				writer.write(ids.sales, job.id, row.id, leaseToken),
			).rejects.toThrow("租约");
			expect(await db.company.count({ where: { importRowId: row.id } })).toBe(
				0,
			);
			await db.customerImportJob.update({
				where: { id: job.id },
				data: { leaseExpiresAt: new Date(Date.now() + 60000) },
			});
			const first = await writer.write(ids.sales, job.id, row.id, leaseToken);
			expect(
				(await writer.write(ids.sales, job.id, row.id, leaseToken)).companyId,
			).toBe(first.companyId);
			expect(await db.company.count({ where: { importRowId: row.id } })).toBe(
				1,
			);
			const canceled = await imports.start(ids.sales, input());
			jobs.push(canceled.id);
			const next = canceled.rows[0];
			if (!next) throw new Error("Import row required");
			await db.customerImportJob.update({
				where: { id: canceled.id },
				data: {
					status: "RUNNING",
					leaseToken,
					leaseExpiresAt: new Date(Date.now() + 60000),
				},
			});
			expect(await imports.cancel(ids.sales, canceled.id)).toEqual({
				canceled: true,
			});
			expect(await imports.cancel(ids.sales, canceled.id)).toEqual({
				canceled: true,
			});
			await expect(
				writer.write(ids.sales, canceled.id, next.id, leaseToken),
			).rejects.toThrow("租约");
			expect(await db.company.count({ where: { importRowId: next.id } })).toBe(
				0,
			);
			const current = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: ["access-readonly"],
				teamIds: [],
				version: current.version,
			});
			await expect(imports.job(ids.sales, job.id)).rejects.toThrow();
			await expect(
				writer.write(ids.sales, job.id, row.id, leaseToken),
			).rejects.toThrow();
		} finally {
			const current = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: ["access-sales"],
				teamIds: [],
				version: current.version,
			});
			await db.company.deleteMany({
				where: {
					importRow: { jobId: { in: jobs }, job: { createdById: ids.sales } },
				},
			});
			await db.customerImportJob.deleteMany({
				where: { id: { in: jobs }, createdById: ids.sales },
			});
		}
	});

	it("tag management separates company settings, actor ownership and optimistic versions", async () => {
		const tags = new CustomerTagsService(guarded, service);
		const created: string[] = [];
		const saveInput = (name: string, scope: "COMPANY" | "PRIVATE") =>
			customerTagSaveInput.parse({ name, scope, color: "#0a6aff" });
		try {
			await expect(
				tags.save(ids.sales, saveInput(suffix, "COMPANY")),
			).rejects.toThrow();
			await expect(
				tags.save(ids.readonly, saveInput(suffix, "PRIVATE")),
			).rejects.toThrow();
			const company = await tags.save(
				ids.owner,
				saveInput(`Company ${suffix}`, "COMPANY"),
			);
			created.push(company.id);
			const mine = await tags.save(
				ids.sales,
				saveInput(`Personal ${suffix}`, "PRIVATE"),
			);
			created.push(mine.id);
			const other = await tags.save(
				ids.other,
				saveInput(`Personal ${suffix}`, "PRIVATE"),
			);
			created.push(other.id);
			expect(mine.ownerId).toBe(ids.sales);
			expect(company.ownerId).toBeNull();
			expect(mine.color).toBe("#0A6AFF");
			expect(
				(
					await tags.list(
						ids.sales,
						customerTagListInput.parse({ scope: "PRIVATE", q: suffix }),
					)
				).rows.map((tag) => tag.id),
			).toEqual([mine.id]);
			expect(
				(await tags.options(ids.sales)).some((tag) => tag.id === other.id),
			).toBe(false);
			await expect(
				tags.save(
					ids.sales,
					customerTagSaveInput.parse({
						id: other.id,
						version: other.version,
						name: `Forbidden ${suffix}`,
						scope: "PRIVATE",
						color: "#123456",
					}),
				),
			).rejects.toThrow();
			await expect(
				tags.delete(ids.sales, "PRIVATE", {
					id: other.id,
					version: other.version,
				}),
			).rejects.toThrow();
			await expect(
				tags.save(ids.sales, saveInput(`Personal ${suffix}`, "PRIVATE")),
			).rejects.toThrow();
			const changes = await Promise.allSettled(
				["A", "B"].map((name) =>
					tags.save(
						ids.sales,
						customerTagSaveInput.parse({
							id: mine.id,
							version: mine.version,
							name: `${name} ${suffix}`,
							scope: "PRIVATE",
							color: "#123456",
						}),
					),
				),
			);
			expect(
				changes.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			const latest = await db.customerTag.findUniqueOrThrow({
				where: { id: mine.id },
			});
			await db.customerTagAssignment.create({
				data: {
					tagId: mine.id,
					companyId: otherCompany,
					createdById: ids.sales,
				},
			});
			await expect(
				tags.delete(ids.sales, "PRIVATE", {
					id: mine.id,
					version: latest.version,
				}),
			).rejects.toThrow();
			expect(await db.customerTag.count({ where: { id: mine.id } })).toBe(1);
			await db.customerTagAssignment.deleteMany({ where: { tagId: mine.id } });
			expect(
				await tags.delete(ids.sales, "PRIVATE", {
					id: mine.id,
					version: latest.version,
				}),
			).toEqual({ deleted: true });
		} finally {
			await db.customerTag.deleteMany({ where: { id: { in: created } } });
		}
	});
	it("bulk tags enforce all selected record permissions and preserve unrelated private assignments", async () => {
		const tags = new CustomerTagsService(guarded, service);
		const created: string[] = [];
		const original = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		const createTag = async (name: string, ownerId: string | null) => {
			const tag = await db.customerTag.create({
				data: {
					name: `${name} ${suffix}`,
					color: "#0A6AFF",
					scope: ownerId ? "PRIVATE" : "COMPANY",
					ownerId,
					createdById: ownerId ?? ids.owner,
				},
			});
			created.push(tag.id);
			return tag.id;
		};
		try {
			const selected = await createTag("Bulk selected", null);
			const retained = await createTag("Bulk retained", null);
			const foreignPrivate = await createTag("Bulk foreign private", ids.other);
			await db.customerTagAssignment.createMany({
				data: [retained, foreignPrivate].map((tagId) => ({
					companyId: ownCompany,
					tagId,
					createdById: ids.other,
				})),
			});
			const input = {
				companyIds: [ownCompany],
				tagIds: [selected],
				mode: "add" as const,
			};
			expect((await tags.applyBulk(ids.sales, input)).changedAssignments).toBe(
				1,
			);
			expect((await tags.applyBulk(ids.sales, input)).changedAssignments).toBe(
				0,
			);
			await expect(
				tags.applyBulk(ids.sales, {
					...input,
					companyIds: [ownCompany, otherCompany],
					mode: "remove",
				}),
			).rejects.toThrow();
			expect(
				await db.customerTagAssignment.count({
					where: { companyId: ownCompany, tagId: selected },
				}),
			).toBe(1);
			await expect(tags.applyBulk(ids.readonly, input)).rejects.toThrow();
			await expect(
				tags.applyBulk(ids.sales, {
					...input,
					tagIds: [foreignPrivate],
					mode: "remove",
				}),
			).rejects.toThrow();
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: new Date() },
			});
			await expect(
				tags.applyBulk(ids.sales, { ...input, mode: "remove" }),
			).rejects.toThrow();
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			const stale = await service.requestContext(
				ids.sales,
				"customerSettings.applyBulkTags",
				true,
			);
			const current = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: ["access-readonly"],
				teamIds: current.teamIds,
				managedTeamIds: current.managedTeamIds,
				version: current.version,
			});
			await expect(
				stale
					? withAccess(stale, () =>
							tags.applyBulk(ids.sales, { ...input, mode: "remove" }),
						)
					: tags.applyBulk(ids.sales, { ...input, mode: "remove" }),
			).rejects.toThrow();
			if (stale)
				await expect(
					withAccess(stale, () =>
						resolveOwnerId(guarded, ids.sales, ids.other, "company"),
					),
				).rejects.toThrow();
			expect(
				await db.customerTagAssignment.count({
					where: { companyId: ownCompany, tagId: selected },
				}),
			).toBe(1);
			expect(
				(
					await tags.applyBulk(ids.owner, {
						companyIds: [ownCompany, otherCompany],
						tagIds: [selected],
						mode: "add",
					})
				).changedAssignments,
			).toBe(1);
			expect(
				(
					await tags.applyBulk(ids.owner, {
						companyIds: [ownCompany, otherCompany],
						tagIds: [selected],
						mode: "remove",
					})
				).changedAssignments,
			).toBe(2);
			expect(
				(
					await db.customerTagAssignment.findMany({
						where: { companyId: ownCompany, tagId: { in: created } },
						select: { tagId: true },
					})
				)
					.map((row) => row.tagId)
					.sort(),
			).toEqual([retained, foreignPrivate].sort());
		} finally {
			await db.user.update({
				where: { id: ids.sales },
				data: { disabledAt: null },
			});
			const current = await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			});
			await service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: original.roleIds,
				teamIds: original.teamIds,
				managedTeamIds: original.managedTeamIds,
				version: current.version,
			});
			await db.customerTagAssignment.deleteMany({
				where: { tagId: { in: created } },
			});
			await db.customerTag.deleteMany({ where: { id: { in: created } } });
		}
	});
	it("customer tag and group assignment rejects withdrawn read scope even when update remains", async () => {
		const roleId = `tag-update-only-${suffix}`;
		const member = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		extraRoles.push(roleId);
		await db.accessRole.create({
			data: {
				id: roleId,
				name: roleId,
				grants: [{ resource: "company", action: "update", scope: "own" }],
			},
		});
		const tag = await db.customerTag.create({
			data: {
				name: roleId,
				color: "#0A6AFF",
				scope: "COMPANY",
				createdById: ids.owner,
			},
		});
		await db.customerTagAssignment.create({
			data: { companyId: ownCompany, tagId: tag.id, createdById: ids.sales },
		});
		const group = await db.customerGroup.create({
			data: { name: roleId, createdById: ids.owner },
		});
		await db.customerGroupMembership.create({
			data: {
				companyId: ownCompany,
				groupId: group.id,
				createdById: ids.sales,
			},
		});
		const file = {
			name: "receipt.txt",
			contentType: "text/plain",
			byteSize: 7,
			sha256: "a".repeat(64),
			storageKey: randomUUID(),
		};
		const document = await db.customerDocument.create({
			data: {
				...file,
				byteSize: 7n,
				companyId: ownCompany,
				uploadedById: ids.sales,
				status: "READY",
			},
		});
		const uploads = new CustomerDocumentUploadService(db);
		const privateFolder = await db.customerDocumentFolder.create({
			data: { companyId: ownCompany, name: `Private move ${suffix}` },
		});
		try {
			expect(
				await uploads.receipt(
					ids.sales,
					{ companyId: ownCompany, folderId: null },
					file,
				),
			).toEqual({ id: document.id, name: file.name, version: 1 });
			expect(
				(
					await new CustomerDocumentsService(db).move(ids.sales, {
						companyId: ownCompany,
						folderId: null,
						documents: [{ id: document.id, version: 1 }],
					})
				).moved,
			).toBe(0);
			const privateMoves = new CustomerDocumentsService(db);
			expect(
				await privateMoves.move(ids.sales, {
					companyId: ownCompany,
					folderId: privateFolder.id,
					documents: [{ id: document.id, version: 1 }],
				}),
			).toEqual({
				moved: 1,
				documents: [
					{ id: document.id, folderId: privateFolder.id, version: 2 },
				],
			});
			expect(
				await privateMoves.move(ids.sales, {
					companyId: ownCompany,
					folderId: null,
					documents: [{ id: document.id, version: 2 }],
				}),
			).toEqual({
				moved: 1,
				documents: [{ id: document.id, folderId: null, version: 3 }],
			});
			await db.accessMember.update({
				where: { userId: ids.sales },
				data: { roleIds: [roleId], version: { increment: 1 } },
			});
			await expect(
				uploads.receipt(
					ids.sales,
					{ companyId: ownCompany, folderId: null },
					file,
				),
			).rejects.toMatchObject({ status: 403 });
			await expect(
				new CustomerDocumentsService(db).move(ids.sales, {
					companyId: ownCompany,
					folderId: null,
					documents: [{ id: document.id, version: 1 }],
				}),
			).rejects.toMatchObject({ status: 403 });
			const { name: _name, ...folderFile } = file;
			await expect(
				uploads.folderReceipt(
					ids.sales,
					{ companyId: ownCompany, folderId: null },
					[{ ...folderFile, relativePath: "folder/receipt.txt" }],
				),
			).rejects.toMatchObject({ status: 403 });
			expect(
				await db.customerDocument.findUnique({
					where: { id: document.id },
					select: { status: true },
				}),
			).toEqual({ status: "READY" });
			const before = await db.customerTagAssignment.findMany({
				where: { companyId: ownCompany },
				orderBy: { tagId: "asc" },
			});
			const tags = new CustomerTagsService(guarded, service);
			await expect(
				tags.assign(ids.sales, {
					companyId: ownCompany,
					tagIds: [],
					expectedTagIds: [tag.id],
				}),
			).rejects.toMatchObject({ status: 404 });
			expect(
				await db.customerTagAssignment.findMany({
					where: { companyId: ownCompany },
					orderBy: { tagId: "asc" },
				}),
			).toEqual(before);
			const groupBefore = await db.customerGroupMembership.findMany({
				where: { companyId: ownCompany },
				orderBy: { groupId: "asc" },
			});
			const groups = new CustomerGroupsService(guarded, service);
			await expect(
				groups.assign(ids.sales, {
					companyId: ownCompany,
					groupIds: [],
					expectedGroupIds: [group.id],
				}),
			).rejects.toMatchObject({ status: 404 });
			expect(
				await db.customerGroupMembership.findMany({
					where: { companyId: ownCompany },
					orderBy: { groupId: "asc" },
				}),
			).toEqual(groupBefore);
		} finally {
			await db.accessMember.update({
				where: { userId: ids.sales },
				data: { roleIds: member.roleIds, version: { increment: 1 } },
			});
			await db.customerTagAssignment.deleteMany({ where: { tagId: tag.id } });
			await db.customerTag.delete({ where: { id: tag.id } });
			await db.customerGroupMembership.deleteMany({
				where: { groupId: group.id },
			});
			await db.customerGroup.delete({ where: { id: group.id } });
			await db.customerDocument.delete({ where: { id: document.id } });
			await db.customerDocumentFolder.delete({
				where: { id: privateFolder.id },
			});
		}
	});
	it("public pool upload receipts recover single and nested folder documents only through their own access boundary", async () => {
		const company = await db.company.create({
			data: {
				name: `Pool receipt ${suffix}`,
				poolState: "PUBLIC",
				ownerId: null,
				poolEnteredAt: new Date(),
			},
		});
		const uploads = new CustomerDocumentUploadService(db);
		const target = { companyId: company.id, folderId: null };
		const file = {
			name: "single.txt",
			contentType: "text/plain",
			byteSize: 7,
			sha256: "a".repeat(64),
			storageKey: randomUUID(),
		};
		const files = [
			{
				relativePath: "folder/nested/receipt.txt",
				contentType: "text/plain",
				byteSize: 8,
				sha256: "b".repeat(64),
				storageKey: randomUUID(),
			},
		];
		try {
			const single = await uploads.commit(ids.owner, target, file, true);
			expect(await uploads.receipt(ids.owner, target, file, true)).toEqual(
				single,
			);
			await expect(
				uploads.receipt(ids.owner, target, file),
			).rejects.toMatchObject({ status: 404 });
			const folder = await uploads.commitFolder(ids.owner, target, files, true);
			expect(
				await uploads.folderReceipt(ids.owner, target, files, true),
			).toEqual(folder);
			expect(
				await uploads.folderReceipt(ids.owner, target, files, true),
			).toEqual(folder);
			await expect(
				uploads.folderReceipt(ids.owner, target, files),
			).rejects.toMatchObject({ status: 404 });
			await expect(
				uploads.receipt(ids.sales, target, file, true),
			).rejects.toMatchObject({ status: 403 });
			await expect(
				uploads.folderReceipt(ids.sales, target, files, true),
			).rejects.toMatchObject({ status: 403 });
			expect(
				await db.customerDocument.count({
					where: { companyId: company.id, status: "READY" },
				}),
			).toBe(2);
			expect(
				await db.accessAudit.count({
					where: {
						actorId: ids.owner,
						action: {
							in: [
								"customer_document.upload",
								"customer_document.upload_folder",
							],
						},
						OR: [{ targetId: single.id }, { targetId: company.id }],
					},
				}),
			).toBe(2);
			const createdAt = new Date("2030-01-01T00:00:00Z");
			await db.customerDocument.createMany({
				data: [
					{
						...file,
						storageKey: randomUUID(),
						name: "image.PDF",
						contentType: "image/png",
						byteSize: 7n,
						companyId: company.id,
						uploadedById: ids.owner,
						status: "READY",
						createdAt,
					},
					{
						...file,
						storageKey: randomUUID(),
						name: "report.CSV",
						contentType: "application/octet-stream",
						byteSize: 7n,
						companyId: company.id,
						uploadedById: ids.owner,
						status: "READY",
						createdAt,
					},
				],
			});
			const listing = new CustomerDocumentsService(db);
			const sourceFixture = await db.customerDocument.create({
				data: {
					...file,
					storageKey: randomUUID(),
					name: "mail-source.txt",
					contentType: "text/plain",
					byteSize: 7n,
					companyId: company.id,
					uploadedById: ids.owner,
					status: "READY",
					source: "MAIL",
					sourceAttachmentId: "isolated-source",
					createdAt: new Date("2030-01-01T00:00:00Z"),
				},
			});
			const mailOnly = await listing.list(
				ids.owner,
				{
					companyId: company.id,
					source: "MAIL",
					fileType: "DOCUMENT",
					folderId: null,
					createdFrom: "2030-01-01T00:00:00Z",
					createdBefore: "2030-01-02T00:00:00Z",
					q: "MAIL",
					pageSize: 1,
				},
				true,
			);
			expect(mailOnly.total).toBe(1);
			expect(
				mailOnly.rows.map((row) => ({ id: row.id, source: row.source })),
			).toEqual([{ id: sourceFixture.id, source: "MAIL" }]);
			expect(
				(
					await listing.list(
						ids.owner,
						{ companyId: company.id, source: "MANUAL", q: "mail-source" },
						true,
					)
				).total,
			).toBe(0);
			await expect(
				listing.list(
					ids.sales,
					{ companyId: company.id, source: "MAIL" },
					true,
				),
			).rejects.toMatchObject({ status: 404 });
			await db.customerDocument.update({
				where: { id: sourceFixture.id },
				data: {
					source: "SALES_ORDER",
					sourceAttachmentId: null,
					sourceOrderId: "isolated-order",
				},
			});
			const orderOnly = await listing.list(
				ids.owner,
				{
					companyId: company.id,
					source: "SALES_ORDER",
					q: "mail-source",
					pageSize: 1,
				},
				true,
			);
			expect(orderOnly.total).toBe(1);
			expect(orderOnly.rows[0]?.source).toBe("SALES_ORDER");
			expect(
				(
					await listing.list(
						ids.owner,
						{ companyId: company.id, source: "MAIL" },
						true,
					)
				).total,
			).toBe(0);
			await db.customerDocument.delete({ where: { id: sourceFixture.id } });
			const range = {
				companyId: company.id,
				createdFrom: "2030-01-01T08:00:00+08:00",
				createdBefore: "2030-01-02T00:00:00Z",
				pageSize: 1,
			};
			const first = await listing.list(ids.owner, range, true);
			expect(first.total).toBe(2);
			expect(first.rows).toHaveLength(1);
			const second = await listing.list(ids.owner, { ...range, page: 2 }, true);
			expect(second.total).toBe(2);
			expect(second.rows[0]?.id).not.toBe(first.rows[0]?.id);
			expect(
				(
					await listing.list(ids.owner, { ...range, fileType: "IMAGE" }, true)
				).rows.map((row) => row.name),
			).toEqual(["image.PDF"]);
			expect(
				(
					await listing.list(
						ids.owner,
						{ ...range, fileType: "SPREADSHEET" },
						true,
					)
				).rows.map((row) => row.name),
			).toEqual(["report.CSV"]);
			expect(
				(
					await listing.list(
						ids.owner,
						{ ...range, fileType: "DOCUMENT" },
						true,
					)
				).total,
			).toBe(0);
			expect(
				(
					await listing.list(
						ids.owner,
						{
							...range,
							createdFrom: undefined,
							createdBefore: range.createdFrom,
						},
						true,
					)
				).total,
			).toBe(2);
			await expect(
				listing.list(
					ids.owner,
					{ ...range, createdBefore: range.createdFrom },
					true,
				),
			).rejects.toThrow("日期范围无效");
			await expect(listing.list(ids.sales, range, true)).rejects.toMatchObject({
				status: 404,
			});
			const categoryCases = [
				["sound.MP3", "application/octet-stream", "AUDIO"],
				["clip.MP4", "application/octet-stream", "VIDEO"],
				["archive.png", "application/zip", "ARCHIVE"],
				["unknown.BIN", "application/octet-stream", "OTHER"],
				["document.jpg", "application/pdf", "DOCUMENT"],
			] as const;
			for (const [name, contentType] of categoryCases)
				await db.customerDocument.create({
					data: {
						...file,
						name,
						contentType,
						storageKey: randomUUID(),
						byteSize: 7n,
						companyId: company.id,
						uploadedById: ids.owner,
						status: "READY",
						createdAt,
					},
				});
			await db.customerDocument.create({
				data: {
					...file,
					name: "excluded.MP3",
					contentType: "audio/mpeg",
					storageKey: randomUUID(),
					byteSize: 7n,
					companyId: company.id,
					uploadedById: ids.owner,
					status: "READY",
					createdAt: new Date(range.createdBefore),
				},
			});
			for (const [name, _contentType, fileType] of categoryCases) {
				const result = await listing.list(
					ids.owner,
					{ ...range, fileType },
					true,
				);
				expect(result.total).toBe(1);
				expect(result.rows.map((row) => row.name)).toEqual([name]);
			}
			expect(
				(
					await listing.list(
						ids.owner,
						{ ...range, fileType: "AUDIO", q: "clip" },
						true,
					)
				).total,
			).toBe(0);
			expect(
				(
					await listing.list(
						ids.owner,
						{ ...range, fileType: "AUDIO", q: "SOUND" },
						true,
					)
				).total,
			).toBe(1);
			const rootOnly = await listing.list(
				ids.owner,
				{ ...range, fileType: "AUDIO", folderId: null },
				true,
			);
			expect(rootOnly.total).toBe(1);
			const nestedDocument = await db.customerDocument.findFirstOrThrow({
				where: { companyId: company.id, name: "receipt.txt" },
				select: { folderId: true },
			});
			expect(
				(
					await listing.list(
						ids.owner,
						{ ...range, fileType: "AUDIO", folderId: nestedDocument.folderId },
						true,
					)
				).total,
			).toBe(0);
			const moveInput = {
				companyId: company.id,
				folderId: nestedDocument.folderId,
				documents: [{ id: single.id, version: 1 }],
			};
			await expect(listing.move(ids.owner, moveInput)).rejects.toMatchObject({
				status: 404,
			});
			await expect(
				listing.move(ids.sales, moveInput, true),
			).rejects.toMatchObject({ status: 403 });
			await expect(
				listing.move(ids.owner, { ...moveInput, folderId: randomUUID() }, true),
			).rejects.toMatchObject({ status: 404 });
			await expect(
				listing.move(
					ids.owner,
					{
						...moveInput,
						documents: [
							{ id: single.id, version: 1 },
							{ id: single.id, version: 1 },
						],
					},
					true,
				),
			).rejects.toThrow("不能重复选择同一文档");
			const foreignFolder = await db.customerDocumentFolder.create({
				data: { companyId: ownCompany, name: `Foreign move ${suffix}` },
			});
			const foreignDocument = await db.customerDocument.create({
				data: {
					...file,
					companyId: ownCompany,
					uploadedById: ids.owner,
					byteSize: 7n,
					storageKey: randomUUID(),
					status: "READY",
				},
			});
			try {
				await expect(
					listing.move(
						ids.owner,
						{ ...moveInput, folderId: foreignFolder.id },
						true,
					),
				).rejects.toMatchObject({ status: 404 });
				await expect(
					listing.move(
						ids.owner,
						{
							...moveInput,
							documents: [
								...moveInput.documents,
								{ id: foreignDocument.id, version: 1 },
							],
						},
						true,
					),
				).rejects.toMatchObject({ status: 409 });
				expect(
					(
						await db.customerDocument.findUniqueOrThrow({
							where: { id: single.id },
						})
					).version,
				).toBe(1);
			} finally {
				await db.customerDocument.delete({ where: { id: foreignDocument.id } });
				await db.customerDocumentFolder.delete({
					where: { id: foreignFolder.id },
				});
			}
			const original = await db.customerDocument.findUniqueOrThrow({
				where: { id: single.id },
			});
			const moved = await listing.move(ids.owner, moveInput, true);
			expect(moved).toEqual({
				moved: 1,
				documents: [
					{ id: single.id, folderId: nestedDocument.folderId, version: 2 },
				],
			});
			const afterMove = await db.customerDocument.findUniqueOrThrow({
				where: { id: single.id },
			});
			expect(afterMove.storageKey).toBe(original.storageKey);
			expect(afterMove.sha256).toBe(original.sha256);
			expect(afterMove.byteSize).toBe(original.byteSize);
			const currentInput = {
				...moveInput,
				documents: [{ id: single.id, version: 2 }],
			};
			expect((await listing.move(ids.owner, currentInput, true)).moved).toBe(0);
			await expect(
				listing.move(ids.owner, { ...moveInput, folderId: null }, true),
			).rejects.toMatchObject({ status: 409 });
			const companion = folder[0];
			if (!companion) throw new Error("Missing folder document fixture");
			await expect(
				listing.move(
					ids.owner,
					{
						...moveInput,
						folderId: null,
						documents: [
							{ id: companion.id, version: 1 },
							{ id: single.id, version: 1 },
						],
					},
					true,
				),
			).rejects.toMatchObject({ status: 409 });
			expect(
				(
					await db.customerDocument.findUniqueOrThrow({
						where: { id: companion.id },
					})
				).version,
			).toBe(1);
			expect(
				(
					await db.customerDocument.findUniqueOrThrow({
						where: { id: single.id },
					})
				).folderId,
			).toBe(nestedDocument.folderId);
			const batch = await listing.move(
				ids.owner,
				{
					...moveInput,
					folderId: null,
					documents: [
						{ id: companion.id, version: 1 },
						{ id: single.id, version: 2 },
					],
				},
				true,
			);
			expect(batch.moved).toBe(2);
			expect(batch.documents.every((row) => row.folderId === null)).toBe(true);
			expect(
				await db.accessAudit.count({
					where: { targetId: company.id, action: "customer_document.move" },
				}),
			).toBe(2);
			const competing = await Promise.allSettled([
				listing.move(
					ids.owner,
					{ ...moveInput, documents: [{ id: single.id, version: 3 }] },
					true,
				),
				listing.move(
					ids.owner,
					{ ...moveInput, documents: [{ id: single.id, version: 3 }] },
					true,
				),
			]);
			expect(
				competing.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			const rejected = competing.find((result) => result.status === "rejected");
			if (rejected?.status !== "rejected")
				throw new Error("Missing concurrent move conflict");
			expect(rejected.reason).toMatchObject({ status: 409 });
			const concurrentResult = await db.customerDocument.findUniqueOrThrow({
				where: { id: single.id },
			});
			expect(concurrentResult.version).toBe(4);
			expect(concurrentResult.folderId).toBe(nestedDocument.folderId);
			expect(
				await listing.selection(
					ids.owner,
					{ companyId: company.id, documentIds: [single.id] },
					true,
				),
			).toEqual([{ id: single.id, name: single.name, version: 4 }]);
			await expect(
				listing.selection(
					ids.sales,
					{ companyId: company.id, documentIds: [single.id] },
					true,
				),
			).rejects.toMatchObject({ status: 403 });
			await expect(
				listing.selection(
					ids.owner,
					{ companyId: company.id, documentIds: [single.id, randomUUID()] },
					true,
				),
			).rejects.toMatchObject({ status: 409 });
			expect(
				await db.accessAudit.count({
					where: { targetId: company.id, action: "customer_document.move" },
				}),
			).toBe(3);
		} finally {
			const documents = await db.customerDocument.findMany({
				where: { companyId: company.id },
				select: { id: true },
			});
			await db.accessAudit.deleteMany({
				where: {
					targetId: { in: [company.id, ...documents.map((row) => row.id)] },
				},
			});
			await db.customerDocument.deleteMany({
				where: { companyId: company.id },
			});
			await db.customerDocumentFolder.deleteMany({
				where: { companyId: company.id, parentId: { not: null } },
			});
			await db.customerDocumentFolder.deleteMany({
				where: { companyId: company.id },
			});
			await db.company.delete({ where: { id: company.id } });
		}
	});
	it("customer tag privacy applies to lists, counts, direct reads and nested customer assignments", async () => {
		const tags = await Promise.all([
			db.customerTag.create({
				data: {
					name: `Public ${suffix}`,
					color: "#0A6AFF",
					scope: "COMPANY",
					createdById: ids.owner,
				},
			}),
			db.customerTag.create({
				data: {
					name: `Mine ${suffix}`,
					color: "#0A6AFF",
					scope: "PRIVATE",
					ownerId: ids.sales,
					createdById: ids.sales,
				},
			}),
			db.customerTag.create({
				data: {
					name: `Other ${suffix}`,
					color: "#0A6AFF",
					scope: "PRIVATE",
					ownerId: ids.other,
					createdById: ids.other,
				},
			}),
		]);
		try {
			await db.customerTagAssignment.createMany({
				data: tags.map((tag) => ({
					companyId: ownCompany,
					tagId: tag.id,
					createdById: tag.createdById,
				})),
			});
			const context = await service.requestContext(
				ids.sales,
				"companies.list",
				false,
			);
			if (!context) throw new Error("Enabled permission context required.");
			await withAccess(context, async () => {
				expect(
					(
						await guarded.customerTag.findMany({
							where: { id: { in: tags.map((tag) => tag.id) } },
						})
					)
						.map((tag) => tag.id)
						.sort(),
				).toEqual(
					tags
						.slice(0, 2)
						.map((tag) => tag.id)
						.sort(),
				);
				expect(
					await guarded.customerTag.count({
						where: { id: { in: tags.map((tag) => tag.id) } },
					}),
				).toBe(2);
				expect(
					await guarded.customerTag.findUnique({ where: { id: tags[2]!.id } }),
				).toBeNull();
				const company = await guarded.company.findUnique({
					where: { id: ownCompany },
					select: {
						customerTags: { select: { tag: { select: { id: true } } } },
						_count: { select: { customerTags: true } },
					},
				});
				expect(
					company?.customerTags.map((assignment) => assignment.tag.id).sort(),
				).toEqual(
					tags
						.slice(0, 2)
						.map((tag) => tag.id)
						.sort(),
				);
				expect(company?._count.customerTags).toBe(2);
			});
			const admin = await service.requestContext(
				ids.owner,
				"companies.list",
				false,
			);
			if (!admin) throw new Error("Enabled permission context required.");
			const tagService = new CustomerTagsService(guarded, service);
			const visibleIds = tags.slice(0, 2).map((tag) => tag.id);
			await expect(
				tagService.assign(ids.sales, {
					companyId: ownCompany,
					tagIds: [tags[2]!.id],
					expectedTagIds: visibleIds,
				}),
			).rejects.toThrow();
			await expect(
				tagService.assign(ids.readonly, {
					companyId: ownCompany,
					tagIds: [],
					expectedTagIds: visibleIds,
				}),
			).rejects.toThrow();
			await tagService.assign(ids.sales, {
				companyId: ownCompany,
				tagIds: [],
				expectedTagIds: visibleIds,
			});
			expect(
				(
					await db.customerTagAssignment.findMany({
						where: {
							companyId: ownCompany,
							tagId: { in: tags.map((tag) => tag.id) },
						},
					})
				).map((assignment) => assignment.tagId),
			).toEqual([tags[2]!.id]);
			expect(
				await withAccess(admin, () =>
					guarded.customerTag.count({
						where: { id: { in: tags.map((tag) => tag.id) } },
					}),
				),
			).toBe(1);
		} finally {
			await db.customerTag.deleteMany({
				where: { id: { in: tags.map((tag) => tag.id) } },
			});
		}
	});
	it("personal tag visibility remains enforced with the fine-grained policy disabled", async () => {
		const privateTag = await db.customerTag.create({
			data: {
				name: `Private disabled ${suffix}`,
				color: "#0A6AFF",
				scope: "PRIVATE",
				ownerId: ids.other,
				createdById: ids.other,
			},
		});
		try {
			await db.customerTagAssignment.create({
				data: {
					companyId: ownCompany,
					tagId: privateTag.id,
					createdById: ids.other,
				},
			});
			await db.accessPolicy.update({
				where: { id: "workspace" },
				data: { enabled: false },
			});
			expect(
				await service.requestContext(ids.sales, "companies.list", false),
			).toBeNull();
			const companies = new CompaniesService(
				guarded,
				{} as never,
				{
					queuedCompanies: async () => new Set<string>(),
					isQueued: async () => false,
				} as never,
				{} as never,
				{} as never,
				{} as never,
			);
			expect((await companies.byId(ownCompany, ids.sales)).tags).toEqual([]);
			const result = await companies.list(
				companyListInput.parse({ q: suffix }),
				ids.sales,
			);
			expect(result.rows.every((row) => row.tags.length === 0)).toBe(true);
			expect(result.facetCounts?.tag?.[privateTag.id]).toBeUndefined();
			expect(
				(
					await companies.list(
						companyListInput.parse({ q: suffix, tag: privateTag.id }),
						ids.sales,
					)
				).total,
			).toBe(0);
			expect(
				(
					await companies.list(
						companyListInput.parse({ q: suffix, tag: "unassigned" }),
						ids.sales,
					)
				).total,
			).toBe(2);
		} finally {
			await db.accessPolicy.update({
				where: { id: "workspace" },
				data: { enabled: true },
			});
			await db.customerTag.delete({ where: { id: privateTag.id } });
		}
	});
	it("customer groups enforce management permissions, hierarchy and concurrent versions", async () => {
		const groups = new CustomerGroupsService(guarded, service);
		const created: string[] = [];
		try {
			await expect(
				groups.save(ids.sales, customerGroupSaveInput.parse({ name: suffix })),
			).rejects.toThrow();
			const root = await groups.save(
				ids.owner,
				customerGroupSaveInput.parse({ name: `Root ${suffix}` }),
			);
			created.push(root.id);
			const child = await groups.save(
				ids.owner,
				customerGroupSaveInput.parse({
					name: `Child ${suffix}`,
					parentId: root.id,
				}),
			);
			created.push(child.id);
			await expect(
				groups.assign(ids.sales, {
					companyId: otherCompany,
					groupIds: [child.id],
					expectedGroupIds: [],
				}),
			).rejects.toThrow();
			await expect(
				groups.assign(ids.readonly, {
					companyId: ownCompany,
					groupIds: [child.id],
					expectedGroupIds: [],
				}),
			).rejects.toThrow();
			expect(
				(
					await groups.assign(ids.sales, {
						companyId: ownCompany,
						groupIds: [child.id],
						expectedGroupIds: [],
					})
				).groupIds,
			).toEqual([child.id]);
			await groups.assign(ids.owner, {
				companyId: otherCompany,
				groupIds: [child.id],
				expectedGroupIds: [],
			});
			const companies = new CompaniesService(
				guarded,
				{} as never,
				{
					queuedCompanies: async () => new Set<string>(),
					isQueued: async () => false,
				} as never,
				{} as never,
				{} as never,
				{} as never,
			);
			const readGrouped = async (userId: string, group: string) => {
				const context = await service.requestContext(
					userId,
					"companies.list",
					false,
				);
				if (!context) throw new Error("Enabled permission context required.");
				return withAccess(context, () =>
					companies.list(companyListInput.parse({ q: suffix, group }), userId),
				);
			};
			const visibleGroups = await readGrouped(ids.sales, child.id);
			expect(visibleGroups.rows.map((row) => row.id)).toEqual([ownCompany]);
			expect(visibleGroups.rows[0]?.groups).toEqual([
				{ id: child.id, name: child.name },
			]);
			const detailContext = await service.requestContext(
				ids.sales,
				"companies.byId",
				false,
			);
			if (!detailContext)
				throw new Error("Enabled permission context required.");
			expect(
				(await withAccess(detailContext, () => companies.byId(ownCompany)))
					.groups,
			).toEqual([{ id: child.id, name: child.name }]);
			expect(visibleGroups.facetCounts?.group?.[child.id]).toBe(1);
			expect(
				(await readGrouped(ids.owner, child.id)).facetCounts?.group?.[child.id],
			).toBe(2);
			expect((await readGrouped(ids.sales, "unassigned")).total).toBe(0);
			await groups.assign(ids.owner, {
				companyId: otherCompany,
				groupIds: [],
				expectedGroupIds: [child.id],
			});
			await expect(
				groups.assign(ids.sales, {
					companyId: ownCompany,
					groupIds: [],
					expectedGroupIds: [],
				}),
			).rejects.toThrow();
			await expect(
				groups.delete(ids.owner, { id: child.id, version: child.version }),
			).rejects.toThrow();
			await groups.assign(ids.sales, {
				companyId: ownCompany,
				groupIds: [],
				expectedGroupIds: [child.id],
			});
			expect(
				(await groups.list(ids.sales, true)).some((row) => row.id === child.id),
			).toBe(true);
			await expect(groups.list(ids.sales)).rejects.toThrow();
			await expect(
				groups.save(
					ids.owner,
					customerGroupSaveInput.parse({ name: `root ${suffix}` }),
				),
			).rejects.toThrow();
			await expect(
				groups.save(
					ids.owner,
					customerGroupSaveInput.parse({
						id: root.id,
						version: root.version,
						name: root.name,
						parentId: child.id,
					}),
				),
			).rejects.toThrow();
			await expect(
				groups.delete(ids.owner, { id: root.id, version: root.version }),
			).rejects.toThrow();
			const changes = await Promise.allSettled(
				["A", "B"].map((name) =>
					groups.save(
						ids.owner,
						customerGroupSaveInput.parse({
							id: root.id,
							version: root.version,
							name: `${name} ${suffix}`,
						}),
					),
				),
			);
			expect(
				changes.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			await expect(
				groups.save(
					ids.owner,
					customerGroupSaveInput.parse({
						id: root.id,
						version: root.version,
						name: root.name,
					}),
				),
			).rejects.toThrow();
			await expect(
				groups.delete(ids.sales, { id: child.id, version: child.version }),
			).rejects.toThrow();
			expect(
				await groups.delete(ids.owner, {
					id: child.id,
					version: child.version,
				}),
			).toEqual({ deleted: true });
		} finally {
			await db.customerGroupMembership.deleteMany({
				where: { groupId: { in: created } },
			});
			await db.customerGroup.deleteMany({
				where: { id: { in: created }, parentId: { not: null } },
			});
			await db.customerGroup.deleteMany({ where: { id: { in: created } } });
		}
	});
	it("bulk group movement replaces associations atomically and rejects mixed inaccessible selections", async () => {
		const groups = new CustomerGroupsService(db, service);
		const created: string[] = [];
		try {
			for (const name of ["before-a", "before-b", "target"])
				created.push(
					(
						await groups.save(
							ids.owner,
							customerGroupSaveInput.parse({ name: `${name}-${suffix}` }),
						)
					).id,
				);
			await groups.assign(ids.sales, {
				companyId: ownCompany,
				groupIds: created.slice(0, 2),
				expectedGroupIds: [],
			});
			const readGroups = () =>
				db.customerGroupMembership.findMany({
					where: { companyId: ownCompany },
					orderBy: { groupId: "asc" },
				});
			const before = await readGroups();
			const historyWhere = {
				companyId: ownCompany,
				kind: "COMPANY_EDIT" as const,
			};
			const historyBefore = await db.customerHistoryEvent.count({
				where: historyWhere,
			});
			await expect(
				groups.move(ids.sales, {
					companyIds: [ownCompany, otherCompany],
					groupId: created[2]!,
				}),
			).rejects.toThrow();
			expect(await readGroups()).toEqual(before);
			expect(await db.customerHistoryEvent.count({ where: historyWhere })).toBe(
				historyBefore,
			);
			await expect(
				groups.move(ids.readonly, {
					companyIds: [ownCompany],
					groupId: created[2]!,
				}),
			).rejects.toThrow();
			expect(await readGroups()).toEqual(before);
			const moved = await groups.move(ids.sales, {
				companyIds: [ownCompany],
				groupId: created[2]!,
			});
			expect(moved.changed).toBe(1);
			expect((await readGroups()).map((row) => row.groupId)).toEqual([
				created[2]!,
			]);
			expect(await db.customerHistoryEvent.count({ where: historyWhere })).toBe(
				historyBefore + 1,
			);
			expect(
				(
					await groups.move(ids.sales, {
						companyIds: [ownCompany],
						groupId: created[2]!,
					})
				).changed,
			).toBe(0);
			expect(await db.customerHistoryEvent.count({ where: historyWhere })).toBe(
				historyBefore + 1,
			);
			expect(
				(
					await groups.move(ids.sales, {
						companyIds: [ownCompany],
						groupId: null,
					})
				).changed,
			).toBe(1);
			expect(await readGroups()).toEqual([]);
			expect(await db.customerHistoryEvent.count({ where: historyWhere })).toBe(
				historyBefore + 2,
			);
		} finally {
			await db.customerGroupMembership.deleteMany({
				where: { groupId: { in: created } },
			});
			await db.customerGroup.deleteMany({ where: { id: { in: created } } });
		}
	});
	it("communication analytics uses independent current followup and mailbox scopes and reads every batch", async () => {
		const analytics = new CustomerCommunicationAnalyticsService(db);
		const company = await db.company.create({
			data: { name: `communication-${suffix}`, ownerId: ids.sales },
		});
		const timestamp = new Date("2026-01-31T16:00:00Z");
		const base = customerCommunicationAnalyticsInput.parse({
			companyId: company.id,
			from: "2026-01-01T00:00:00Z",
			until: "2026-03-01T00:00:00Z",
			timezone: "Asia/Shanghai",
			period: "MONTH",
			weekStartsOn: 1,
			activityTypes: ["CALL", "EMAIL"],
		});
		const threads: string[] = [];
		const communicationAttempts: string[] = [];
		const communicationCompanies: string[] = [];
		const communicationActivities: string[] = [];
		try {
			await db.activity.createMany({
				data: Array.from({ length: 1001 }, () => ({
					type: "CALL" as const,
					companyId: company.id,
					createdById: ids.sales,
					occurredAt: timestamp,
				})),
			});
			await db.activity.createMany({
				data: [
					{
						type: "CALL",
						companyId: company.id,
						createdById: ids.readonly,
						occurredAt: timestamp,
					},
					{
						type: "CALL",
						companyId: company.id,
						createdById: ids.sales,
						occurredAt: new Date(base.until),
					},
					{
						type: "NOTE",
						companyId: company.id,
						createdById: ids.sales,
						occurredAt: timestamp,
					},
				],
			});
			for (const userId of [ids.sales, ids.readonly]) {
				const tag = randomUUID();
				const thread = await db.emailThread.create({
					data: {
						rootMessageId: tag,
						companyId: company.id,
						firstMessageAt: timestamp,
						lastMessageAt: timestamp,
						messages: {
							create: {
								rfcMessageId: tag,
								syncedByUserId: userId,
								direction: "INBOUND",
								fromEmail: "fixture@example.test",
								recipients: [],
								sentAt: timestamp,
								syncs: { create: { userId, source: "fixture" } },
							},
						},
					},
				});
				threads.push(thread.id);
				await db.activity.create({
					data: {
						type: "EMAIL",
						companyId: company.id,
						createdById: userId,
						occurredAt: timestamp,
						emailThreadId: thread.id,
					},
				});
			}
			const result = await analytics.communication(ids.sales, base);
			expect(result.totals).toEqual([
				{ metric: "EMAIL_INBOUND", count: "1" },
				{ metric: "FOLLOWUP_CALL", count: "1001" },
			]);
			expect(result.trend).toEqual([
				{ period: "2026-02-01", metric: "EMAIL_INBOUND", count: "1" },
				{ period: "2026-02-01", metric: "FOLLOWUP_CALL", count: "1001" },
			]);
			const weekly = await analytics.communication(ids.sales, {
				...base,
				period: "WEEK",
				weekStartsOn: 0,
			});
			expect(weekly.trend.map((row) => row.period)).toEqual([
				"2026-02-01",
				"2026-02-01",
			]);
			await expect(
				analytics.communication(ids.sales, {
					...base,
					companyId: otherCompany,
				}),
			).rejects.toThrow();
			for (const [index, sender] of [
				ids.sales,
				ids.other,
				ids.sales,
			].entries()) {
				const messageId = randomUUID(),
					attemptId = randomUUID();
				await db.emailMessage.create({
					data: {
						threadId: threads[0]!,
						rfcMessageId: messageId,
						syncedByUserId: ids.sales,
						direction: "OUTBOUND",
						fromEmail: "delegated@example.test",
						recipients: [],
						sentAt: timestamp,
						syncs: { create: { userId: ids.sales, source: "fixture" } },
					},
				});
				await db.emailSendAttempt.create({
					data: {
						id: attemptId,
						messageId,
						userId: sender,
						snapshot: {},
						outcome: index === 2 ? "REJECTED" : "ACCEPTED",
						archivedThreadId: threads[0]!,
						archivedAt: timestamp,
					},
				});
				communicationAttempts.push(attemptId);
			}
			const attributed = await analytics.communication(ids.sales, base);
			expect(attributed.authors.map(({ actorName, ...row }) => row)).toEqual([
				{ actorId: null, metric: "EMAIL_OUTBOUND", count: "2" },
				{ actorId: ids.sales, metric: "EMAIL_OUTBOUND", count: "1" },
				{ actorId: ids.sales, metric: "FOLLOWUP_CALL", count: "1001" },
			]);
			expect(
				attributed.totals.find((row) => row.metric === "EMAIL_OUTBOUND")?.count,
			).toBe("3");
			const additional = await db.company.create({
				data: { name: `communication-extra-${suffix}`, ownerId: ids.sales },
			});
			const publicCustomer = await db.company.create({
				data: {
					name: `communication-public-${suffix}`,
					poolState: "PUBLIC",
					ownerId: null,
					poolVersion: 2,
					poolEnteredAt: timestamp,
				},
			});
			communicationCompanies.push(additional.id, publicCustomer.id);
			for (const companyId of [
				additional.id,
				additional.id,
				otherCompany,
				publicCustomer.id,
			]) {
				const activity = await db.activity.create({
					data: {
						companyId,
						type: "CALL",
						createdById: ids.sales,
						occurredAt: timestamp,
					},
				});
				communicationActivities.push(activity.id);
			}
			const all = await analytics.communication(ids.sales, {
				...base,
				companyId: undefined,
				scope: "ALL",
			});
			expect(
				all.totals.find((row) => row.metric === "FOLLOWUP_CALL")?.count,
			).toBe("1003");
			expect(
				all.authorCustomerTotals.find((row) => row.actorId === ids.sales),
			).toEqual({
				actorId: ids.sales,
				sentEmailCustomers: "1",
				followupCustomers: "2",
			});
			await db.emailMessage.updateMany({
				where: { threadId: { in: threads } },
				data: { deletedAt: new Date() },
			});
			expect((await analytics.communication(ids.sales, base)).totals).toEqual([
				{ metric: "FOLLOWUP_CALL", count: "1001" },
			]);
			await db.company.update({
				where: { id: company.id },
				data: {
					poolState: "PUBLIC",
					ownerId: null,
					poolVersion: 2,
					poolEnteredAt: new Date(),
				},
			});
			await expect(analytics.communication(ids.sales, base)).rejects.toThrow();
		} finally {
			await db.activity.deleteMany({
				where: { id: { in: communicationActivities } },
			});
			await db.company.deleteMany({
				where: { id: { in: communicationCompanies } },
			});
			await db.emailSendAttempt.deleteMany({
				where: { id: { in: communicationAttempts } },
			});
			await db.emailThread.deleteMany({ where: { id: { in: threads } } });
			await db.company.delete({ where: { id: company.id } });
		}
	});
	it("sales analytics preserves decimal and currency boundaries, local buckets, pagination and current customer scope", async () => {
		const analytics = new CustomerSalesAnalyticsService(db);
		const company = await db.company.create({
			data: { name: `analytics-${suffix}`, ownerId: ids.sales },
		});
		const deal = await db.deal.create({
			data: {
				name: `analytics-${suffix}`,
				companyId: company.id,
				ownerId: ids.sales,
			},
		});
		const base = customerSalesAnalyticsInput.parse({
			companyId: company.id,
			from: "2026-01-01T00:00:00Z",
			until: "2026-03-01T00:00:00Z",
			timezone: "Asia/Shanghai",
			period: "MONTH",
			weekStartsOn: 1,
			statuses: ["CONFIRMED"],
			pageSize: 1,
		});
		try {
			for (const [index, entry] of [
				{
					amount: "0.10",
					currency: "USD",
					createdAt: "2026-01-31T15:59:00Z",
					status: "CONFIRMED" as const,
				},
				{
					amount: "0.20",
					currency: "USD",
					createdAt: "2026-01-31T16:00:00Z",
					status: "CONFIRMED" as const,
				},
				{
					amount: "1.00",
					currency: "EUR",
					createdAt: "2026-02-01T00:00:00Z",
					status: "CONFIRMED" as const,
				},
				{
					amount: "100.00",
					currency: "USD",
					createdAt: "2026-02-01T00:00:00Z",
					status: "CANCELLED" as const,
				},
				{
					amount: "200.00",
					currency: "USD",
					createdAt: "2026-03-01T00:00:00Z",
					status: "CONFIRMED" as const,
				},
			].entries()) {
				await db.salesOrder.create({
					data: {
						companyId: deal.companyId,
						dealId: deal.id,
						orderNumber: `analytics-${suffix}-${index}`,
						totalAmount: entry.amount,
						currency: entry.currency,
						status: entry.status,
						createdAt: new Date(entry.createdAt),
						items: {
							create: {
								sku: index === 1 ? null : `sku-${index}`,
								description: `Product ${index}`,
								quantity: "1.000",
								unitPrice: entry.amount,
								totalPrice: entry.amount,
							},
						},
					},
				});
			}
			const result = await analytics.sales(ids.sales, base);
			expect(result.totals).toEqual([
				{
					currency: "EUR",
					amount: "1.00",
					orderCount: "1",
					averageAmount: "1.00",
				},
				{
					currency: "USD",
					amount: "0.30",
					orderCount: "2",
					averageAmount: "0.15",
				},
			]);
			expect(result.trend).toEqual([
				{
					period: "2026-01-01",
					currency: "USD",
					amount: "0.10",
					orderCount: "1",
				},
				{
					period: "2026-02-01",
					currency: "EUR",
					amount: "1.00",
					orderCount: "1",
				},
				{
					period: "2026-02-01",
					currency: "USD",
					amount: "0.20",
					orderCount: "1",
				},
			]);
			expect(result.productTotal).toBe("3");
			const comparison = {
				...base,
				products: [
					{ sku: "sku-0", description: "Product 0", currency: "USD" },
					{ sku: null, description: "Product 1", currency: "USD" },
					{ sku: "sku-2", description: "Product 2", currency: "EUR" },
					{ sku: "sku-3", description: "Product 3", currency: "USD" },
					{ sku: "sku-4", description: "Product 4", currency: "USD" },
				],
			};
			const productTrend = await analytics.productTrends(ids.sales, comparison);
			expect(productTrend.rows).toEqual([
				{
					period: "2026-01-01",
					sku: "sku-0",
					description: "Product 0",
					currency: "USD",
					quantity: "1.0000",
					amount: "0.1000",
					orderCount: "1",
				},
				{
					period: "2026-02-01",
					sku: "sku-2",
					description: "Product 2",
					currency: "EUR",
					quantity: "1.0000",
					amount: "1.0000",
					orderCount: "1",
				},
				{
					period: "2026-02-01",
					sku: null,
					description: "Product 1",
					currency: "USD",
					quantity: "1.0000",
					amount: "0.2000",
					orderCount: "1",
				},
			]);
			expect(productTrend.totals).toEqual([
				{
					currency: "EUR",
					quantity: "1.0000",
					amount: "1.0000",
					orderCount: "1",
				},
				{
					currency: "USD",
					quantity: "2.0000",
					amount: "0.3000",
					orderCount: "2",
				},
			]);
			expect(
				(
					await analytics.productTrends(ids.sales, {
						...base,
						products: [
							{ sku: "sku-0", description: "Product 0", currency: "EUR" },
						],
					})
				).rows,
			).toEqual([]);
			await expect(
				analytics.productTrends(ids.sales, {
					...comparison,
					companyId: otherCompany,
				}),
			).rejects.toThrow();
			expect(result.products).toHaveLength(1);
			expect(result.products[0]?.currency).toBe("EUR");
			const end = await analytics.sales(ids.sales, { ...base, page: 4 });
			expect(end.products).toEqual([]);
			expect(end.productTotal).toBe("3");
			const weekly = await analytics.sales(ids.sales, {
				...base,
				period: "WEEK",
				weekStartsOn: 0,
			});
			for (const period of ["QUARTER", "YEAR"] as const) {
				const aggregated = await analytics.sales(ids.sales, {
					...base,
					period,
				});
				expect(aggregated.trend).toEqual([
					{
						period: "2026-01-01",
						currency: "EUR",
						amount: "1.00",
						orderCount: "1",
					},
					{
						period: "2026-01-01",
						currency: "USD",
						amount: "0.30",
						orderCount: "2",
					},
				]);
			}
			expect(weekly.trend.map((row) => row.period)).toEqual([
				"2026-01-25",
				"2026-02-01",
				"2026-02-01",
			]);
			const firstOrder = await db.salesOrder.findUniqueOrThrow({
				where: { orderNumber: `analytics-${suffix}-0` },
			});
			await db.salesOrderItem.createMany({
				data: [
					{
						orderId: firstOrder.id,
						sku: "sku-0",
						description: "Product 0",
						quantity: "2.000",
						unitPrice: "0.10",
						totalPrice: "0.20",
					},
					{
						orderId: firstOrder.id,
						sku: "additional",
						description: "Additional product",
						quantity: "3.000",
						unitPrice: "0.10",
						totalPrice: "0.30",
					},
				],
			});
			const multipleItems = await analytics.productTrends(ids.sales, {
				...comparison,
				products: [
					...comparison.products,
					{
						sku: "additional",
						description: "Additional product",
						currency: "USD",
					},
				],
			});
			expect(multipleItems.totals).toEqual([
				{
					currency: "EUR",
					quantity: "1.0000",
					amount: "1.0000",
					orderCount: "1",
				},
				{
					currency: "USD",
					quantity: "7.0000",
					amount: "0.8000",
					orderCount: "2",
				},
			]);
			expect(
				multipleItems.rows.find((row) => row.sku === "sku-0"),
			).toMatchObject({
				quantity: "3.0000",
				amount: "0.3000",
				orderCount: "1",
			});
			await db.salesOrder.create({
				data: {
					companyId: deal.companyId,
					dealId: deal.id,
					orderNumber: `analytics-${suffix}-average`,
					totalAmount: "0.20",
					currency: "USD",
					status: "CONFIRMED",
					createdAt: new Date("2026-02-02T00:00:00Z"),
				},
			});
			const roundedAverage = await analytics.sales(ids.sales, base);
			expect(roundedAverage.totals).toEqual([
				{
					currency: "EUR",
					amount: "1.00",
					orderCount: "1",
					averageAmount: "1.00",
				},
				{
					currency: "USD",
					amount: "0.50",
					orderCount: "3",
					averageAmount: "0.17",
				},
			]);
			await db.salesOrder.create({
				data: {
					companyId: deal.companyId,
					dealId: deal.id,
					orderNumber: `analytics-${suffix}-large-average`,
					totalAmount: "999999999999.99",
					currency: "USD",
					status: "CONFIRMED",
					createdAt: new Date("2026-02-03T00:00:00Z"),
				},
			});
			const preciseAverage = await analytics.sales(ids.sales, base);
			expect(
				preciseAverage.totals.find((row) => row.currency === "USD"),
			).toEqual({
				currency: "USD",
				amount: "1000000000000.49",
				orderCount: "4",
				averageAmount: "250000000000.12",
			});
			await expect(
				analytics.sales(ids.sales, { ...base, companyId: otherCompany }),
			).rejects.toThrow();
			await db.company.update({
				where: { id: company.id },
				data: {
					poolState: "PUBLIC",
					ownerId: null,
					poolVersion: 2,
					poolEnteredAt: new Date(),
				},
			});
			await expect(analytics.sales(ids.sales, base)).rejects.toThrow();
			await expect(
				analytics.productTrends(ids.sales, comparison),
			).rejects.toThrow();
		} finally {
			await db.company.delete({ where: { id: company.id } });
		}
	});
	it("private operation history paginates tied sources and filters contacts using fresh grants", async () => {
		const history = new CustomerHistoryService(db);
		const row = await db.company.create({
			data: { name: `history-${suffix}`, ownerId: ids.sales },
		});
		const timestamp = new Date("2026-10-08T00:00:00.000Z");
		const allowed = await db.contact.create({
			data: {
				companyId: row.id,
				ownerId: ids.sales,
				firstName: "Visible fixture",
			},
		});
		const hidden = await db.contact.create({
			data: {
				companyId: row.id,
				ownerId: ids.other,
				firstName: "Hidden fixture",
			},
		});
		const roleId = `history-reader-${suffix}`;
		extraRoles.push(roleId);
		const member = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		try {
			await db.customerHistoryEvent.createMany({
				data: [
					{
						companyId: row.id,
						actorId: ids.sales,
						actorName: "Snapshot actor",
						kind: "COMPANY_EDIT",
						changes: [{ field: "name", before: "Before", after: "After" }],
						createdAt: timestamp,
					},
					{
						companyId: row.id,
						contactId: allowed.id,
						actorId: ids.sales,
						actorName: "Snapshot actor",
						kind: "CONTACT_CREATE",
						changes: [
							{ field: "firstName", before: null, after: "Visible fixture" },
						],
						createdAt: timestamp,
					},
					{
						companyId: row.id,
						contactId: hidden.id,
						actorId: ids.other,
						kind: "CONTACT_CREATE",
						changes: [
							{ field: "firstName", before: null, after: "Hidden fixture" },
						],
						createdAt: timestamp,
					},
				],
			});
			await db.customerPoolEvent.create({
				data: {
					companyId: row.id,
					actorId: ids.sales,
					kind: "CLAIM",
					requestId: randomUUID(),
					requestHash: "0".repeat(64),
					poolVersion: 2,
					settingsVersion: 1,
					nextOwnerId: ids.sales,
					createdAt: timestamp,
				},
			});
			const first = await history.timeline(ids.sales, {
				companyId: row.id,
				pageSize: 2,
			});
			expect(first.rows).toHaveLength(2);
			expect(first.rows[0]?.source).toBe("POOL");
			expect(first.nextCursor).not.toBeNull();
			const second = await history.timeline(ids.sales, {
				companyId: row.id,
				pageSize: 2,
				cursor: first.nextCursor,
			});
			expect(second.rows).toHaveLength(1);
			expect(second.nextCursor).toBeNull();
			const rows = [...first.rows, ...second.rows];
			expect(
				new Set(rows.map((entry) => `${entry.source}:${entry.id}`)).size,
			).toBe(3);
			expect(
				rows.filter((entry) => entry.kind === "CONTACT_CREATE"),
			).toHaveLength(1);
			expect(JSON.stringify(rows)).not.toContain("Hidden fixture");
			await expect(
				history.timeline(ids.sales, { companyId: otherCompany, pageSize: 2 }),
			).rejects.toThrow();
			await db.accessRole.create({
				data: {
					id: roleId,
					name: roleId,
					grants: [{ resource: "company", action: "read", scope: "own" }],
				},
			});
			await db.accessMember.update({
				where: { userId: ids.sales },
				data: { roleIds: [roleId], version: { increment: 1 } },
			});
			const restricted = await history.timeline(ids.sales, {
				companyId: row.id,
				pageSize: 20,
			});
			expect(restricted.rows).toHaveLength(2);
			expect(
				restricted.rows.some((entry) => entry.kind === "CONTACT_CREATE"),
			).toBe(false);
			await db.company.update({
				where: { id: row.id },
				data: {
					poolState: "PUBLIC",
					ownerId: null,
					poolEnteredAt: new Date(),
					poolVersion: 2,
				},
			});
			await expect(
				history.timeline(ids.sales, { companyId: row.id, pageSize: 2 }),
			).rejects.toThrow();
		} finally {
			await db.accessMember.update({
				where: { userId: ids.sales },
				data: { roleIds: member.roleIds, version: { increment: 1 } },
			});
			await db.customerPoolEvent.deleteMany({ where: { companyId: row.id } });
			await db.company.delete({ where: { id: row.id } });
		}
	});
	it("continent filters preserve current read scope, normalized country values and intersecting filters", async () => {
		const companies = new CompaniesService(
			guarded,
			{} as never,
			{ queuedCompanies: async () => new Set<string>() } as never,
			{} as never,
			{} as never,
			{} as never,
		);
		const rows = await db.$transaction(async (tx) =>
			Promise.all(
				[
					{ country: "中国", countryCode: null, ownerId: ids.sales },
					{ country: "印度", countryCode: "US", ownerId: ids.sales },
					{ country: "俄罗斯", countryCode: " RUS ", ownerId: ids.sales },
					{ country: "未知国家", countryCode: null, ownerId: ids.sales },
					{ country: "中国", countryCode: "CN", ownerId: ids.other },
					{
						country: "中国",
						countryCode: "CN",
						ownerId: null,
						poolState: "PUBLIC" as const,
						poolEnteredAt: new Date(),
					},
					{
						country: "Ｉｎｄｉａ",
						countryCode: "invalid-code",
						ownerId: ids.sales,
					},
				].map((entry, index) =>
					tx.company.create({
						data: { name: `region-${suffix}-${index}`, ...entry },
					}),
				),
			),
		);
		const read = async (
			continent: "all" | "ASIA" | "EUROPE" | "NORTH_AMERICA" | "AFRICA",
			country = "all",
			q = `region-${suffix}`,
			segment = "all",
		) => {
			const context = await service.requestContext(
				ids.sales,
				"companies.list",
				false,
			);
			if (!context) throw new Error("Enabled permission context required");
			return withAccess(context, () =>
				companies.list(
					companyListInput.parse({ continent, country, q, segment }),
					ids.sales,
				),
			);
		};
		try {
			const asia = await read("ASIA");
			const selectAll = (
				continent: "all" | "ASIA" | "EUROPE",
				segment = "all",
			) =>
				companies.selectionIds(
					companyListInput.parse({
						continent,
						q: `region-${suffix}`,
						segment,
						page: 99,
						pageSize: 1,
					}),
					ids.sales,
				);
			expect((await selectAll("ASIA")).ids).toEqual(
				[rows[0]!.id, rows[6]!.id].sort(),
			);
			expect((await selectAll("all")).ids).toEqual(
				[
					rows[0]!.id,
					rows[1]!.id,
					rows[2]!.id,
					rows[3]!.id,
					rows[6]!.id,
				].sort(),
			);
			expect(asia.total).toBe(2);
			expect(asia.facetCounts?.continent).toEqual({
				ASIA: 2,
				EUROPE: 1,
				NORTH_AMERICA: 1,
				SOUTH_AMERICA: 0,
				AFRICA: 0,
				OCEANIA: 0,
			});
			expect(asia.rows.map((row) => row.id).sort()).toEqual(
				[rows[0]!.id, rows[6]!.id].sort(),
			);
			expect((await read("NORTH_AMERICA")).rows.map((row) => row.id)).toEqual([
				rows[1]!.id,
			]);
			expect((await read("EUROPE")).rows.map((row) => row.id)).toEqual([
				rows[2]!.id,
			]);
			expect((await read("AFRICA")).total).toBe(0);
			expect((await read("ASIA", "印度")).total).toBe(0);
			expect((await read("ASIA", "中国")).rows.map((row) => row.id)).toEqual([
				rows[0]!.id,
			]);
			expect((await read("ASIA", "all", `region-${suffix}-0`)).total).toBe(1);
			const segment = await db.customerSegment.create({
				data: {
					userId: ids.sales,
					name: `region-${suffix.slice(0, 8)}`,
					normalizedName: `region-${suffix.slice(0, 8)}`,
					filters: { continent: "ASIA", q: `region-${suffix}` },
				},
			});
			expect(
				(await read("all", "all", `region-${suffix}`, segment.id)).total,
			).toBe(2);
			expect(
				(await read("EUROPE", "all", `region-${suffix}`, segment.id)).total,
			).toBe(0);
			expect((await selectAll("all", segment.id)).ids).toEqual(
				[rows[0]!.id, rows[6]!.id].sort(),
			);
			expect((await selectAll("EUROPE", segment.id)).ids).toEqual([]);
		} finally {
			await db.customerSegment.deleteMany({
				where: { userId: ids.sales, name: `region-${suffix.slice(0, 8)}` },
			});
			await db.company.deleteMany({
				where: { id: { in: rows.map((row) => row.id) } },
			});
		}
	});
	it("customer scope filters rows, totals and owner facets within the current read grant", async () => {
		const companies = new CompaniesService(
			guarded,
			{} as never,
			{ queuedCompanies: async () => new Set<string>() } as never,
			{} as never,
			{} as never,
			{} as never,
		);
		const read = async (
			userId: string,
			scope: "all" | "mine",
			owner = "all",
			leadSource = "all",
		) => {
			const context = await service.requestContext(
				userId,
				"companies.list",
				false,
			);
			if (!context) throw new Error("Enabled permission context required.");
			return withAccess(context, () =>
				companies.list(
					companyListInput.parse({ q: suffix, scope, owner, leadSource }),
					userId,
				),
			);
		};
		const sales = await read(ids.sales, "all");
		expect(sales.rows.map((row) => row.id)).toEqual([ownCompany]);
		expect(sales.total).toBe(1);
		expect(sales.rows[0]?.primaryContact).toBeNull();
		expect(sales.facetCounts?.owner).toEqual({ [ids.sales]: 1 });
		expect(sales.facetCounts?.leadSource).toEqual({ Website: 1 });
		expect((await read(ids.sales, "all", "all", "Referral")).total).toBe(0);
		expect((await read(ids.sales, "mine", "all", "Website")).total).toBe(1);
		const mine = await read(ids.sales, "mine");
		expect(mine.rows.map((row) => row.id)).toEqual([ownCompany]);
		expect(mine.total).toBe(1);
		expect((await read(ids.sales, "mine", ids.other)).total).toBe(0);
		const team = await read(ids.owner, "all");
		expect(team.total).toBe(2);
		expect(
			team.rows.find((row) => row.id === ownCompany)?.primaryContact?.email,
		).toBe(`hidden-primary-${suffix}@example.test`);
		expect(team.facetCounts?.leadSource).toEqual({ Website: 1, Referral: 1 });
		expect(
			(await read(ids.owner, "all", "all", "Referral")).rows.map(
				(row) => row.id,
			),
		).toEqual([otherCompany]);
		expect(team.rows.map((row) => row.id).sort()).toEqual(
			[ownCompany, otherCompany].sort(),
		);
		const adminMine = await read(ids.owner, "mine");
		expect(adminMine.total).toBe(0);
		expect(adminMine.facetCounts?.owner).toEqual({});
		expect(adminMine.facetCounts?.leadSource).toEqual({});
	});
	async function inquiryMail(
		companyId: string | null,
		userId = ids.sales,
		contactId: string | null = null,
	) {
		const tag = randomUUID();
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: tag,
				subject: "5000 glass bottles",
				companyId,
				contactId,
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messageCount: 1,
				messages: {
					create: {
						rfcMessageId: tag,
						syncedByUserId: userId,
						direction: "INBOUND",
						fromEmail: "buyer@example.test",
						recipients: [],
						body: "Please quote 5000 bottles",
						sentAt: new Date(),
						syncs: { create: { userId, source: "fixture" } },
					},
				},
			},
		});
		extraThreads.push(thread.id);
		await db.activity.create({
			data: {
				type: "EMAIL",
				companyId,
				contactId,
				emailThreadId: thread.id,
				createdById: userId,
				subject: thread.subject,
			},
		});
		return thread;
	}
	const inquiries = new MailInquiryService(
		guarded,
		new ActivityStampService(guarded),
		new AgentTriggerService(guarded),
	);
	const inquiryContext = () =>
		service.requestContext(ids.sales, "google.linkInquiry", true);

	it("creates an inquiry from mail and carries customer, contact and email history", async () => {
		const contact = await db.contact.create({
			data: { ownerId: ids.sales, companyId: ownCompany, firstName: "Buyer" },
		});
		try {
			const thread = await inquiryMail(ownCompany, ids.sales, contact.id);
			const deal = await withAccess((await inquiryContext())!, () =>
				inquiries.link(
					{ threadId: thread.id, expectedDealId: null, quantity: "5000" },
					ids.sales,
				),
			);
			expect(deal.name).toBe("5000 glass bottles");
			expect(deal.companyId).toBe(ownCompany);
			expect(
				(await db.emailThread.findUniqueOrThrow({ where: { id: thread.id } }))
					.dealId,
			).toBe(deal.id);
			expect(
				await db.dealContact.count({
					where: { dealId: deal.id, contactId: contact.id },
				}),
			).toBe(1);
			expect(
				(
					await db.activity.findUniqueOrThrow({
						where: { emailThreadId: thread.id },
					})
				).dealId,
			).toBe(deal.id);
			await expect(
				withAccess((await inquiryContext())!, () =>
					inquiries.link(
						{ threadId: thread.id, expectedDealId: null },
						ids.sales,
					),
				),
			).rejects.toThrow();
			expect(
				await db.deal.count({
					where: { emailThreads: { some: { id: thread.id } } },
				}),
			).toBe(1);
		} finally {
			await db.contact.delete({ where: { id: contact.id } });
		}
	});

	it("links later mail to an existing customer inquiry and rejects foreign inquiries", async () => {
		const original = await inquiryMail(ownCompany);
		const deal = await withAccess((await inquiryContext())!, () =>
			inquiries.link(
				{ threadId: original.id, expectedDealId: null },
				ids.sales,
			),
		);
		const followup = await inquiryMail(ownCompany);
		await withAccess((await inquiryContext())!, () =>
			inquiries.link(
				{ threadId: followup.id, expectedDealId: null, dealId: deal.id },
				ids.sales,
			),
		);
		expect(await db.emailThread.count({ where: { dealId: deal.id } })).toBe(2);
		const foreign = await db.deal.create({
			data: {
				name: "Foreign inquiry",
				companyId: otherCompany,
				ownerId: ids.other,
			},
		});
		await expect(
			withAccess((await inquiryContext())!, () =>
				inquiries.link(
					{
						threadId: followup.id,
						expectedDealId: deal.id,
						dealId: foreign.id,
					},
					ids.sales,
				),
			),
		).rejects.toThrow();
		expect(
			(await db.emailThread.findUniqueOrThrow({ where: { id: followup.id } }))
				.dealId,
		).toBe(deal.id);
	});

	it("requires a linked customer, own mailbox and CRM write scope for mail inquiries", async () => {
		for (const thread of [
			await inquiryMail(null),
			await inquiryMail(ownCompany, ids.other),
			await inquiryMail(otherCompany),
		]) {
			await expect(
				withAccess((await inquiryContext())!, () =>
					inquiries.link(
						{ threadId: thread.id, expectedDealId: null },
						ids.sales,
					),
				),
			).rejects.toThrow();
		}
		await expect(
			service.requestContext(ids.readonly, "google.linkInquiry", true),
		).rejects.toThrow();
	});

	it("serializes concurrent mail inquiry creation without duplicate inquiries", async () => {
		const thread = await inquiryMail(ownCompany);
		const context = (await inquiryContext())!;
		const result = await Promise.allSettled([
			withAccess(context, () =>
				inquiries.link(
					{ threadId: thread.id, expectedDealId: null },
					ids.sales,
				),
			),
			withAccess(context, () =>
				inquiries.link(
					{ threadId: thread.id, expectedDealId: null },
					ids.sales,
				),
			),
		]);
		expect(result.filter((item) => item.status === "fulfilled")).toHaveLength(
			1,
		);
		expect(
			await db.deal.count({
				where: { emailThreads: { some: { id: thread.id } } },
			}),
		).toBe(1);
	});
	it("filters list, count and direct detail consistently", async () => {
		const context = await service.requestContext(
			ids.sales,
			"companies.list",
			false,
		);
		expect(context).not.toBeNull();
		await withAccess(context!, async () => {
			expect((await guarded.company.findMany()).map((row) => row.id)).toEqual([
				ownCompany,
			]);
			expect(await guarded.company.count()).toBe(1);
			expect(
				await guarded.company.findUnique({ where: { id: otherCompany } }),
			).toBeNull();
		});
	});

	it("removes hidden nested contacts and counts", async () => {
		const context = await service.requestContext(
			ids.sales,
			"companies.byId",
			false,
		);
		const row = await withAccess(context!, () =>
			guarded.company.findUnique({
				where: { id: ownCompany },
				select: { contacts: true, _count: { select: { contacts: true } } },
			}),
		);
		expect(row?.contacts).toEqual([]);
		expect(row?._count.contacts).toBe(0);
	});

	it("keeps own contact but hides foreign parent company", async () => {
		const context = await service.requestContext(
			ids.sales,
			"contacts.byId",
			false,
		);
		const row = await withAccess(context!, () =>
			guarded.contact.findUnique({
				where: { id: foreignParentContact },
				select: { id: true, company: { select: { name: true } } },
			}),
		);
		expect(row?.id).toBe(foreignParentContact);
		expect(row?.company).toBeNull();
	});

	it("does not disclose hidden records in global search", async () => {
		const context = await service.requestContext(
			ids.sales,
			"search.quick",
			false,
		);
		const result = await withAccess(context!, () =>
			new SearchService(guarded).quick("Hidden"),
		);
		expect(result.hits).toEqual([]);
	});

	it("blocks writes and sending for read-only roles", async () => {
		await expect(
			service.requestContext(ids.readonly, "companies.create", true),
		).rejects.toThrow();
		await expect(
			service.requestContext(ids.readonly, "google.sendDraft", true),
		).rejects.toThrow();
		await expect(
			service.requestContext(ids.readonly, "deals.create", true),
		).rejects.toThrow();
	});

	it("rechecks suspension without waiting for a session expiry", async () => {
		await service.disable(ids.owner, ids.sales, true);
		await expect(
			service.requestContext(ids.sales, "companies.list", false),
		).rejects.toThrow("停用");
		await service.disable(ids.owner, ids.sales, false);
	});

	it("rejects stale permission updates and retains an audit trail", async () => {
		const auditWhere = {
			actorId: ids.owner,
			action: "member.assign",
			targetId: ids.sales,
		};
		const beforeAudits = await db.accessAudit.findMany({
			where: auditWhere,
			orderBy: { id: "asc" },
		});
		const beforeMember = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		const beforeVersion = await db.accessPolicy.findUniqueOrThrow({
			where: { id: WORKSPACE_ID },
			select: { version: true },
		});
		await expect(
			service.assign(ids.owner, {
				userId: ids.sales,
				roleIds: [],
				teamIds: [],
				version: 0,
			}),
		).rejects.toThrow("修改");
		expect(
			await db.accessAudit.findMany({
				where: auditWhere,
				orderBy: { id: "asc" },
			}),
		).toEqual(beforeAudits);
		expect(beforeAudits.length).toBeGreaterThan(0);
		expect(
			await db.accessMember.findUniqueOrThrow({
				where: { userId: ids.sales },
			}),
		).toEqual(beforeMember);
		expect(
			await db.accessPolicy.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
				select: { version: true },
			}),
		).toEqual(beforeVersion);
	});

	it("allows team visibility without granting access to team mailboxes", async () => {
		const team = await service.createTeam(ids.owner, `Team ${suffix}`);
		extraTeams.push(team.id);
		const own = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		const other = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.other },
		});
		await service.assign(ids.owner, {
			userId: ids.sales,
			roleIds: ["access-manager"],
			teamIds: [team.id],
			version: own.version,
		});
		await service.assign(ids.owner, {
			userId: ids.other,
			roleIds: ["access-sales"],
			teamIds: [team.id],
			version: other.version,
		});
		const context = await service.requestContext(
			ids.sales,
			"companies.list",
			false,
		);
		const rows = await withAccess(context!, () => guarded.company.findMany());
		expect(rows.map((row) => row.id).sort()).toEqual(
			[ownCompany, otherCompany].sort(),
		);
		await expect(
			service.assertMailbox(ids.sales, ids.other, "read"),
		).rejects.toThrow("未授权");
	});

	it("keeps write scopes narrower than read scopes", async () => {
		const role = await service.saveRole(ids.owner, {
			name: `Own writes ${suffix}`,
			version: 0,
			grants: [
				{ resource: "company", action: "read", scope: "all" },
				{ resource: "company", action: "update", scope: "own" },
			],
		});
		extraRoles.push(role.id);
		const own = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		await service.assign(ids.owner, {
			userId: ids.sales,
			roleIds: [role.id],
			teamIds: own.teamIds,
			version: own.version,
		});
		const context = await service.requestContext(
			ids.sales,
			"companies.update",
			true,
		);
		const result = await withAccess(context!, () =>
			guarded.company.updateMany({
				where: { id: otherCompany },
				data: { description: "forbidden" },
			}),
		);
		expect(result.count).toBe(0);
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: otherCompany } }))
				.description,
		).toBeNull();
		const changed = await withAccess(context!, () =>
			guarded.company.updateMany({
				where: { id: ownCompany },
				data: { description: "allowed" },
			}),
		);
		expect(changed.count).toBe(1);
	});

	it("makes explicit record shares independent of mailbox access", async () => {
		const own = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		await service.assign(ids.owner, {
			userId: ids.sales,
			roleIds: ["access-readonly", "access-shared"],
			teamIds: [],
			version: own.version,
		});
		await service.shareRecord(ids.owner, {
			resource: "company",
			recordId: otherCompany,
			userId: ids.sales,
			shared: true,
		});
		const context = await service.requestContext(
			ids.sales,
			"companies.byId",
			false,
		);
		expect(
			await withAccess(context!, () =>
				guarded.company.findUnique({ where: { id: otherCompany } }),
			),
		).not.toBeNull();
		await expect(
			service.assertMailbox(ids.sales, ids.other, "read"),
		).rejects.toThrow();
		await service.shareRecord(ids.owner, {
			resource: "company",
			recordId: otherCompany,
			userId: ids.sales,
			shared: false,
		});
		const fresh = await service.requestContext(
			ids.sales,
			"companies.byId",
			false,
		);
		expect(
			await withAccess(fresh!, () =>
				guarded.company.findUnique({ where: { id: otherCompany } }),
			),
		).toBeNull();
	});

	it("mail attachment archiving preserves bytes and enforces independent source and customer permissions", async () => {
		const root = await mkdtemp(join(tmpdir(), "crm-mail-archive-"));
		const previousStorage = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
		const archives = new CustomerDocumentMailArchiveService(db);
		const member = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		const assigned = await db.accessMember.update({
			where: { userId: ids.sales },
			data: { roleIds: ["access-sales"], version: { increment: 1 } },
		});
		const now = new Date();
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: `archive-${suffix}`,
				companyId: ownCompany,
				firstMessageAt: now,
				lastMessageAt: now,
				messages: {
					create: {
						rfcMessageId: `archive-message-${suffix}`,
						direction: "INBOUND",
						fromEmail: "source@example.test",
						recipients: [],
						sentAt: now,
						syncedByUserId: ids.owner,
						syncs: { create: { userId: ids.owner, source: "archive-fixture" } },
						attachments: {
							create: {
								filename: "archive.txt",
								mimeType: "text/plain",
								content: Buffer.from("archive-bytes"),
							},
						},
					},
				},
			},
			include: { messages: { include: { attachments: true } } },
		});
		extraThreads.push(thread.id);
		const attachment = thread.messages[0]?.attachments[0];
		if (!attachment) throw new Error("Archive fixture attachment missing");
		const input = { companyId: ownCompany, attachmentId: attachment.id };
		try {
			const archived = await archives.archive(ids.owner, input);
			const row = await db.customerDocument.findUniqueOrThrow({
				where: { id: archived.id },
			});
			expect(row.source).toBe("MAIL");
			expect(row.sourceAttachmentId).toBe(attachment.id);
			expect(row.sourceOrderId).toBeNull();
			expect(row.byteSize).toBe(13n);
			expect(await readFile(join(root, row.storageKey), "utf8")).toBe(
				"archive-bytes",
			);
			await expect(
				archives.archive(ids.owner, { ...input, companyId: otherCompany }),
			).rejects.toThrow();
			await expect(
				archives.archive(ids.owner, { ...input, folderId: "missing" }),
			).rejects.toThrow();
			await expect(archives.archive(ids.readonly, input)).rejects.toThrow();
			await service.saveMailbox(ids.owner, {
				ownerId: ids.owner,
				recipientId: ids.sales,
				canRead: true,
				canSend: false,
				canDownload: false,
				version: 0,
			});
			await expect(archives.archive(ids.sales, input)).rejects.toThrow();
			expect(
				await db.customerDocument.count({
					where: { sourceAttachmentId: attachment.id },
				}),
			).toBe(1);
			expect((await readdir(root)).length).toBe(1);
			const grant = await db.accessMailboxGrant.findUniqueOrThrow({
				where: {
					ownerId_recipientId: { ownerId: ids.owner, recipientId: ids.sales },
				},
			});
			await service.saveMailbox(ids.owner, {
				ownerId: ids.owner,
				recipientId: ids.sales,
				canRead: true,
				canSend: false,
				canDownload: true,
				version: grant.version,
			});
			const shared = await archives.archive(ids.sales, input);
			expect(shared.id).not.toBe(archived.id);
			let transactions = 0;
			const revokeBeforeCommit = new CustomerDocumentMailArchiveService(
				new Proxy(db, {
					get(target, property, receiver) {
						if (property === "$transaction")
							return async (operation: unknown, options: unknown) => {
								transactions++;
								if (transactions === 2)
									await db.accessMailboxGrant.update({
										where: {
											ownerId_recipientId: {
												ownerId: ids.owner,
												recipientId: ids.sales,
											},
										},
										data: { canRead: false, version: { increment: 1 } },
									});
								return Reflect.apply(target.$transaction, target, [
									operation,
									options,
								]);
							};
						return Reflect.get(target, property, receiver);
					},
				}),
			);
			await expect(
				revokeBeforeCommit.archive(ids.sales, input),
			).rejects.toThrow();
			expect(transactions).toBe(3);
			expect((await readdir(root)).length).toBe(2);
			expect(
				await db.customerDocument.count({
					where: { sourceAttachmentId: attachment.id },
				}),
			).toBe(2);
			await db.emailAttachment.update({
				where: { id: attachment.id },
				data: { content: null },
			});
			await expect(archives.archive(ids.owner, input)).rejects.toThrow(
				"尚未同步",
			);
			expect(
				await db.customerDocument.count({
					where: { sourceAttachmentId: attachment.id },
				}),
			).toBe(2);
			expect(
				await db.accessAudit.count({
					where: {
						action: "customer_document.archive_mail",
						targetId: { in: [archived.id, shared.id] },
					},
				}),
			).toBe(2);
			await db.emailAttachment.update({
				where: { id: attachment.id },
				data: { content: Buffer.from("archive-bytes") },
			});
			let recoveryTransactions = 0;
			const responseLost = new CustomerDocumentMailArchiveService(
				new Proxy(db, {
					get(target, property, receiver) {
						if (property === "$transaction")
							return async (operation: unknown, options: unknown) => {
								recoveryTransactions++;
								const result = await Reflect.apply(
									target.$transaction,
									target,
									[operation, options],
								);
								if (recoveryTransactions === 2)
									throw new Error("Archive commit response lost");
								return result;
							};
						return Reflect.get(target, property, receiver);
					},
				}),
			);
			const recovered = await responseLost.archive(ids.owner, input);
			expect(recoveryTransactions).toBe(3);
			const recoveredRow = await db.customerDocument.findUniqueOrThrow({
				where: { id: recovered.id },
			});
			expect(recoveredRow.source).toBe("MAIL");
			expect(recoveredRow.sourceAttachmentId).toBe(attachment.id);
			expect(await readFile(join(root, recoveredRow.storageKey), "utf8")).toBe(
				"archive-bytes",
			);
			expect(
				await db.customerDocument.count({
					where: { sourceAttachmentId: attachment.id },
				}),
			).toBe(3);
			expect((await readdir(root)).length).toBe(3);
			expect(
				await db.accessAudit.count({
					where: {
						action: "customer_document.archive_mail",
						targetId: recovered.id,
					},
				}),
			).toBe(1);
			const publicCompany = await db.company.create({
				data: {
					name: `Archive public ${suffix}`,
					poolState: "PUBLIC",
					ownerId: null,
					poolEnteredAt: new Date(),
				},
			});
			try {
				await db.emailThread.update({
					where: { id: thread.id },
					data: { companyId: publicCompany.id },
				});
				const publicInput = { ...input, companyId: publicCompany.id };
				await expect(
					archives.archive(ids.owner, publicInput),
				).rejects.toMatchObject({ status: 404 });
				await expect(
					archives.archive(ids.sales, publicInput, true),
				).rejects.toMatchObject({ status: 403 });
				const publicArchive = await archives.archive(
					ids.owner,
					publicInput,
					true,
				);
				const publicRow = await db.customerDocument.findUniqueOrThrow({
					where: { id: publicArchive.id },
				});
				expect(publicRow.companyId).toBe(publicCompany.id);
				expect(publicRow.source).toBe("MAIL");
				expect(await readFile(join(root, publicRow.storageKey), "utf8")).toBe(
					"archive-bytes",
				);
				await db.customerDocument.delete({ where: { id: publicRow.id } });
				await unlink(join(root, publicRow.storageKey));
			} finally {
				await db.emailThread.update({
					where: { id: thread.id },
					data: { companyId: ownCompany },
				});
				await db.customerDocument.deleteMany({
					where: { companyId: publicCompany.id },
				});
				await db.company.delete({ where: { id: publicCompany.id } });
			}
			const accountOne = await db.mailboxAccount.create({
				data: {
					userId: ids.owner,
					provider: "IMAP",
					email: `archive-one-${suffix}@example.test`,
				},
			});
			const accountTwo = await db.mailboxAccount.create({
				data: {
					userId: ids.owner,
					provider: "IMAP",
					email: `archive-two-${suffix}@example.test`,
				},
			});
			const messageId = thread.messages[0]?.id;
			if (!messageId) throw new Error("Archive account message missing");
			try {
				await db.emailMessageSync.updateMany({
					where: { messageId, userId: ids.owner, source: "archive-fixture" },
					data: { mailboxAccountId: accountOne.id },
				});
				const accountGrant = await db.mailboxAccountGrant.create({
					data: {
						mailboxAccountId: accountOne.id,
						recipientId: ids.sales,
						canRead: true,
						canDownload: false,
					},
				});
				await expect(archives.archive(ids.sales, input)).rejects.toMatchObject({
					status: 404,
				});
				expect(
					await db.customerDocument.count({
						where: { sourceAttachmentId: attachment.id },
					}),
				).toBe(3);
				await db.mailboxAccountGrant.update({
					where: { id: accountGrant.id },
					data: { canDownload: true, version: { increment: 1 } },
				});
				const accountArchive = await archives.archive(ids.sales, input);
				const accountRow = await db.customerDocument.findUniqueOrThrow({
					where: { id: accountArchive.id },
				});
				expect(accountRow.sourceAttachmentId).toBe(attachment.id);
				expect(await readFile(join(root, accountRow.storageKey), "utf8")).toBe(
					"archive-bytes",
				);
				await db.emailMessageSync.updateMany({
					where: { messageId, userId: ids.owner, source: "archive-fixture" },
					data: { mailboxAccountId: accountTwo.id },
				});
				await expect(archives.archive(ids.sales, input)).rejects.toMatchObject({
					status: 404,
				});
				await db.emailMessageSync.updateMany({
					where: { messageId, userId: ids.owner, source: "archive-fixture" },
					data: { mailboxAccountId: accountOne.id },
				});
				await db.mailboxAccountGrant.update({
					where: { id: accountGrant.id },
					data: {
						canRead: false,
						canDownload: false,
						version: { increment: 1 },
					},
				});
				await expect(archives.archive(ids.sales, input)).rejects.toMatchObject({
					status: 404,
				});
				expect(
					await db.customerDocument.count({
						where: { sourceAttachmentId: attachment.id },
					}),
				).toBe(4);
				expect((await readdir(root)).length).toBe(4);
			} finally {
				await db.emailMessageSync.updateMany({
					where: { messageId, userId: ids.owner, source: "archive-fixture" },
					data: { mailboxAccountId: null },
				});
				await db.mailboxAccount.deleteMany({
					where: { id: { in: [accountOne.id, accountTwo.id] } },
				});
				expect(
					await db.mailboxAccountGrant.count({
						where: { mailboxAccountId: { in: [accountOne.id, accountTwo.id] } },
					}),
				).toBe(0);
			}
			const replayInput = { ...input, requestId: randomUUID() };
			const concurrent = await Promise.all([
				archives.archive(ids.owner, replayInput),
				archives.archive(ids.owner, replayInput),
			]);
			expect(concurrent[0]).toEqual(concurrent[1]);
			expect(await archives.archive(ids.owner, replayInput)).toEqual(
				concurrent[0],
			);
			expect(
				await archives.archive(ids.owner, {
					...replayInput,
					requestId: replayInput.requestId.toUpperCase(),
				}),
			).toEqual(concurrent[0]);
			expect(
				await db.customerDocument.count({
					where: { archiveRequestId: replayInput.requestId },
				}),
			).toBe(1);
			expect(
				await db.customerDocument.count({
					where: { sourceAttachmentId: attachment.id },
				}),
			).toBe(5);
			expect((await readdir(root)).length).toBe(5);
			expect(
				await db.accessAudit.count({
					where: {
						action: "customer_document.archive_mail",
						targetId: concurrent[0]?.id,
					},
				}),
			).toBe(1);
			const replayFolder = await db.customerDocumentFolder.create({
				data: { companyId: ownCompany, name: `Replay ${suffix}` },
			});
			try {
				await expect(
					archives.archive(ids.owner, {
						...replayInput,
						folderId: replayFolder.id,
					}),
				).rejects.toMatchObject({ status: 409 });
				expect((await readdir(root)).length).toBe(5);
				await expect(
					archives.archive(ids.sales, replayInput),
				).rejects.toThrow();
				expect(
					await db.customerDocument.count({
						where: { archiveRequestId: replayInput.requestId },
					}),
				).toBe(1);
			} finally {
				await db.customerDocumentFolder.delete({
					where: { id: replayFolder.id },
				});
			}
		} finally {
			await db.customerDocument.deleteMany({
				where: { sourceAttachmentId: attachment.id },
			});
			await db.accessMailboxGrant.deleteMany({
				where: { ownerId: ids.owner, recipientId: ids.sales },
			});
			await db.mailboxShare.deleteMany({
				where: { ownerId: ids.owner, recipientId: ids.sales },
			});
			for (const name of await readdir(root)) await unlink(join(root, name));
			await rmdir(root);
			await db.accessMember.updateMany({
				where: { userId: ids.sales, version: assigned.version },
				data: { roleIds: member.roleIds, version: { increment: 1 } },
			});
			if (previousStorage === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousStorage;
		}
	});

	it("separates mailbox reading, attachment downloads and sending", async () => {
		const own = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		await service.assign(ids.owner, {
			userId: ids.sales,
			roleIds: ["access-sales"],
			teamIds: [],
			version: own.version,
		});
		await service.saveMailbox(ids.owner, {
			ownerId: ids.other,
			recipientId: ids.sales,
			canRead: true,
			canSend: false,
			canDownload: false,
			version: 0,
		});
		await service.assertMailbox(ids.sales, ids.other, "read");
		await expect(
			service.assertMailbox(ids.sales, ids.other, "send"),
		).rejects.toThrow();
		await expect(
			service.assertMailbox(ids.sales, ids.other, "download"),
		).rejects.toThrow();
	});

	it("uses the granted sending mailbox and blocks a stale draft after revocation", async () => {
		await db.zohoMailbox.create({
			data: {
				userId: ids.other,
				email: "delegated@example.test",
				encryptedPassword: "synthetic-not-a-credential",
			},
		});
		const grant = await db.accessMailboxGrant.findUniqueOrThrow({
			where: {
				ownerId_recipientId: { ownerId: ids.other, recipientId: ids.sales },
			},
		});
		await service.saveMailbox(ids.owner, {
			...grant,
			canSend: true,
			version: grant.version,
		});
		const calls: Array<{ owner: string; actor: string | undefined }> = [];
		const draftService = new EmailDraftService(
			db,
			{
				send: async (
					owner: string,
					input: { actorId?: string; messageId: string },
				) => {
					calls.push({ owner, actor: input.actorId });
					return {
						messageId: input.messageId,
						from: "delegated@example.test",
						accepted: ["fixture@example.test"],
						rejected: [],
					};
				},
			} as never,
			{
				recordOutbound: async () => ({ threadId: `fixture-${suffix}` }),
			} as never,
		);
		const first = await draftService.save(
			{
				to: [{ email: "fixture@example.test" }],
				cc: [],
				bcc: [],
				subject: "Fixture",
				body: "Fixture",
			},
			ids.sales,
		);
		const selected = await service.chooseSender(ids.sales, {
			draftId: first.id,
			ownerId: ids.other,
			contentVersion: first.contentVersion,
		});
		expect(selected.contentVersion).not.toBe(first.contentVersion);
		await draftService.send(
			first.id,
			ids.sales,
			selected.contentVersion,
			[],
			"delegated@example.test",
		);
		expect(calls).toEqual([{ owner: ids.other, actor: ids.sales }]);
		const second = await draftService.save(
			{
				to: [{ email: "fixture@example.test" }],
				cc: [],
				bcc: [],
				subject: "Fixture",
				body: "Fixture",
			},
			ids.sales,
		);
		const selectedSecond = await service.chooseSender(ids.sales, {
			draftId: second.id,
			ownerId: ids.other,
			contentVersion: second.contentVersion,
		});
		const latestGrant = await db.accessMailboxGrant.findUniqueOrThrow({
			where: {
				ownerId_recipientId: { ownerId: ids.other, recipientId: ids.sales },
			},
		});
		await service.saveMailbox(ids.owner, {
			...latestGrant,
			canSend: false,
			version: latestGrant.version,
		});
		await expect(
			draftService.send(second.id, ids.sales, selectedSecond.contentVersion),
		).rejects.toThrow("未授权");
		expect(calls).toHaveLength(1);
	});

	it("allows delegated replies while preventing attachment copying without download access", async () => {
		const grant = await db.accessMailboxGrant.findUniqueOrThrow({
			where: {
				ownerId_recipientId: { ownerId: ids.other, recipientId: ids.sales },
			},
		});
		await service.saveMailbox(ids.owner, {
			...grant,
			canRead: true,
			canSend: true,
			canDownload: false,
			version: grant.version,
		});
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: `shared-${suffix}`,
				subject: "Shared source",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messageCount: 1,
				messages: {
					create: {
						rfcMessageId: `shared-source-${suffix}`,
						direction: "INBOUND",
						fromEmail: "sender@example.test",
						body: "Shared body",
						recipients: [{ kind: "to", email: "delegated@example.test" }],
						sentAt: new Date(),
						syncedByUserId: ids.other,
						syncs: { create: { userId: ids.other, source: "fixture" } },
						attachments: {
							create: {
								filename: "fixture.txt",
								mimeType: "text/plain",
								size: 3,
								content: new Uint8Array([1, 2, 3]),
							},
						},
					},
				},
			},
			include: { messages: { include: { attachments: true } } },
		});
		extraThreads.push(thread.id);
		const conversations = new ConversationService(
			guarded,
			{} as never,
			{ touch: async () => {} } as never,
		);
		const drafts = new EmailDraftService(guarded, {} as never, conversations);
		const compose = new MailComposeService(guarded, drafts, {
			signatureForUse: async () => null,
		} as never);
		const context = await service.requestContext(
			ids.sales,
			"google.startCompose",
			true,
		);
		const reply = await withAccess(context!, () =>
			compose.start(
				{
					mode: "REPLY",
					messageId: thread.messages[0]!.id,
					omitAttachmentIds: [],
				},
				ids.sales,
			),
		);
		expect(reply.draft.senderOwnerId).toBe(ids.other);
		expect(reply.draft.to[0]?.email).toBe("sender@example.test");
		const viewContext = await service.requestContext(
			ids.sales,
			"google.thread",
			false,
		);
		const view = await withAccess(viewContext!, () =>
			conversations.thread(thread.id, ids.sales),
		);
		expect(view.canReply).toBe(true);
		expect(view.canManage).toBe(false);
		expect(view.canDownload).toBe(false);
		await expect(
			withAccess(context!, () =>
				compose.start(
					{
						mode: "FORWARD",
						messageId: thread.messages[0]!.id,
						omitAttachmentIds: [],
					},
					ids.sales,
				),
			),
		).rejects.toThrow("未授权");
		const saveContext = await service.requestContext(
			ids.sales,
			"google.saveDraft",
			true,
		);
		const saved = await withAccess(saveContext!, () =>
			drafts.save(
				{
					...reply.draft,
					draftId: reply.draft.id,
					expectedContentVersion: reply.draft.contentVersion,
					body: "Reply body",
				},
				ids.sales,
			),
		);
		expect(saved.senderOwnerId).toBe(ids.other);
	});

	it("archives sent mail under the same authorization scope without losing its body", async () => {
		const mailbox = await db.zohoMailbox.create({
			data: {
				userId: ids.sales,
				email: "own@example.test",
				encryptedPassword: "synthetic",
			},
		});
		const conversations = new ConversationService(
			guarded,
			{} as never,
			{ touch: async () => {} } as never,
		);
		const smtp = {
			send: async (_owner: string, input: { messageId: string }) => ({
				id: input.messageId,
				fromEmail: mailbox.email,
				sentAt: new Date(),
			}),
		};
		const drafts = new EmailDraftService(guarded, smtp as never, conversations);
		const saveContext = await service.requestContext(
			ids.sales,
			"google.saveDraft",
			true,
		);
		const draft = await withAccess(saveContext!, () =>
			drafts.save(
				{
					to: [{ email: "recipient@example.test" }],
					cc: [],
					bcc: [],
					subject: "Fixture body",
					body: "Body retained",
				},
				ids.sales,
			),
		);
		const sendContext = await service.requestContext(
			ids.sales,
			"google.sendDraft",
			true,
		);
		const result = await withAccess(sendContext!, () =>
			drafts.send(draft.id, ids.sales, draft.contentVersion),
		);
		extraThreads.push(result.threadId);
		expect(result.status).toBe("SENT");
		const readContext = await service.requestContext(
			ids.sales,
			"google.thread",
			false,
		);
		const thread = await withAccess(readContext!, () =>
			conversations.thread(result.threadId, ids.sales),
		);
		expect(thread.messages[0]?.body).toBe("Body retained");
		expect(thread.canDownload).toBe(true);
	});

	it("cancels queued work when the initiating user's role changes", async () => {
		const task = await db.agentTask.create({
			data: {
				userId: ids.sales,
				companyId: ownCompany,
				kind: "brand",
				reason: "Fixture",
				dueAt: new Date(),
			},
		});
		expect(await taskAccessAllowed({ ...task })).toBe(true);
		const own = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		await service.assign(ids.owner, {
			userId: ids.sales,
			roleIds: ["access-readonly"],
			teamIds: [],
			version: own.version,
		});
		expect(
			(await db.agentTask.findUniqueOrThrow({ where: { id: task.id } }))
				.finishedAt,
		).not.toBeNull();
		expect(await taskAccessAllowed({ ...task })).toBe(false);
	});

	it("filters assistant search and nested results with the initiating user's scope", async () => {
		const context = {
			auth: { current: { principalType: "user", principalId: ids.sales } },
		};
		const own = await withReadAccess(context, () => searchCrm(suffix));
		expect(own.companies.some((company) => company.id === ownCompany)).toBe(
			true,
		);
		expect(own.companies.some((company) => company.id === otherCompany)).toBe(
			false,
		);
		const contact = own.contacts.find(
			(contact) => contact.id === foreignParentContact,
		);
		if (contact) expect(contact.company).toBeNull();
	});

	it("requires a separate assignment permission when changing a record owner", async () => {
		const assignment = await db.accessMember.findUniqueOrThrow({
			where: { userId: ids.sales },
		});
		const role = await service.saveRole(ids.owner, {
			name: `Edit without assignment ${suffix}`,
			grants: [
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "company", action: "update", scope: "own" },
			],
			version: 0,
		});
		extraRoles.push(role.id);
		await service.assign(ids.owner, {
			userId: ids.sales,
			roleIds: [role.id],
			teamIds: [],
			version: assignment.version,
		});
		const context = await service.requestContext(
			ids.sales,
			"companies.update",
			true,
		);
		await expect(
			withAccess(context!, () =>
				resolveOwnerId(guarded, ids.sales, ids.other, "company", ownCompany),
			),
		).rejects.toThrow("分配");
	});

	it("rejects policy activation from a stale migration preview", async () => {
		const preview = await service.preview(ids.owner);
		const team = await service.createTeam(
			ids.owner,
			`Preview change ${suffix}`,
		);
		extraTeams.push(team.id);
		await expect(
			service.setEnabled(ids.owner, {
				enabled: true,
				fingerprint: preview.fingerprint,
				version: preview.version,
			}),
		).rejects.toThrow("重新预览");
		const fresh = await service.preview(ids.owner);
		await service.setEnabled(ids.owner, {
			enabled: true,
			fingerprint: fresh.fingerprint,
			version: fresh.version,
		});
	});

	it("lets only administrators choose optional menu items and audits the change", async () => {
		const workspace = new WorkspaceService(db, {} as never);
		const before = await db.organization.findUniqueOrThrow({
			where: { id: WORKSPACE_ID },
			select: { metadata: true },
		});
		try {
			await expect(
				workspace.setMenuItems(ids.sales, { items: ["shipments"] }),
			).rejects.toThrow("只有管理员");
			await workspace.setMenuItems(ids.owner, {
				items: ["shipments", "purchaseOrders"],
			});
			expect((await workspace.get(ids.sales)).menuItems).toEqual([
				"purchaseOrders",
				"shipments",
			]);
			expect(
				await db.accessAudit.count({
					where: { actorId: ids.owner, action: "workspace.menu" },
				}),
			).toBe(1);
		} finally {
			await db.organization.update({
				where: { id: WORKSPACE_ID },
				data: { metadata: before.metadata },
			});
		}
	});

	it("protects the last active owner and rejects admin promotion through the legacy route", async () => {
		const workspace = new WorkspaceService(db, {} as never);
		await db.member.update({
			where: {
				organizationId_userId: {
					organizationId: "workspace",
					userId: ids.other,
				},
			},
			data: { role: "admin" },
		});
		await expect(
			workspace.setMemberRole(ids.other, {
				memberId: `member-${ids.sales}`,
				role: "owner",
			}),
		).rejects.toThrow("只有所有者");
		await expect(
			workspace.setMemberRole(ids.owner, {
				memberId: `member-${ids.owner}`,
				role: "member",
			}),
		).rejects.toThrow("needs an owner");
		await expect(service.disable(ids.owner, ids.owner, true)).rejects.toThrow(
			"自己的账号",
		);
	});
});
