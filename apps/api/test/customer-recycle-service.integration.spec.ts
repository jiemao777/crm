import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, readFile, rmdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Writable } from "node:stream";
import { type Db, db, type Prisma, PrismaClient } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { ActivitiesService } from "../src/activities/activities.service";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerBulkFieldsService } from "../src/companies/customer-bulk-fields.service";
import { CustomerDocumentController } from "../src/companies/customer-document.controller";
import { CustomerDocumentMailArchiveService } from "../src/companies/customer-document-mail-archive.service";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../src/companies/customer-document-storage";
import { CustomerDocumentUploadController } from "../src/companies/customer-document-upload.controller";
import { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";
import { CustomerDocumentUploadRejectedException } from "../src/companies/customer-document-upload-transaction";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";
import { CustomerFollowsService } from "../src/companies/customer-follows.service";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";
import { CustomerOwnerTransferService } from "../src/companies/customer-owner-transfer.service";
import { CustomerRecycleService } from "../src/companies/customer-recycle.service";
import { CustomerScheduleNoticesService } from "../src/companies/customer-schedule-notices.service";
import { CustomerScheduleReminderGenerationService } from "../src/companies/customer-schedule-reminder-generation.service";
import { CustomerSchedulesService } from "../src/companies/customer-schedules.service";
import { CustomerTagsService } from "../src/companies/customer-tags.service";
import { ContactsService } from "../src/contacts/contacts.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { DealsService } from "../src/deals/deals.service";
import { SalesOrderDocumentGenerationService } from "../src/deals/sales-order-document-generation.service";
import { verifyCustomerNoticeRecycleRace } from "./support/customer-notice-recycle-race";
import { verifyRecycledOrderGeneration } from "./support/customer-recycle-generation";
import { verifyCustomerRecycleHttp } from "./support/customer-recycle-http";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const databaseRequire = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = databaseRequire("@prisma/adapter-pg");

let cleanWorkspace: (() => Promise<void>) | undefined;
beforeAll(async () => {
	cleanWorkspace = await createOwnedCustomerWorkspace();
});
afterAll(async () => {
	await cleanWorkspace?.();
});

test("real recycle service restores once and rejects receipt replay after role revocation", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const actorId = `recycle-actor-${randomUUID()}`;
	const schema = `recycle_service_${randomUUID().replaceAll("-", "")}`;
	const client = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
	});
	try {
		await client.$transaction(async (tx) => {
			await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
			await tx.$executeRawUnsafe(
				`SET LOCAL search_path TO "${schema}", public`,
			);
			const enums = await tx.$queryRaw<
				Array<{ name: string; labels: string[] }>
			>`SELECT t.typname::text AS name, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS labels FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' GROUP BY t.typname`;
			for (const entry of enums) {
				if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(entry.name))
					throw new Error("Unexpected enum identifier");
				await tx.$executeRawUnsafe(
					`CREATE TYPE "${schema}"."${entry.name}" AS ENUM (${entry.labels.map((label) => `'${label.replaceAll("'", "''")}'`).join(",")})`,
				);
			}
			for (const table of [
				"company",
				"customerPoolSettings",
				"customerResourceShare",
				"customerFollow",
				"customerSchedule",
				"customerScheduleParticipant",
				"customerScheduleAttachment",
				"customerScheduleOccurrenceEdit",
				"customerScheduleReminderNotice",
				"customerScheduleNotificationPreference",
				"customerTag",
				"customerTagAssignment",
				"customerBusinessType",
				"customerStage",
				"customerHistoryEvent",
				"customerGroup",
				"customerGroupMembership",
				"activity",
				"emailMessage",
				"emailMessageSync",
				"mailboxAccount",
				"mailboxAccountGrant",
				"mailboxShare",
				"calendarEvent",
				"calendarAttendee",
				"customerDocument",
				"customerDocumentFolder",
				"contact",
				"deal",
				"quotation",
				"quotationItem",
				"sample",
				"salesOrder",
				"payment",
				"receiptAllocation",
				"salesOrderItem",
				"salesOrderStatusOption",
				"orderExchangeRateRule",
				"orderExchangeRate",
				"orderFundAccount",
				"customerBuiltinFieldPolicy",
				"accessRoleFieldPolicy",
				"customerFieldDefinition",
				"organization",
				"salesOrderDocumentTemplate",
				"salesOrderDocumentTemplateVersion",
				"salesOrderDocumentGeneration",
				"emailThread",
				"agentTask",
				"accessAudit",
				"accessPolicy",
				"accessRole",
				"accessMember",
				"accessMailboxGrant",
				"user",
				"member",
			])
				await tx.$executeRawUnsafe(
					`CREATE TABLE "${schema}"."${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`,
				);
			const checks = await tx.$queryRaw<
				Array<{ table: string; name: string }>
			>`SELECT c.relname::text AS table, k.conname::text AS name FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=${schema} AND k.contype='c'`;
			for (const check of checks) {
				if (
					![check.table, check.name].every((value) =>
						/^[A-Za-z_][A-Za-z0-9_]*$/.test(value),
					)
				)
					throw new Error("Unexpected constraint identifier");
				await tx.$executeRawUnsafe(
					`ALTER TABLE "${schema}"."${check.table}" DROP CONSTRAINT "${check.name}"`,
				);
			}
			const columns = await tx.$queryRaw<
				Array<{
					table: string;
					column: string;
					type: string;
					defaultValue: string | null;
				}>
			>`SELECT c.relname::text AS table, a.attname::text AS column, t.typname::text AS type, pg_get_expr(d.adbin,d.adrelid) AS "defaultValue" FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid JOIN pg_type t ON t.oid=a.atttypid LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname=${schema} AND c.relkind='r' AND t.typtype='e' AND a.attnum>0 AND NOT a.attisdropped`;
			for (const column of columns) {
				if (
					![column.table, column.column, column.type].every((value) =>
						/^[A-Za-z_][A-Za-z0-9_]*$/.test(value),
					)
				)
					throw new Error("Unexpected column identifier");
				const target = `"${schema}"."${column.table}"`;
				const field = `"${column.column}"`;
				const type = `"${schema}"."${column.type}"`;
				await tx.$executeRawUnsafe(
					`ALTER TABLE ${target} ALTER COLUMN ${field} DROP DEFAULT`,
				);
				await tx.$executeRawUnsafe(
					`ALTER TABLE ${target} ALTER COLUMN ${field} TYPE ${type} USING ${field}::text::${type}`,
				);
				if (column.defaultValue)
					await tx.$executeRawUnsafe(
						`ALTER TABLE ${target} ALTER COLUMN ${field} SET DEFAULT (${column.defaultValue})::text::${type}`,
					);
			}
			for (const name of [
				"20261012100000_customer_recycle_entries",
				"20261012110000_customer_recycle_transitions",
			]) {
				const sql = await readFile(
					new URL(
						`../../../packages/db/prisma/migrations/${name}/migration.sql`,
						import.meta.url,
					),
					"utf8",
				);
				for (const statement of sql.split(";").filter((value) => value.trim()))
					await tx.$executeRawUnsafe(statement);
			}
			await tx.$executeRaw`INSERT INTO "accessPolicy" (id,enabled,version,"updatedAt") VALUES (${WORKSPACE_ID},true,1,NOW())`;
			await tx.$executeRaw`INSERT INTO "user" (id,name,email,"updatedAt") VALUES (${actorId},'Fixture','fixture@example.invalid',NOW())`;
			await tx.$executeRaw`INSERT INTO member (id,"organizationId","userId",role,"createdAt") VALUES ('fixture-member',${WORKSPACE_ID},${actorId},'member',NOW())`;
			await tx.$executeRaw`INSERT INTO "accessMember" ("userId","roleIds",version,"updatedAt") VALUES (${actorId},ARRAY['fixture-role'],1,NOW())`;
			const grants = [
				...["create", "update", "delete", "assign"].map((action) => ({
					resource: "followup",
					action,
					scope: "all",
				})),
				{ resource: "settings", action: "manage_recycle_bin", scope: "all" },
				...[
					"read",
					"delete",
					"update",
					"download",
					"delete_document",
					"assign",
					"merge",
				].map((action) => ({
					resource: "company",
					action,
					scope: "all",
				})),
			];
			await tx.$executeRaw`INSERT INTO "accessRole" (id,name,grants,"updatedAt") VALUES ('fixture-role','Fixture',${JSON.stringify(grants)}::jsonb,NOW())`;
			await tx.company.create({
				data: {
					id: "fixture-company",
					name: "Fixture customer",
					leadSource: "展会",
					customerStarRating: 3,
				},
			});
			await tx.customerDocument.create({
				data: {
					id: "fixture-document",
					companyId: "fixture-company",
					name: "fixture.txt",
					contentType: "text/plain",
					byteSize: 7n,
					sha256: "a".repeat(64),
					storageKey: "fixture-document-key",
					uploadedById: actorId,
					status: "READY",
				},
			});
		});
		const database = {
			accessPolicy: client.accessPolicy,
			accessRole: client.accessRole,
			accessMember: client.accessMember,
			accessMailboxGrant: client.accessMailboxGrant,
			customerPoolSettings: client.customerPoolSettings,
			company: client.company,
			contact: client.contact,
			deal: client.deal,
			quotation: client.quotation,
			sample: client.sample,
			salesOrder: client.salesOrder,
			payment: client.payment,
			user: client.user,
			member: client.member,
			$transaction: (
				operation: (tx: Prisma.TransactionClient) => Promise<unknown>,
				options: object,
			) =>
				client.$transaction(async (tx) => {
					await tx.$executeRawUnsafe(
						`SET LOCAL search_path TO "${schema}", public`,
					);
					return operation(tx);
				}, options),
		} as unknown as Db;
		const service = new CustomerRecycleService(database);
		const follows = new CustomerFollowsService(
			database,
			new AccessService(database),
		);
		expect(
			await service.prepare(actorId, { companyId: "fixture-company" }),
		).toMatchObject({ expectedVersion: 1, recycled: false });
		const originalRole = await client.accessRole.findUniqueOrThrow({
			where: { id: "fixture-role" },
			select: { grants: true },
		});
		await client.accessRole.update({
			where: { id: "fixture-role" },
			data: {
				grants: [
					{ resource: "settings", action: "manage_recycle_bin", scope: "all" },
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "update", scope: "all" },
				],
			},
		});
		await expect(
			service.transition(actorId, "RECYCLE", {
				companyId: "fixture-company",
				requestId: randomUUID(),
				expectedVersion: 1,
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await client.customerRecycleEntry.count()).toBe(0);
		expect(await client.accessAudit.count()).toBe(0);
		await expect(
			service.deletionImpact(actorId, { companyId: "fixture-company" }),
		).rejects.toBeInstanceOf(ForbiddenException);
		await client.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants: originalRole.grants as Prisma.InputJsonValue },
		});
		await expect(
			service.deletionImpact(actorId, { companyId: "fixture-company" }),
		).rejects.toMatchObject({ status: 404 });
		const recycled = await service.transition(actorId, "RECYCLE", {
			companyId: "fixture-company",
			requestId: randomUUID(),
			expectedVersion: 1,
		});
		expect(recycled.resultVersion).toBe(2);
		const impactAuditBefore = await client.accessAudit.count();
		const impact = await service.deletionImpact(actorId, {
			companyId: "fixture-company",
		});
		expect(impact.executable).toBe(false);
		expect(impact.expectedVersion).toBe(2);
		expect(impact.coverage).toBe("DIRECT_SINGLE_COLUMN_FOREIGN_KEYS");
		expect(impact.references).toContainEqual({
			table: "customerRecycleEntry",
			field: "companyId",
			databaseAction: "c",
			count: "1",
		});
		expect(impact.references).toContainEqual({
			table: "customerRecycleState",
			field: "companyId",
			databaseAction: "c",
			count: "1",
		});
		expect(await client.accessAudit.count()).toBe(impactAuditBefore);
		expect(await client.company.count()).toBe(1);
		const ownerTransfer = new CustomerOwnerTransferService(database);
		const ownerBefore = await client.company.findUniqueOrThrow({
			where: { id: "fixture-company" },
		});
		await expect(
			ownerTransfer.prepare(actorId, { companyIds: ["fixture-company"] }),
		).rejects.toMatchObject({
			status: 409,
			message: "客户已进入回收箱，请恢复后再变更负责人",
		});
		await expect(
			ownerTransfer.apply(actorId, {
				requestId: randomUUID(),
				mode: "TRANSFER",
				targetUserId: actorId,
				companies: [
					{
						id: ownerBefore.id,
						ownerId: ownerBefore.ownerId,
						updatedAt: ownerBefore.updatedAt.toISOString(),
					},
				],
				sharing: { orders: false, mail: false, calendar: false },
			}),
		).rejects.toMatchObject({
			status: 409,
			message: "客户已进入回收箱，请恢复后再变更负责人",
		});
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: ownerBefore.id },
				})
			).ownerId,
		).toBe(ownerBefore.ownerId);
		const tags = new CustomerTagsService(database, new AccessService(database));
		const schedules = new CustomerSchedulesService(database);
		const scheduleInput = {
			companyId: "fixture-company",
			title: "Fixture schedule",
			startsAt: "2026-10-12T00:00:00Z",
			endsAt: "2026-10-13T00:00:00Z",
			isAllDay: true,
			timezone: "Asia/Shanghai",
			participantIds: [actorId],
			description: null,
		};
		const scheduleBefore = await client.customerSchedule.create({
			data: {
				id: "fixture-schedule",
				companyId: "fixture-company",
				title: scheduleInput.title,
				createdById: actorId,
				requestId: randomUUID(),
				inputHash: "fixture",
				reminders: [{ kind: "ABSOLUTE", at: "2026-10-12T01:00:00Z" }],
				remindersCheckedAt: new Date("2026-10-12T00:00:00Z"),
				timezone: scheduleInput.timezone,
				startsAt: new Date(scheduleInput.startsAt),
				endsAt: new Date(scheduleInput.endsAt),
			},
		});
		await client.customerScheduleParticipant.create({
			data: { scheduleId: scheduleBefore.id, userId: actorId },
		});
		const reminderGeneration = new CustomerScheduleReminderGenerationService(
			database,
		);
		const reminderNow = new Date("2026-10-12T02:00:00Z");
		for (const readSchedule of [
			() =>
				schedules.participantOptions(actorId, {
					companyId: "fixture-company",
					search: "",
					cursor: null,
				}),
			() =>
				schedules.occurrences(actorId, {
					companyId: "fixture-company",
					scheduleId: scheduleBefore.id,
					from: "2026-10-12T00:00:00Z",
					to: "2026-10-14T00:00:00Z",
				}),
			() =>
				schedules.detail(actorId, {
					companyId: "fixture-company",
					scheduleId: scheduleBefore.id,
				}),
			() => schedules.history(actorId, { companyId: "fixture-company" }),
			() =>
				schedules.list(actorId, {
					companyId: "fixture-company",
					cursor: null,
					pageSize: 5,
				}),
		])
			await expect(readSchedule()).rejects.toMatchObject({
				status: 404,
				message: "客户不存在或已进入回收箱",
			});
		const notices = new CustomerScheduleNoticesService(database);
		const priorNotice = await client.customerScheduleReminderNotice.create({
			data: {
				id: "fixture-prior-notice",
				scheduleId: scheduleBefore.id,
				scheduleVersion: 1,
				recipientId: actorId,
				occurrenceStartsAt: new Date(scheduleInput.startsAt),
				reminderAt: new Date("2026-10-12T00:30:00Z"),
				createdAt: new Date("2026-10-12T00:30:00Z"),
			},
		});
		await client.customerScheduleNotificationPreference.create({
			data: { userId: actorId, desktopEnabled: true },
		});
		const desktopInput = {
			startedAt: "2026-10-12T00:00:00Z",
			after: "2026-10-12T00:00:00Z",
		};
		expect((await notices.list(actorId, {}, reminderNow)).rows).toEqual([]);
		expect(
			(await notices.desktop(actorId, desktopInput, reminderNow)).page?.items,
		).toEqual([]);
		await expect(
			notices.markRead(actorId, { id: priorNotice.id }, reminderNow),
		).rejects.toMatchObject({ status: 404 });
		expect(
			await notices.acknowledgeDesktop(
				actorId,
				{ ids: [priorNotice.id] },
				reminderNow,
			),
		).toEqual({ acknowledged: 0 });
		expect(
			await client.customerScheduleReminderNotice.findUniqueOrThrow({
				where: { id: priorNotice.id },
			}),
		).toEqual(priorNotice);
		expect(
			await reminderGeneration.generate(scheduleBefore.id, reminderNow),
		).toEqual({ created: 0, checkedAt: null });
		expect(await client.customerScheduleReminderNotice.count()).toBe(1);
		for (const operation of [
			() =>
				schedules.create(actorId, {
					...scheduleInput,
					requestId: randomUUID(),
				}),
			() =>
				schedules.update(actorId, {
					...scheduleInput,
					scheduleId: "fixture-schedule",
					version: 1,
				}),
			() =>
				schedules.complete(actorId, {
					companyId: "fixture-company",
					scheduleId: "fixture-schedule",
					version: 1,
				}),
			() =>
				schedules.cancel(actorId, {
					companyId: "fixture-company",
					scheduleId: "fixture-schedule",
					version: 1,
				}),
		])
			await expect(operation()).rejects.toMatchObject({
				status: 409,
				message: "客户已进入回收箱，请恢复后再修改日程",
			});
		expect(
			await client.customerSchedule.findUniqueOrThrow({
				where: { id: scheduleBefore.id },
			}),
		).toEqual(scheduleBefore);
		expect(await client.customerSchedule.count()).toBe(1);
		const bulkFields = new CustomerBulkFieldsService(
			database,
			new AccessService(database),
		);
		await client.company.create({
			data: {
				id: "fixture-tag-active",
				name: "Active tag customer",
				ownerId: actorId,
			},
		});
		for (const id of ["fixture-tag-existing", "fixture-tag-new"])
			await client.customerTag.create({
				data: {
					id,
					name: id,
					color: "#336699",
					scope: "COMPANY",
					createdById: actorId,
				},
			});
		await client.customerTagAssignment.createMany({
			data: ["fixture-company", "fixture-tag-active"].map((companyId) => ({
				companyId,
				tagId: "fixture-tag-existing",
				createdById: actorId,
			})),
		});
		try {
			for (const mode of ["add", "remove"] as const) {
				await expect(
					tags.applyBulk(actorId, {
						companyIds: ["fixture-tag-active", "fixture-company"],
						tagIds: [
							mode === "add" ? "fixture-tag-new" : "fixture-tag-existing",
						],
						mode,
					}),
				).rejects.toMatchObject({
					status: 404,
					message: "客户不存在或已进入回收箱",
				});
				expect(await client.customerTagAssignment.count()).toBe(2);
				expect(
					await client.customerTagAssignment.count({
						where: { tagId: "fixture-tag-new" },
					}),
				).toBe(0);
			}
			await expect(
				bulkFields.apply(actorId, {
					companyIds: ["fixture-tag-active", "fixture-company"],
					field: "customerStarRating",
					value: 5,
				}),
			).rejects.toMatchObject({
				status: 404,
				message: "客户不存在或已进入回收箱",
			});
			expect(
				(
					await client.company.findUniqueOrThrow({
						where: { id: "fixture-company" },
					})
				).customerStarRating,
			).toBe(3);
			expect(
				(
					await client.company.findUniqueOrThrow({
						where: { id: "fixture-tag-active" },
					})
				).customerStarRating,
			).toBeNull();
			expect(await client.customerHistoryEvent.count()).toBe(0);
		} finally {
			await client.customerTagAssignment.deleteMany({
				where: { companyId: "fixture-tag-active" },
			});
			await client.company.delete({ where: { id: "fixture-tag-active" } });
		}
		const groups = new CustomerGroupsService(
			database,
			new AccessService(database),
		);
		await client.company.create({
			data: {
				id: "fixture-group-active",
				name: "Active grouped customer",
				ownerId: actorId,
			},
		});
		for (const id of ["fixture-group-old", "fixture-group-new"])
			await client.customerGroup.create({
				data: { id, name: id, createdById: actorId },
			});
		await client.customerGroupMembership.createMany({
			data: ["fixture-company", "fixture-group-active"].map((companyId) => ({
				companyId,
				groupId: "fixture-group-old",
				createdById: actorId,
			})),
		});
		try {
			for (const groupId of ["fixture-group-new", null]) {
				await expect(
					groups.move(actorId, {
						companyIds: ["fixture-group-active", "fixture-company"],
						groupId,
					}),
				).rejects.toMatchObject({
					status: 404,
					message: "客户不存在或已进入回收箱",
				});
				expect(
					await client.customerGroupMembership.count({
						where: { groupId: "fixture-group-old" },
					}),
				).toBe(2);
				expect(
					await client.customerGroupMembership.count({
						where: { groupId: "fixture-group-new" },
					}),
				).toBe(0);
			}
			expect(await client.customerHistoryEvent.count()).toBe(0);
		} finally {
			await client.customerGroupMembership.deleteMany({
				where: { companyId: "fixture-group-active" },
			});
			await client.company.delete({ where: { id: "fixture-group-active" } });
		}
		await expect(
			tags.assign(actorId, {
				companyId: "fixture-company",
				tagIds: [],
				expectedTagIds: [],
			}),
		).rejects.toMatchObject({
			status: 404,
			message: "客户不存在或已进入回收箱",
		});
		await expect(
			tags.applyBulk(actorId, {
				companyIds: ["fixture-company"],
				tagIds: ["fixture-tag"],
				mode: "add",
			}),
		).rejects.toMatchObject({
			status: 404,
			message: "客户不存在或已进入回收箱",
		});
		await expect(
			groups.assign(actorId, {
				companyId: "fixture-company",
				groupIds: [],
				expectedGroupIds: [],
			}),
		).rejects.toMatchObject({
			status: 404,
			message: "客户不存在或已进入回收箱",
		});
		let companyResearchCalls = 0;
		let inquiryChangeCalls = 0;
		const researchTrigger = new AgentTriggerService(database);
		researchTrigger.inquiryChanged = async () => {
			inquiryChangeCalls += 1;
		};
		researchTrigger.companyRequested = async () => {
			companyResearchCalls += 1;
		};
		const companies = new CompaniesService(
			database,
			researchTrigger,
			null as never,
			null as never,
			null as never,
			null as never,
		);
		await expect(
			follows.set(actorId, { id: "fixture-company", followed: true }),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			follows.setMany(actorId, { ids: ["fixture-company"], followed: true }),
		).rejects.toBeInstanceOf(NotFoundException);
		expect(await client.customerFollow.count()).toBe(0);
		await expect(
			companies.update("fixture-company", { name: "Must not persist" }),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(companies.enrich("fixture-company")).rejects.toBeInstanceOf(
			ConflictException,
		);
		await expect(
			companies.setPrimaryContact("fixture-company", null),
		).rejects.toBeInstanceOf(ConflictException);
		await client.company.create({
			data: {
				id: "fixture-merge-active",
				name: "Active merge target",
				ownerId: actorId,
			},
		});
		try {
			await client.company.update({
				where: { id: "fixture-company" },
				data: { ownerId: actorId, domain: "fixture.example.invalid" },
			});
			const activities = new ActivitiesService(database, null as never);
			await expect(
				activities.create(
					{
						type: "NOTE",
						companyId: "fixture-company",
						body: "Must not persist",
					},
					actorId,
				),
			).rejects.toBeInstanceOf(ConflictException);
			await client.activity.create({
				data: {
					id: "fixture-task",
					type: "TASK",
					companyId: "fixture-company",
					createdById: actorId,
				},
			});
			await expect(
				activities.complete("fixture-task", true, actorId),
			).rejects.toBeInstanceOf(ConflictException);
			expect(
				(
					await client.activity.findUniqueOrThrow({
						where: { id: "fixture-task" },
					})
				).completedAt,
			).toBeNull();
			expect(await client.activity.count()).toBe(1);
			await client.activity.delete({ where: { id: "fixture-task" } });
			await expect(
				companies.research("fixture-company", actorId),
			).rejects.toBeInstanceOf(ConflictException);
			expect(companyResearchCalls).toBe(0);
			await expect(
				companies.merge("fixture-company", "fixture-merge-active", actorId),
			).rejects.toBeInstanceOf(ConflictException);
			await expect(
				companies.merge("fixture-merge-active", "fixture-company", actorId),
			).rejects.toBeInstanceOf(ConflictException);
			expect(
				await client.company.count({
					where: { id: { in: ["fixture-company", "fixture-merge-active"] } },
				}),
			).toBe(2);
		} finally {
			await client.company.update({
				where: { id: "fixture-company" },
				data: { ownerId: null, domain: null },
			});
			await client.company.delete({ where: { id: "fixture-merge-active" } });
		}
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "fixture-company" },
				})
			).name,
		).toBe("Fixture customer");
		expect(await client.accessAudit.count()).toBe(1);
		const documents = new CustomerDocumentsService(database);
		const downloadController = new CustomerDocumentController(documents);
		const blockedBytes: Buffer[] = [];
		const blockedResponse = new Writable({
			write(chunk, _encoding, done) {
				blockedBytes.push(Buffer.from(chunk));
				done();
			},
		});
		await expect(
			downloadController.privateDownload(
				"fixture-company",
				"fixture-document",
				{ user: { id: actorId } } as never,
				blockedResponse as never,
			),
		).rejects.toBeInstanceOf(NotFoundException);
		expect(blockedBytes).toEqual([]);
		await expect(
			documents.list(actorId, { companyId: "fixture-company" }),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			documents.documentForOperation(
				actorId,
				{ companyId: "fixture-company", documentId: "fixture-document" },
				"download",
			),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			documents.beginDeletion(actorId, {
				companyId: "fixture-company",
				documentId: "fixture-document",
				version: 1,
			}),
		).rejects.toBeInstanceOf(NotFoundException);
		const uploads = new CustomerDocumentUploadService(database);
		for (const folderUpload of [false, true]) {
			const storageRoot = await mkdtemp(join(tmpdir(), "crm-recycle-upload-"));
			const previousStorage = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = storageRoot;
			await client.company.create({
				data: { id: "fixture-upload-race", name: "Upload race" },
			});
			try {
				const controller = new CustomerDocumentUploadController({
					authorize: async (
						...args: Parameters<CustomerDocumentUploadService["authorize"]>
					) => {
						const target = await uploads.authorize(...args);
						await service.transition(actorId, "RECYCLE", {
							companyId: target.companyId,
							expectedVersion: 1,
							requestId: randomUUID(),
						});
						return target;
					},
					commit: uploads.commit.bind(uploads),
					commitFolder: async (
						...args: Parameters<CustomerDocumentUploadService["commitFolder"]>
					) => {
						expect(await readdir(storageRoot)).toHaveLength(2);
						return uploads.commitFolder(...args);
					},
				} as CustomerDocumentUploadService);
				const request = Object.assign(
					Readable.from([
						(folderUpload
							? ["folder/first.txt", "folder/second.txt"]
							: ["test.txt"]
						)
							.map(
								(name) =>
									`--fixture\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: text/plain\r\n\r\ncontent\r\n`,
							)
							.join("") + "--fixture--\r\n",
					]),
					{
						headers: {
							"content-type": "multipart/form-data; boundary=fixture",
						},
						aborted: false,
					},
				);
				await expect(
					(folderUpload
						? controller.privateFolderUpload.bind(controller)
						: controller.privateUpload.bind(controller))(
						"fixture-upload-race",
						{},
						request as never,
						{ user: { id: actorId } } as never,
					),
				).rejects.toMatchObject({ status: 404 });
				expect(await readdir(storageRoot)).toEqual([]);
				const archives = new CustomerDocumentMailArchiveService(database);
				await expect(
					archives.archive(actorId, {
						companyId: "fixture-upload-race",
						attachmentId: "fixture-attachment",
						requestId: randomUUID(),
					}),
				).rejects.toBeInstanceOf(NotFoundException);
				expect(await readdir(storageRoot)).toEqual([]);
			} finally {
				if (previousStorage === undefined)
					delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
				else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousStorage;
				for (const key of await readdir(storageRoot))
					await deleteCustomerDocumentStorage(storageRoot, key);
				await rmdir(storageRoot);
				await client.company.delete({ where: { id: "fixture-upload-race" } });
				await client.customerRecycleReceipt.deleteMany({
					where: { companyId: "fixture-upload-race" },
				});
				await client.accessAudit.deleteMany({
					where: { targetId: "fixture-upload-race" },
				});
			}
		}
		await expect(
			uploads.authorize(actorId, { companyId: "fixture-company" }),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			uploads.commit(
				actorId,
				{ companyId: "fixture-company" },
				{
					name: "fixture.txt",
					contentType: "text/plain",
					byteSize: 1,
					sha256: "a".repeat(64),
					storageKey: "fixture-recycle-key",
				},
			),
		).rejects.toBeInstanceOf(CustomerDocumentUploadRejectedException);
		expect(await client.accessAudit.count()).toBe(1);
		await client.deal.create({
			data: {
				id: "fixture-deal",
				name: "Original inquiry",
				companyId: "fixture-company",
				ownerId: actorId,
			},
		});
		const deals = new DealsService(database, null as never, null as never);
		await client.sample.create({
			data: {
				id: "fixture-sample",
				dealId: "fixture-deal",
				companyId: "fixture-company",
				product: "Original",
			},
		});
		await client.salesOrder.create({
			data: {
				companyId: "fixture-company",
				id: "fixture-order",
				orderNumber: "FIXTURE-ORDER",
				status: "CONFIRMED",
				approvalState: null,
				dealId: "fixture-deal",
				totalAmount: 1,
				notes: "Original",
			},
		});
		await client.payment.create({
			data: {
				id: "fixture-payment",
				orderId: "fixture-order",
				amount: 1,
				notes: "Original",
			},
		});
		const generation = new SalesOrderDocumentGenerationService(database);
		const generationInput = {
			companyId: "fixture-company",
			orderId: "fixture-order",
			templateId: "fixture-template",
			templateVersion: 1,
			format: "XLSX",
		};
		await expect(
			generation.capabilities(actorId, "fixture-company"),
		).rejects.toMatchObject({
			status: 404,
			message: "客户不存在或已进入回收箱",
		});
		await expect(
			generation.preview(actorId, "fixture-company", "fixture-order"),
		).rejects.toMatchObject({
			status: 404,
			message: "客户不存在或已进入回收箱",
		});
		await expect(
			generation.previewFile(actorId, generationInput),
		).rejects.toMatchObject({
			status: 404,
			message: "客户不存在或已进入回收箱",
		});
		const generationRoot = await mkdtemp(
			join(tmpdir(), "crm-recycle-generation-"),
		);
		const previousGenerationStorage = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		try {
			process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = generationRoot;
			await expect(
				generation.generate(actorId, {
					...generationInput,
					requestId: randomUUID(),
				}),
			).rejects.toMatchObject({
				status: 404,
				message: "客户不存在或已进入回收箱",
			});
			expect(await readdir(generationRoot)).toEqual([]);
			expect(await client.customerDocument.count()).toBe(1);
			expect(await client.accessAudit.count()).toBe(1);
		} finally {
			if (previousGenerationStorage === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else
				process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousGenerationStorage;
			for (const key of await readdir(generationRoot))
				await deleteCustomerDocumentStorage(generationRoot, key);
			await rmdir(generationRoot);
		}
		await expect(
			deals.createSample(
				{ dealId: "fixture-deal", product: "Must not create", quantity: 1 },
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.updateSample(
				"fixture-sample",
				{ product: "Must not persist" },
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.deleteSample("fixture-sample", actorId),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.createOrder(
				{
					dealId: "fixture-deal",
					currency: "USD",
					items: [
						{ description: "Must not create", quantity: 1, unitPrice: 1 },
					],
				},
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.updateOrder(
				"fixture-order",
				{ notes: "Must not persist" },
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.deleteOrder("fixture-order", actorId),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.createPayment(
				{ orderId: "fixture-order", amountCents: 100, kind: "DEPOSIT" },
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.updatePayment(
				"fixture-payment",
				{ notes: "Must not persist" },
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.deletePayment("fixture-payment", actorId),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await client.sample.findUniqueOrThrow({
				where: { id: "fixture-sample" },
			}),
		).toMatchObject({ product: "Original", status: "REQUESTED" });
		expect(
			await client.salesOrder.findUniqueOrThrow({
				where: { id: "fixture-order" },
			}),
		).toMatchObject({ notes: "Original", status: "CONFIRMED" });
		expect(
			await client.payment.findUniqueOrThrow({
				where: { id: "fixture-payment" },
			}),
		).toMatchObject({ notes: "Original", receivedAt: null });
		expect(await client.sample.count()).toBe(1);
		expect(await client.salesOrder.count()).toBe(1);
		expect(await client.payment.count()).toBe(1);
		await client.quotation.create({
			data: {
				id: "fixture-quotation",
				companyId: "fixture-company",
				quoteNumber: "FIXTURE-1",
				dealId: "fixture-deal",
				version: 1,
				notes: "Original",
			},
		});
		await expect(
			deals.updateQuotation(
				"fixture-quotation",
				{ notes: "Must not persist" },
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.deleteQuotation("fixture-quotation", actorId),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.setQuotationStatus("fixture-quotation", "SENT", actorId),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			deals.convertQuotationToOrder("fixture-quotation", actorId),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await client.quotation.findUniqueOrThrow({
				where: { id: "fixture-quotation" },
			}),
		).toMatchObject({ notes: "Original", status: "DRAFT", sentAt: null });
		await expect(
			deals.setStage({ id: "fixture-deal", stage: "CONTACTED" }, actorId),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(deals.delete("fixture-deal", actorId)).rejects.toBeInstanceOf(
			ConflictException,
		);
		expect(
			(await client.deal.findUniqueOrThrow({ where: { id: "fixture-deal" } }))
				.stage,
		).toBe("NEW_INQUIRY");
		expect(await client.deal.count({ where: { id: "fixture-deal" } })).toBe(1);
		await expect(
			deals.update("fixture-deal", { name: "Must not persist" }, actorId),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			(await client.deal.findUniqueOrThrow({ where: { id: "fixture-deal" } }))
				.name,
		).toBe("Original inquiry");
		await expect(
			deals.createQuotation(
				{
					dealId: "fixture-deal",
					items: [{ productName: "Fixture", quantity: 1, unitPriceCents: 100 }],
				},
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		await client.company.update({
			where: { id: "fixture-company" },
			data: { ownerId: actorId },
		});
		await expect(
			deals.create(
				{
					name: "Must not create",
					companyId: "fixture-company",
					ownerId: actorId,
				},
				actorId,
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await client.deal.count()).toBe(1);
		await client.company.update({
			where: { id: "fixture-company" },
			data: { ownerId: null },
		});
		await client.contact.create({
			data: {
				id: "fixture-linked-contact",
				firstName: "Linked",
				companyId: "fixture-company",
			},
		});
		await client.contact.create({
			data: { id: "fixture-unlinked-contact", firstName: "Unlinked" },
		});
		const contacts = new ContactsService(
			database,
			null as never,
			null as never,
			null as never,
			null as never,
		);
		await expect(
			contacts.delete("fixture-linked-contact"),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			contacts.create({
				firstName: "Must not create",
				companyId: "fixture-company",
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(await client.contact.count()).toBe(2);
		await expect(
			contacts.update("fixture-linked-contact", {
				firstName: "Must not persist",
				companyId: null,
			}),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			contacts.update("fixture-unlinked-contact", {
				companyId: "fixture-company",
			}),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await client.contact.findUniqueOrThrow({
				where: { id: "fixture-linked-contact" },
				select: { firstName: true, companyId: true },
			}),
		).toEqual({ firstName: "Linked", companyId: "fixture-company" });
		expect(
			(
				await client.contact.findUniqueOrThrow({
					where: { id: "fixture-unlinked-contact" },
				})
			).companyId,
		).toBeNull();
		expect((await service.list(actorId, {})).total).toBe(1);
		await client.emailThread.create({
			data: {
				id: "impact-indirect-thread",
				rootMessageId: "impact-thread@example.invalid",
				firstMessageAt: reminderNow,
				lastMessageAt: reminderNow,
				contactId: "fixture-linked-contact",
				dealId: "fixture-deal",
			},
		});
		await client.activity.create({
			data: {
				id: "impact-indirect-activity",
				type: "EMAIL",
				createdById: actorId,
				emailThreadId: "impact-indirect-thread",
			},
		});
		await client.customerDocument.create({
			data: {
				id: "impact-order-document",
				sourceOrderId: "fixture-order",
				name: "impact.txt",
				contentType: "text/plain",
				byteSize: 3n,
				sha256: "b".repeat(64),
				storageKey: "impact-order-document-key",
				uploadedById: actorId,
				status: "READY",
			},
		});
		const impactStorageRoot = await mkdtemp(
			join(tmpdir(), "crm-impact-storage-"),
		);
		const impactPreviousRoot = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		const impactDocument = await client.customerDocument.findUniqueOrThrow({
			where: { id: "fixture-document" },
		});
		const impactStored = await writeCustomerDocument(
			impactStorageRoot,
			Buffer.from("fixture"),
			7,
		);
		let linkedImpact: Awaited<
			ReturnType<CustomerRecycleService["deletionImpact"]>
		>;
		try {
			process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = impactStorageRoot;
			await client.customerDocument.update({
				where: { id: impactDocument.id },
				data: { storageKey: impactStored.storageKey },
			});
			await client.customerDocument.update({
				where: { id: "impact-order-document" },
				data: { storageKey: randomUUID() },
			});
			linkedImpact = await service.deletionImpact(actorId, {
				companyId: "fixture-company",
			});
			expect(linkedImpact.linkedInventory.storage).toEqual({
				available: true,
				inspected: 2,
				present: 1,
				missing: 1,
				invalid: 0,
				unreadable: 0,
				hasMore: false,
				integrityVerified: false,
			});
			expect(await readdir(impactStorageRoot)).toEqual([
				impactStored.storageKey,
			]);
			await client.customerDocument.update({
				where: { id: impactDocument.id },
				data: { storageKey: "../outside-document" },
			});
			expect(
				(
					await service.deletionImpact(actorId, {
						companyId: "fixture-company",
					})
				).linkedInventory.storage,
			).toMatchObject({ invalid: 1, missing: 1, present: 0 });
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			expect(
				(
					await service.deletionImpact(actorId, {
						companyId: "fixture-company",
					})
				).linkedInventory.storage,
			).toMatchObject({ available: false, inspected: 0 });
		} finally {
			if (impactPreviousRoot === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = impactPreviousRoot;
			await client.customerDocument.update({
				where: { id: impactDocument.id },
				data: { storageKey: impactDocument.storageKey },
			});
			await deleteCustomerDocumentStorage(
				impactStorageRoot,
				impactStored.storageKey,
			);
			await rmdir(impactStorageRoot);
		}
		expect(linkedImpact.linkedInventory.counts).toMatchObject({
			contacts: "1",
			deals: "1",
			samples: "1",
			orders: "1",
			payments: "1",
			mailThreads: "1",
			activities: "1",
			documents: "2",
			storedDocumentKeys: "2",
			storedDocumentBytes: "10",
			documentsOwnedElsewhere: "1",
		});
		expect(linkedImpact.linkedInventory.storageVerified).toBe(false);
		await client.customerDocument.delete({
			where: { id: "impact-order-document" },
		});
		await client.activity.delete({ where: { id: "impact-indirect-activity" } });
		await client.emailThread.delete({
			where: { id: "impact-indirect-thread" },
		});
		expect((await service.list(actorId, {})).items[0]?.company).toMatchObject({
			leadSource: "展会",
			customerStarRating: 3,
		});
		const restore = {
			companyId: "fixture-company",
			requestId: randomUUID(),
			expectedVersion: 2,
		};
		const receipt = await service.transition(actorId, "RESTORE", restore);
		expect(
			(
				await schedules.detail(actorId, {
					companyId: "fixture-company",
					scheduleId: scheduleBefore.id,
				})
			).id,
		).toBe(scheduleBefore.id);
		expect(
			(
				await schedules.participantOptions(actorId, {
					companyId: "fixture-company",
					search: "",
					cursor: null,
				})
			).rows,
		).toContainEqual({ id: actorId, name: "Fixture" });
		expect(
			(await schedules.history(actorId, { companyId: "fixture-company" })).rows,
		).toHaveLength(1);
		expect(
			(await reminderGeneration.generate(scheduleBefore.id, reminderNow))
				.created,
		).toBe(1);
		expect(
			(await reminderGeneration.generate(scheduleBefore.id, reminderNow))
				.created,
		).toBe(0);
		expect(await client.customerScheduleReminderNotice.count()).toBe(2);
		expect((await notices.list(actorId, {}, reminderNow)).rows).toHaveLength(2);
		expect(
			(await notices.desktop(actorId, desktopInput, reminderNow)).page?.items,
		).toContainEqual({ id: priorNotice.id });
		expect(
			await notices.acknowledgeDesktop(
				actorId,
				{ ids: [priorNotice.id] },
				reminderNow,
			),
		).toEqual({ acknowledged: 1 });
		expect(
			await notices.acknowledgeDesktop(
				actorId,
				{ ids: [priorNotice.id] },
				reminderNow,
			),
		).toEqual({ acknowledged: 0 });
		expect(
			(
				await client.customerScheduleReminderNotice.findUniqueOrThrow({
					where: { id: priorNotice.id },
				})
			).desktopDeliveredAt,
		).toEqual(reminderNow);
		expect(
			(
				await notices.desktop(
					actorId,
					{ ...desktopInput, acknowledgedDelivery: true },
					reminderNow,
				)
			).page?.items,
		).not.toContainEqual({ id: priorNotice.id });
		expect(
			(await notices.markRead(actorId, { id: priorNotice.id }, reminderNow))
				.readAt,
		).toBe(reminderNow.toISOString());
		await verifyCustomerNoticeRecycleRace(
			database,
			client as unknown as Db,
			actorId,
			reminderNow,
		);
		const scheduleUpdated = await schedules.update(actorId, {
			...scheduleInput,
			title: "Restored schedule",
			scheduleId: scheduleBefore.id,
			version: 1,
		});
		expect(scheduleUpdated.version).toBe(2);
		expect(
			(
				await client.customerSchedule.findUniqueOrThrow({
					where: { id: scheduleBefore.id },
				})
			).title,
		).toBe("Restored schedule");
		const scheduleCompleted = await schedules.complete(actorId, {
			companyId: "fixture-company",
			scheduleId: scheduleBefore.id,
			version: 2,
		});
		expect(scheduleCompleted.version).toBe(3);
		expect(
			await schedules.complete(actorId, {
				companyId: "fixture-company",
				scheduleId: scheduleBefore.id,
				version: 2,
			}),
		).toEqual(scheduleCompleted);
		const cancelSchedule = await schedules.create(actorId, {
			...scheduleInput,
			requestId: randomUUID(),
		});
		const scheduleCanceled = await schedules.cancel(actorId, {
			companyId: "fixture-company",
			scheduleId: cancelSchedule.id,
			version: 1,
		});
		expect(scheduleCanceled.version).toBe(2);
		expect(
			await schedules.cancel(actorId, {
				companyId: "fixture-company",
				scheduleId: cancelSchedule.id,
				version: 1,
			}),
		).toEqual(scheduleCanceled);
		await client.customerScheduleParticipant.deleteMany({});
		await client.customerScheduleReminderNotice.deleteMany({});
		await client.customerSchedule.deleteMany({});
		await client.accessAudit.deleteMany({
			where: { action: { startsWith: "customer_schedule." } },
		});
		await client.company.update({
			where: { id: "fixture-company" },
			data: { ownerId: actorId },
		});
		try {
			const activities = new ActivitiesService(
				database,
				new ActivityStampService(database),
			);
			const note = await activities.create(
				{ type: "NOTE", companyId: "fixture-company", body: "Restored note" },
				actorId,
			);
			expect(note).toMatchObject({ type: "NOTE", body: "Restored note" });
			const task = await activities.create(
				{
					type: "TASK",
					companyId: "fixture-company",
					subject: "Restored task",
				},
				actorId,
			);
			await activities.complete(task.id, true, actorId);
			expect(
				(await client.activity.findUniqueOrThrow({ where: { id: task.id } }))
					.completedAt,
			).toBeInstanceOf(Date);
			await activities.complete(task.id, false, actorId);
			expect(
				(await client.activity.findUniqueOrThrow({ where: { id: task.id } }))
					.completedAt,
			).toBeNull();
			expect(await client.activity.count()).toBe(2);
			const beforeStamp = (
				await client.company.findUniqueOrThrow({
					where: { id: "fixture-company" },
				})
			).lastActivityAt;
			const failingStamp = new ActivityStampService(database);
			const touch = failingStamp.touch.bind(failingStamp);
			failingStamp.touch = async (...args) => {
				await touch(...args);
				throw new Error("Fixture activity stamp failure");
			};
			await expect(
				new ActivitiesService(database, failingStamp).create(
					{
						type: "NOTE",
						companyId: "fixture-company",
						body: "Must roll back",
					},
					actorId,
				),
			).rejects.toThrow("Fixture activity stamp failure");
			expect(await client.activity.count()).toBe(2);
			expect(
				(
					await client.company.findUniqueOrThrow({
						where: { id: "fixture-company" },
					})
				).lastActivityAt,
			).toEqual(beforeStamp);
			await client.quotationItem.create({
				data: {
					id: "fixture-quote-line",
					quotationId: "fixture-quotation",
					productName: "Fixture product",
					specification: "Fixture spec",
					quantity: 2,
					unitPrice: 6,
					lineTotal: 12,
					sortOrder: 0,
				},
			});
			await client.quotation.update({
				where: { id: "fixture-quotation" },
				data: { subtotal: 12, total: 12 },
			});
			const beforeOrderItems = await client.salesOrderItem.count();
			await expect(
				new DealsService(
					database,
					failingStamp,
					researchTrigger,
				).convertQuotationToOrder("fixture-quotation", actorId),
			).rejects.toThrow("Fixture activity stamp failure");
			expect(
				await client.salesOrder.count({
					where: { quotationId: "fixture-quotation" },
				}),
			).toBe(0);
			expect(await client.salesOrderItem.count()).toBe(beforeOrderItems);
			expect(
				(await client.deal.findUniqueOrThrow({ where: { id: "fixture-deal" } }))
					.stage,
			).toBe("NEW_INQUIRY");
			expect(await client.activity.count()).toBe(2);
			expect(
				(
					await client.company.findUniqueOrThrow({
						where: { id: "fixture-company" },
					})
				).lastActivityAt,
			).toEqual(beforeStamp);
			expect(inquiryChangeCalls).toBe(0);
			const restoredDeals = new DealsService(
				database,
				new ActivityStampService(database),
				researchTrigger,
			);
			const converted = await restoredDeals.convertQuotationToOrder(
				"fixture-quotation",
				actorId,
			);
			expect(converted.created).toBe(true);
			const repeated = await restoredDeals.convertQuotationToOrder(
				"fixture-quotation",
				actorId,
			);
			expect(repeated).toMatchObject({ id: converted.id, created: false });
			expect(
				await client.salesOrder.count({
					where: { quotationId: "fixture-quotation" },
				}),
			).toBe(1);
			expect(
				(
					await client.salesOrder.findUniqueOrThrow({
						where: { id: converted.id },
					})
				).totalAmount.toFixed(2),
			).toBe("12.00");
			expect(
				(
					await client.salesOrderItem.findFirstOrThrow({
						where: { orderId: converted.id },
					})
				).description,
			).toBe("Fixture product — Fixture spec");
			expect(
				(await client.deal.findUniqueOrThrow({ where: { id: "fixture-deal" } }))
					.stage,
			).toBe("PROFORMA_INVOICE");
			expect(
				await client.activity.count({
					where: { dealId: "fixture-deal", type: "STAGE_CHANGE" },
				}),
			).toBe(1);
			expect(inquiryChangeCalls).toBe(1);
			await client.salesOrderItem.deleteMany({
				where: { orderId: converted.id },
			});
			await client.salesOrder.delete({ where: { id: converted.id } });
			await client.quotationItem.delete({
				where: { id: "fixture-quote-line" },
			});
			await client.quotation.update({
				where: { id: "fixture-quotation" },
				data: { subtotal: 0, total: 0 },
			});
			await client.deal.update({
				where: { id: "fixture-deal" },
				data: { stage: "NEW_INQUIRY" },
			});
			await client.activity.deleteMany({
				where: { dealId: "fixture-deal", type: "STAGE_CHANGE" },
			});
			await client.company.update({
				where: { id: "fixture-company" },
				data: { lastActivityAt: beforeStamp },
			});
			await expect(
				new DealsService(database, failingStamp, researchTrigger).setStage(
					{ id: "fixture-deal", stage: "CONTACTED" },
					actorId,
				),
			).rejects.toThrow("Fixture activity stamp failure");
			expect(
				(await client.deal.findUniqueOrThrow({ where: { id: "fixture-deal" } }))
					.stage,
			).toBe("NEW_INQUIRY");
			expect(await client.activity.count()).toBe(2);
			expect(
				(
					await client.company.findUniqueOrThrow({
						where: { id: "fixture-company" },
					})
				).lastActivityAt,
			).toEqual(beforeStamp);
		} finally {
			await client.activity.deleteMany({
				where: { companyId: "fixture-company", createdById: actorId },
			});
			await client.company.update({
				where: { id: "fixture-company" },
				data: { ownerId: null },
			});
		}
		expect(
			await groups.move(actorId, {
				companyIds: ["fixture-company"],
				groupId: "fixture-group-new",
			}),
		).toMatchObject({ changed: 1 });
		expect(
			await client.customerGroupMembership.findMany({
				where: { companyId: "fixture-company" },
				select: { groupId: true },
			}),
		).toEqual([{ groupId: "fixture-group-new" }]);
		expect(
			await groups.move(actorId, {
				companyIds: ["fixture-company"],
				groupId: "fixture-group-new",
			}),
		).toMatchObject({ changed: 0 });
		expect(await client.customerHistoryEvent.count()).toBe(1);
		await groups.assign(actorId, {
			companyId: "fixture-company",
			groupIds: ["fixture-group-old"],
			expectedGroupIds: ["fixture-group-new"],
		});
		expect(
			await client.customerGroupMembership.findMany({
				where: { companyId: "fixture-company" },
				select: { groupId: true },
			}),
		).toEqual([{ groupId: "fixture-group-old" }]);
		expect(await client.customerHistoryEvent.count()).toBe(2);
		await client.customerGroupMembership.deleteMany({
			where: { companyId: "fixture-company" },
		});
		await client.customerGroup.deleteMany({
			where: { id: { in: ["fixture-group-old", "fixture-group-new"] } },
		});
		await client.customerHistoryEvent.deleteMany({
			where: { companyId: "fixture-company" },
		});
		expect(
			await bulkFields.apply(actorId, {
				companyIds: ["fixture-company"],
				field: "customerStarRating",
				value: 5,
			}),
		).toMatchObject({ updated: 1 });
		expect(
			(
				await client.company.findUniqueOrThrow({
					where: { id: "fixture-company" },
				})
			).customerStarRating,
		).toBe(5);
		expect(
			await client.customerHistoryEvent.count({
				where: { companyId: "fixture-company" },
			}),
		).toBe(1);
		await client.customerHistoryEvent.deleteMany({
			where: { companyId: "fixture-company" },
		});
		await client.company.update({
			where: { id: "fixture-company" },
			data: { customerStarRating: 3 },
		});
		await tags.applyBulk(actorId, {
			companyIds: ["fixture-company"],
			tagIds: ["fixture-tag-new"],
			mode: "add",
		});
		expect(
			await client.customerTagAssignment.count({
				where: { companyId: "fixture-company" },
			}),
		).toBe(2);
		await tags.applyBulk(actorId, {
			companyIds: ["fixture-company"],
			tagIds: ["fixture-tag-new"],
			mode: "remove",
		});
		expect(
			await client.customerTagAssignment.findMany({
				where: { companyId: "fixture-company" },
				select: { tagId: true },
			}),
		).toEqual([{ tagId: "fixture-tag-existing" }]);
		await client.customerTagAssignment.deleteMany({
			where: { companyId: "fixture-company" },
		});
		await client.customerTag.deleteMany({
			where: { id: { in: ["fixture-tag-existing", "fixture-tag-new"] } },
		});
		await client.company.update({
			where: { id: "fixture-company" },
			data: { ownerId: actorId, domain: "fixture.example.invalid" },
		});
		try {
			expect(await companies.research("fixture-company", actorId)).toEqual({
				ok: true,
				queued: true,
			});
			expect(companyResearchCalls).toBe(1);
		} finally {
			await client.company.update({
				where: { id: "fixture-company" },
				data: { ownerId: null, domain: null },
			});
		}
		await follows.set(actorId, { id: "fixture-company", followed: true });
		expect(
			await client.customerFollow.count({
				where: { companyId: "fixture-company", userId: actorId },
			}),
		).toBe(1);
		await follows.setMany(actorId, {
			ids: ["fixture-company"],
			followed: false,
		});
		expect(await client.customerFollow.count()).toBe(0);
		expect(await companies.setPrimaryContact("fixture-company", null)).toEqual({
			id: "fixture-company",
			primaryContactId: null,
		});
		await verifyRecycledOrderGeneration(database, client, service, actorId);
		await deals.updateSample(
			"fixture-sample",
			{ product: "Restored edit" },
			actorId,
		);
		await deals.updateOrder(
			"fixture-order",
			{ notes: "Restored edit" },
			actorId,
		);
		await deals.updatePayment(
			"fixture-payment",
			{ notes: "Restored edit" },
			actorId,
		);
		expect(
			(
				await client.sample.findUniqueOrThrow({
					where: { id: "fixture-sample" },
				})
			).product,
		).toBe("Restored edit");
		expect(
			(
				await client.salesOrder.findUniqueOrThrow({
					where: { id: "fixture-order" },
				})
			).notes,
		).toBe("Restored edit");
		expect(
			(
				await client.payment.findUniqueOrThrow({
					where: { id: "fixture-payment" },
				})
			).notes,
		).toBe("Restored edit");
		await deals.updateQuotation(
			"fixture-quotation",
			{ notes: "Restored edit" },
			actorId,
		);
		expect(
			(
				await client.quotation.findUniqueOrThrow({
					where: { id: "fixture-quotation" },
				})
			).notes,
		).toBe("Restored edit");
		expect(receipt.resultVersion).toBe(3);
		const restoredDocuments = await documents.list(actorId, {
			companyId: "fixture-company",
		});
		expect(restoredDocuments.total).toBe(1);
		expect(restoredDocuments.rows[0]).toMatchObject({
			id: "fixture-document",
			name: "fixture.txt",
			byteSize: "7",
		});
		expect(
			await documents.documentForOperation(
				actorId,
				{ companyId: "fixture-company", documentId: "fixture-document" },
				"download",
			),
		).toMatchObject({
			id: "fixture-document",
			byteSize: 7n,
			storageKey: "fixture-document-key",
		});
		const downloadRoot = await mkdtemp(join(tmpdir(), "crm-recycle-download-"));
		const previousDownloadStorage = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = downloadRoot;
		try {
			const content = Buffer.from("fixture");
			const stored = await writeCustomerDocument(downloadRoot, content, 64);
			await client.customerDocument.update({
				where: { id: "fixture-document" },
				data: {
					storageKey: stored.storageKey,
					sha256: stored.sha256,
					byteSize: BigInt(stored.byteSize),
				},
			});
			const chunks: Buffer[] = [];
			const headers = new Map<string, string>();
			const response = Object.assign(
				new Writable({
					write(chunk, _encoding, done) {
						chunks.push(Buffer.from(chunk));
						done();
					},
				}),
				{
					setHeader: (name: string, value: string) => headers.set(name, value),
				},
			);
			await downloadController.privateDownload(
				"fixture-company",
				"fixture-document",
				{ user: { id: actorId } } as never,
				response as never,
			);
			expect(Buffer.concat(chunks)).toEqual(content);
			expect(headers.get("Cache-Control")).toBe("private, no-store");
			await client.company.create({
				data: { id: "fixture-download-race", name: "Download race" },
			});
			try {
				const raceFile = await writeCustomerDocument(downloadRoot, content, 64);
				await client.customerDocument.create({
					data: {
						id: "fixture-race-document",
						companyId: "fixture-download-race",
						name: "race.txt",
						contentType: "text/plain",
						byteSize: BigInt(raceFile.byteSize),
						sha256: raceFile.sha256,
						storageKey: raceFile.storageKey,
						uploadedById: actorId,
						status: "READY",
					},
				});
				let checks = 0;
				const raceController = new CustomerDocumentController({
					documentForOperation: async (
						...args: Parameters<
							CustomerDocumentsService["documentForOperation"]
						>
					) => {
						checks++;
						const metadata = await documents.documentForOperation(...args);
						if (checks === 1)
							await service.transition(actorId, "RECYCLE", {
								companyId: "fixture-download-race",
								expectedVersion: 1,
								requestId: randomUUID(),
							});
						return metadata;
					},
				} as CustomerDocumentsService);
				const raceChunks: Buffer[] = [];
				const raceHeaders = new Map<string, string>();
				const raceResponse = Object.assign(
					new Writable({
						write(chunk, _encoding, done) {
							raceChunks.push(Buffer.from(chunk));
							done();
						},
					}),
					{
						setHeader: (name: string, value: string) =>
							raceHeaders.set(name, value),
					},
				);
				await expect(
					raceController.privateDownload(
						"fixture-download-race",
						"fixture-race-document",
						{ user: { id: actorId } } as never,
						raceResponse as never,
					),
				).rejects.toBeInstanceOf(NotFoundException);
				expect(checks).toBe(2);
				expect(raceChunks).toEqual([]);
				expect(raceHeaders.size).toBe(0);
			} finally {
				await client.customerDocument.deleteMany({
					where: { companyId: "fixture-download-race" },
				});
				await client.company.delete({ where: { id: "fixture-download-race" } });
				await client.customerRecycleReceipt.deleteMany({
					where: { companyId: "fixture-download-race" },
				});
				await client.accessAudit.deleteMany({
					where: { targetId: "fixture-download-race" },
				});
			}
		} finally {
			if (previousDownloadStorage === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousDownloadStorage;
			for (const key of await readdir(downloadRoot))
				await deleteCustomerDocumentStorage(downloadRoot, key);
			await rmdir(downloadRoot);
		}
		expect(
			await contacts.update("fixture-linked-contact", {
				firstName: "Restored contact",
			}),
		).toMatchObject({ firstName: "Restored contact" });
		expect(await service.transition(actorId, "RESTORE", restore)).toEqual(
			receipt,
		);
		expect((await service.list(actorId, {})).total).toBe(0);
		expect(await client.accessAudit.count()).toBe(2);
		await verifyCustomerRecycleHttp(actorId, service, async () => {
			await client.company.create({
				data: { id: "fixture-http-z", name: "HTTP batch fixture" },
			});
			await service.transition(actorId, "RECYCLE", {
				companyId: "fixture-company",
				requestId: randomUUID(),
				expectedVersion: 5,
			});
			await service.transition(actorId, "RECYCLE", {
				companyId: "fixture-http-z",
				requestId: randomUUID(),
				expectedVersion: 1,
			});
			return {
				items: [
					{
						companyId: "fixture-company",
						requestId: randomUUID(),
						expectedVersion: 6,
					},
					{
						companyId: "fixture-http-z",
						requestId: randomUUID(),
						expectedVersion: 2,
					},
				],
			};
		});
		expect(await client.accessAudit.count()).toBe(8);
		await client.company.create({
			data: { id: "fixture-z", name: "Second fixture" },
		});
		await service.transition(actorId, "RECYCLE", {
			companyId: "fixture-company",
			requestId: randomUUID(),
			expectedVersion: 7,
		});
		await service.transition(actorId, "RECYCLE", {
			companyId: "fixture-z",
			requestId: randomUUID(),
			expectedVersion: 1,
		});
		const batch = {
			items: [
				{
					companyId: "fixture-company",
					requestId: randomUUID(),
					expectedVersion: 8,
				},
				{ companyId: "fixture-z", requestId: randomUUID(), expectedVersion: 3 },
			],
		};
		await expect(service.restoreMany(actorId, batch)).rejects.toBeInstanceOf(
			ConflictException,
		);
		expect(await client.customerRecycleEntry.count()).toBe(2);
		expect(await client.accessAudit.count()).toBe(10);
		const secondItem = batch.items[1];
		if (!secondItem) throw new Error("Second batch fixture required");
		secondItem.expectedVersion = 2;
		const readOnlyGrants = [
			{ resource: "settings", action: "manage_recycle_bin", scope: "all" },
			{ resource: "company", action: "read", scope: "all" },
		];
		await client.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants: readOnlyGrants },
		});
		expect((await service.list(actorId, {})).total).toBe(2);
		await expect(service.restoreMany(actorId, batch)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await client.customerRecycleEntry.count()).toBe(2);
		expect(await client.accessAudit.count()).toBe(10);
		await client.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants: originalRole.grants as Prisma.InputJsonValue },
		});
		const batchReceipt = await service.restoreMany(actorId, batch);
		expect(batchReceipt.receipts).toHaveLength(2);
		expect(await client.customerRecycleEntry.count()).toBe(0);
		expect(await service.restoreMany(actorId, batch)).toEqual(batchReceipt);
		expect(await client.accessAudit.count()).toBe(12);
		await client.accessRole.update({
			where: { id: "fixture-role" },
			data: { grants: readOnlyGrants },
		});
		await expect(service.restoreMany(actorId, batch)).rejects.toBeInstanceOf(
			ForbiddenException,
		);
		expect(await client.accessAudit.count()).toBe(12);
		await client.accessMember.update({
			where: { userId: actorId },
			data: { roleIds: [], version: { increment: 1 } },
		});
		await expect(
			service.transition(actorId, "RESTORE", restore),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await client.accessAudit.count()).toBe(12);
	} finally {
		await client.$disconnect();
		await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
		const [remaining] = await db.$queryRaw<
			Array<{ count: bigint }>
		>`SELECT count(*) FROM pg_namespace WHERE nspname=${schema}`;
		expect(remaining?.count).toBe(0n);
	}
}, 60000);
