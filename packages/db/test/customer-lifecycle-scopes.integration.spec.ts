import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import { PrismaPg } from "@prisma/adapter-pg";
import { scopedDatabase } from "../src/access-database";
import type { Db } from "../src/client";
import { db } from "../src/client";
import {
	activeCustomerActivityScope,
	activeCustomerContactScope,
	activeCustomerDealScope,
	activeCustomerDocumentScope,
	activeCustomerMailThreadScope,
	activeCustomerOrderItemScope,
	activeCustomerOrderScope,
	activeCustomerPaymentScope,
	activeCustomerScheduleAttachmentScope,
	activeCustomerScheduleOccurrenceEditScope,
	activeCustomerScheduleParticipantScope,
	activeCustomerScheduleReminderScope,
	activeCustomerScheduleScope,
	activeCustomerScope,
} from "../src/customer-lifecycle-scopes";
import {
	applyCustomerRecycleTransition,
	CustomerRecycleTransitionConflict,
} from "../src/customer-recycle-transition";
import { customerTaskIsActive } from "../src/customer-task-lifecycle";
import { PrismaClient } from "../src/generated/prisma/client";

test("recycled customer scopes exclude linked data and retain standalone records", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		!isOwnedTestDatabase() &&
		(address.hostname !== "127.0.0.1" ||
			address.port !== "55441" ||
			address.pathname !== "/crm_access_control_20261006")
	)
		throw new Error("Isolated lifecycle database required");
	const schema = `customer_lifecycle_${randomUUID().replaceAll("-", "")}`;
	const migration = await readFile(
		new URL(
			"../prisma/migrations/20261012100000_customer_recycle_entries/migration.sql",
			import.meta.url,
		),
		"utf8",
	);
	const rollback = new Error("Lifecycle fixture rollback");
	const transitions = await readFile(
		new URL(
			"../prisma/migrations/20261012110000_customer_recycle_transitions/migration.sql",
			import.meta.url,
		),
		"utf8",
	);
	const isolated = new PrismaClient({
		adapter: new PrismaPg({ connectionString: address.toString() }, { schema }),
	});
	try {
		await isolated.$transaction(
			async (tx) => {
				await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
				await tx.$executeRawUnsafe(
					`SET LOCAL search_path TO "${schema}", public`,
				);
				for (const table of [
					"company",
					"contact",
					"deal",
					"activity",
					"emailThread",
					"customerDocument",
					"customerSchedule",
					"salesOrder",
					"salesOrderItem",
					"payment",
					"customerScheduleParticipant",
					"customerScheduleReminderNotice",
					"customerScheduleAttachment",
					"customerScheduleOccurrenceEdit",
					"accessAudit",
					"agentTask",
				])
					await tx.$executeRawUnsafe(
						`CREATE TABLE "${schema}"."${table}" (LIKE public."${table}" INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`,
					);
				await tx.$executeRawUnsafe(
					`ALTER TABLE "${schema}"."company" ADD PRIMARY KEY (id)`,
				);
				for (const statement of migration
					.split(";")
					.filter((value) => value.trim()))
					await tx.$executeRawUnsafe(statement);
				for (const statement of transitions
					.split(";")
					.filter((value) => value.trim()))
					await tx.$executeRawUnsafe(statement);
				const active = { id: "active-company" };
				const recycled = { id: "recycled-company" };
				for (const row of [active, recycled])
					await tx.$executeRaw`INSERT INTO "company" (id,name,"updatedAt") VALUES (${row.id},${row.id},NOW())`;
				await tx.customerRecycleEntry.create({
					data: { companyId: recycled.id, deletedById: "fixture-actor" },
				});
				const activeContact = { id: "active-contact" };
				const hiddenContact = { id: "hidden-contact" };
				const standaloneContact = { id: "standalone-contact" };
				for (const [row, companyId] of [
					[activeContact, active.id],
					[hiddenContact, recycled.id],
					[standaloneContact, null],
				] as const)
					await tx.$executeRaw`INSERT INTO "contact" (id,"firstName","companyId","updatedAt") VALUES (${row.id},${row.id},${companyId},NOW())`;
				const activeDeal = { id: "active-deal" };
				const hiddenDeal = { id: "hidden-deal" };
				for (const [row, companyId] of [
					[activeDeal, active.id],
					[hiddenDeal, recycled.id],
				] as const)
					await tx.$executeRaw`INSERT INTO "deal" (id,name,"companyId","ownerId","updatedAt") VALUES (${row.id},${row.id},${companyId},'fixture-actor',NOW())`;
				for (const [id, companyId, dealId] of [
					["active", active.id, activeDeal.id],
					["hidden", recycled.id, hiddenDeal.id],
				] as const) {
					await tx.$executeRaw`INSERT INTO "customerSchedule" (id,"companyId","createdById","requestId","inputHash",title,"startsAt","endsAt","isAllDay",timezone,"updatedAt") VALUES (${id},${companyId},'fixture-actor',${id},'fixture-hash',${id},NOW(),NOW() + INTERVAL '1 hour',false,'Asia/Shanghai',NOW())`;
					await tx.$executeRaw`INSERT INTO "salesOrder" (id,"orderNumber","companyId","dealId","totalAmount","updatedAt") VALUES (${id},${id},${companyId},${dealId},1,NOW())`;
					await tx.$executeRaw`INSERT INTO "salesOrderItem" (id,"orderId",description,quantity,"unitPrice","totalPrice") VALUES (${id},${id},${id},1,1,1)`;
					await tx.$executeRaw`INSERT INTO "payment" (id,"orderId",amount,"updatedAt") VALUES (${id},${id},1,NOW())`;
					await tx.$executeRaw`INSERT INTO "customerScheduleParticipant" ("scheduleId","userId") VALUES (${id},'fixture-actor')`;
					await tx.$executeRaw`INSERT INTO "customerScheduleReminderNotice" (id,"scheduleId","scheduleVersion","recipientId","occurrenceStartsAt","reminderAt") VALUES (${id},${id},1,'fixture-actor',NOW(),NOW())`;
					await tx.$executeRaw`INSERT INTO "customerScheduleAttachment" ("scheduleId","documentId","companyId") VALUES (${id},${id},${companyId})`;
				}
				await tx.$executeRaw`INSERT INTO "customerSchedule" (id,"companyId","createdById","requestId","inputHash",title,"startsAt","endsAt","isAllDay",timezone,"updatedAt") SELECT 'hidden-replacement',"companyId","createdById",'hidden-replacement',"inputHash",title,"startsAt","endsAt","isAllDay",timezone,"updatedAt" FROM "customerSchedule" WHERE id='hidden'`;
				await tx.$executeRaw`INSERT INTO "customerScheduleOccurrenceEdit" (id,"companyId","parentScheduleId","occurrenceIndex","replacementScheduleId","requestId","inputHash","editedById","originalStartsAt","originalEndsAt","parentVersion") VALUES ('edit',${recycled.id},'hidden',0,'hidden-replacement',${randomUUID()},${"a".repeat(64)},'fixture-actor',NOW(),NOW() + INTERVAL '1 hour',1)`;
				for (const [id, links] of [
					["standalone", {}],
					[
						"active",
						{
							companyId: active.id,
							contactId: activeContact.id,
							dealId: activeDeal.id,
						},
					],
					["direct", { companyId: recycled.id }],
					[
						"indirect-contact",
						{ companyId: active.id, contactId: hiddenContact.id },
					],
					["indirect-deal", { companyId: active.id, dealId: hiddenDeal.id }],
				] as const) {
					await tx.$executeRaw`INSERT INTO "activity" (id,type,"createdById","companyId","contactId","dealId","updatedAt") VALUES (${id},'NOTE','fixture-actor',${Reflect.get(links, "companyId") ?? null},${Reflect.get(links, "contactId") ?? null},${Reflect.get(links, "dealId") ?? null},NOW())`;
					await tx.$executeRaw`INSERT INTO "emailThread" (id,"rootMessageId","firstMessageAt","lastMessageAt","companyId","contactId","dealId","updatedAt") VALUES (${id},${id},NOW(),NOW(),${Reflect.get(links, "companyId") ?? null},${Reflect.get(links, "contactId") ?? null},${Reflect.get(links, "dealId") ?? null},NOW())`;
				}
				for (const [id, companyId] of [
					["active", active.id],
					["hidden", recycled.id],
					["standalone", null],
				] as const)
					await tx.$executeRaw`INSERT INTO "customerDocument" (id,"companyId",name,"contentType","byteSize",sha256,"storageKey","uploadedById","updatedAt") VALUES (${id},${companyId},${id},'text/plain',1,${"a".repeat(64)},${id},'fixture-actor',NOW())`;
				expect(
					(
						await tx.company.findMany({
							where: activeCustomerScope(),
							select: { id: true },
						})
					).map((row) => row.id),
				).toEqual([active.id]);
				expect(
					(
						await tx.contact.findMany({
							where: activeCustomerContactScope(),
							select: { id: true },
						})
					)
						.map((row) => row.id)
						.sort(),
				).toEqual([activeContact.id, standaloneContact.id].sort());
				expect(
					(
						await tx.deal.findMany({
							where: activeCustomerDealScope(),
							select: { id: true },
						})
					).map((row) => row.id),
				).toEqual([activeDeal.id]);
				expect(
					(
						await tx.activity.findMany({
							where: activeCustomerActivityScope(),
							select: { id: true },
						})
					)
						.map((row) => row.id)
						.sort(),
				).toEqual(["active", "standalone"]);
				expect(
					(
						await tx.emailThread.findMany({
							where: activeCustomerMailThreadScope(),
							select: { id: true },
						})
					)
						.map((row) => row.id)
						.sort(),
				).toEqual(["active", "standalone"]);
				expect(
					(
						await tx.customerDocument.findMany({
							where: activeCustomerDocumentScope(),
							select: { id: true },
						})
					)
						.map((row) => row.id)
						.sort(),
				).toEqual(["active", "standalone"]);
				expect(await tx.company.count({ where: activeCustomerScope() })).toBe(
					1,
				);
				const scoped = scopedDatabase(tx as Db, () => ({
					scopes: { Company: { id: { in: [active.id, recycled.id] } } },
					readScopes: {
						Company: activeCustomerScope(),
						Contact: activeCustomerContactScope(),
						Activity: activeCustomerActivityScope(),
						CustomerSchedule: activeCustomerScheduleScope(),
						SalesOrder: activeCustomerOrderScope(),
						SalesOrderItem: activeCustomerOrderItemScope(),
						Payment: activeCustomerPaymentScope(),
						CustomerScheduleParticipant:
							activeCustomerScheduleParticipantScope(),
						CustomerScheduleReminderNotice:
							activeCustomerScheduleReminderScope(),
						CustomerScheduleAttachment: activeCustomerScheduleAttachmentScope(),
						CustomerScheduleOccurrenceEdit:
							activeCustomerScheduleOccurrenceEditScope(),
					},
				}));
				expect(await scoped.company.count()).toBe(1);
				expect(await scoped.salesOrderItem.count()).toBe(1);
				expect(await scoped.payment.count()).toBe(1);
				expect(await scoped.customerScheduleParticipant.count()).toBe(1);
				expect(await scoped.customerScheduleReminderNotice.count()).toBe(1);
				expect(await scoped.customerScheduleAttachment.count()).toBe(1);
				expect(await scoped.customerScheduleOccurrenceEdit.count()).toBe(0);
				expect(
					await scoped.customerSchedule.findMany({ select: { id: true } }),
				).toEqual([{ id: "active" }]);
				expect(
					await scoped.salesOrder.findMany({ select: { id: true } }),
				).toEqual([{ id: "active" }]);
				expect(
					await scoped.customerSchedule.findUnique({
						where: { id: "hidden" },
						select: { id: true },
					}),
				).toBeNull();
				const nestedSchedules = scopedDatabase(tx as Db, () => ({
					scopes: {},
					readScopes: { CustomerSchedule: activeCustomerScheduleScope() },
				}));
				expect(
					await nestedSchedules.company.findMany({
						orderBy: { id: "asc" },
						select: {
							id: true,
							customerSchedules: { select: { id: true } },
							_count: { select: { customerSchedules: true } },
						},
					}),
				).toEqual([
					{
						id: active.id,
						customerSchedules: [{ id: "active" }],
						_count: { customerSchedules: 1 },
					},
					{
						id: recycled.id,
						customerSchedules: [],
						_count: { customerSchedules: 0 },
					},
				]);
				expect(
					await scoped.company.findUnique({ where: { id: recycled.id } }),
				).toBeNull();
				expect(
					await scoped.company.findMany({
						select: {
							id: true,
							activities: { select: { id: true } },
							_count: { select: { activities: true } },
						},
					}),
				).toEqual([
					{
						id: active.id,
						activities: [{ id: "active" }],
						_count: { activities: 1 },
					},
				]);
				const denied = scopedDatabase(tx as Db, () => ({
					scopes: { Company: { id: "not-authorized" } },
					readScopes: { Company: activeCustomerScope() },
				}));
				expect(await denied.company.count()).toBe(0);
				expect(
					await scoped.company.count({ where: { AND: [{ id: recycled.id }] } }),
				).toBe(0);
				const readOnly = scopedDatabase(tx as Db, () => ({
					scopes: { Company: {} },
					writeScopes: { Company: { id: "not-authorized" } },
					readScopes: { Company: activeCustomerScope() },
				}));
				expect(
					await readOnly.company.updateMany({
						where: { id: active.id },
						data: { name: "forbidden-write" },
					}),
				).toEqual({ count: 0 });
				expect(
					(
						await scoped.company.update({
							where: { id: recycled.id },
							data: { name: "recycled-write-fixture" },
							select: { id: true },
						})
					).id,
				).toBe(recycled.id);
				await tx.customerRecycleEntry.delete({
					where: { companyId: recycled.id },
				});
				expect(await scoped.customerSchedule.count()).toBe(3);
				expect(await scoped.salesOrder.count()).toBe(2);
				expect(await scoped.salesOrderItem.count()).toBe(2);
				expect(await scoped.payment.count()).toBe(2);
				expect(await scoped.customerScheduleParticipant.count()).toBe(2);
				expect(await scoped.customerScheduleReminderNotice.count()).toBe(2);
				expect(await scoped.customerScheduleAttachment.count()).toBe(2);
				expect(await scoped.customerScheduleOccurrenceEdit.count()).toBe(1);
				expect(await tx.company.count({ where: activeCustomerScope() })).toBe(
					2,
				);
				expect(
					await tx.contact.count({ where: activeCustomerContactScope() }),
				).toBe(3);
				expect(
					await tx.activity.count({ where: activeCustomerActivityScope() }),
				).toBe(5);
				expect(
					await tx.emailThread.count({
						where: activeCustomerMailThreadScope(),
					}),
				).toBe(5);
				expect(
					await tx.customerDocument.count({
						where: activeCustomerDocumentScope(),
					}),
				).toBe(3);
				await tx.agentTask.createMany({
					data: [
						{
							id: "task-direct",
							companyId: recycled.id,
							kind: "fixture",
							reason: "fixture",
							dueAt: new Date(),
						},
						{
							id: "task-contact",
							contactId: hiddenContact.id,
							kind: "fixture",
							reason: "fixture",
							dueAt: new Date(),
						},
						{
							id: "task-deal",
							dealId: hiddenDeal.id,
							kind: "fixture",
							reason: "fixture",
							dueAt: new Date(),
						},
						{
							id: "task-mail",
							emailThreadId: "direct",
							kind: "fixture",
							reason: "fixture",
							dueAt: new Date(),
							leasedUntil: new Date(Date.now() + 60000),
						},
						{
							id: "task-unrelated",
							companyId: active.id,
							kind: "fixture",
							reason: "fixture",
							dueAt: new Date(),
						},
						{
							id: "task-completed",
							companyId: recycled.id,
							kind: "fixture",
							reason: "fixture",
							dueAt: new Date(),
							finishedAt: new Date(),
							outcome: "Fixture completed",
						},
					],
				});
				const recycle = {
					actorId: "fixture-actor",
					companyId: recycled.id,
					requestId: randomUUID(),
					operation: "RECYCLE" as const,
					expectedVersion: 1,
				};
				let permissionsChecked = 0;
				const authorize = async () => {
					permissionsChecked++;
				};
				const recycledReceipt = await applyCustomerRecycleTransition(
					tx,
					recycle,
					authorize,
				);
				expect(recycledReceipt.resultVersion).toBe(2);
				expect(await customerTaskIsActive(tx, { companyId: recycled.id })).toBe(
					false,
				);
				expect(
					await customerTaskIsActive(tx, { contactId: hiddenContact.id }),
				).toBe(false);
				expect(await customerTaskIsActive(tx, { dealId: hiddenDeal.id })).toBe(
					false,
				);
				expect(await customerTaskIsActive(tx, { companyId: active.id })).toBe(
					true,
				);
				expect(
					await tx.agentTask.count({
						where: {
							outcome: "Cancelled: customer recycled.",
							finishedAt: { not: null },
						},
					}),
				).toBe(4);
				expect(
					await tx.agentTask.findUnique({
						where: { id: "task-unrelated" },
						select: { finishedAt: true },
					}),
				).toEqual({ finishedAt: null });
				expect(
					await tx.agentTask.findUnique({
						where: { id: "task-completed" },
						select: { outcome: true },
					}),
				).toEqual({ outcome: "Fixture completed" });
				expect(await scoped.company.count()).toBe(1);
				expect(
					await applyCustomerRecycleTransition(tx, recycle, authorize),
				).toEqual(recycledReceipt);
				expect(permissionsChecked).toBe(2);
				expect(await tx.accessAudit.count()).toBe(1);
				const deniedReplay = new Error("Fixture authorization revoked");
				let replayError: unknown;
				try {
					await applyCustomerRecycleTransition(tx, recycle, async () => {
						throw deniedReplay;
					});
				} catch (error) {
					replayError = error;
				}
				expect(replayError).toBe(deniedReplay);
				let conflict: unknown;
				try {
					await applyCustomerRecycleTransition(
						tx,
						{ ...recycle, requestId: randomUUID() },
						authorize,
					);
				} catch (error) {
					conflict = error;
				}
				expect(conflict).toBeInstanceOf(CustomerRecycleTransitionConflict);
				const restore = {
					...recycle,
					requestId: randomUUID(),
					operation: "RESTORE" as const,
					expectedVersion: 2,
				};
				expect(
					(await applyCustomerRecycleTransition(tx, restore, authorize))
						.resultVersion,
				).toBe(3);
				expect(await scoped.company.count()).toBe(2);
				expect(await tx.customerRecycleReceipt.count()).toBe(2);
				expect(await tx.accessAudit.count()).toBe(2);
				expect(
					(await applyCustomerRecycleTransition(tx, recycle, authorize))
						.resultVersion,
				).toBe(2);
				expect(await tx.accessAudit.count()).toBe(2);
				let reusedRequest: unknown;
				try {
					await applyCustomerRecycleTransition(
						tx,
						{ ...recycle, operation: "RESTORE", expectedVersion: 3 },
						authorize,
					);
				} catch (error) {
					reusedRequest = error;
				}
				expect(reusedRequest).toBeInstanceOf(CustomerRecycleTransitionConflict);
				const nextCycle = {
					...recycle,
					requestId: randomUUID(),
					expectedVersion: 3,
				};
				expect(
					(await applyCustomerRecycleTransition(tx, nextCycle, authorize))
						.resultVersion,
				).toBe(4);
				expect(
					await tx.customerRecycleState.findUnique({
						where: { companyId: recycled.id },
						select: { version: true },
					}),
				).toEqual({ version: 4 });
				expect(
					await tx.customerRecycleEntry.findUnique({
						where: { companyId: recycled.id },
						select: { version: true },
					}),
				).toEqual({ version: 4 });
				expect(
					(await applyCustomerRecycleTransition(tx, recycle, authorize))
						.resultVersion,
				).toBe(2);
				expect(await tx.accessAudit.count()).toBe(3);
				throw rollback;
			},
			{ timeout: 15000 },
		);
	} catch (error) {
		if (error !== rollback) throw error;
	} finally {
		expect(
			await db.$queryRaw<
				Array<{ count: bigint }>
			>`SELECT count(*) FROM pg_namespace WHERE nspname=${schema}`,
		).toEqual([{ count: 0n }]);
		await db.$disconnect();
		await isolated.$disconnect();
	}
});
