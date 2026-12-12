import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { access, mkdtemp, readdir, rmdir } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { auth } from "@crm/auth";
import { type Db, db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { parseGrants } from "@crm/db/access-policy";
import { recordActionAllowed } from "@crm/db/access-runtime";
import { resolveAutomatedCustomerCapacity } from "@crm/db/customer-capacity";
import {
	downloadableMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { INestApplication } from "@nestjs/common";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import {
	AuthModule as BetterAuthModule,
	type UserSession,
} from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import ExcelJS from "exceljs";
import type { Request, Response } from "express";
import JSZip from "jszip";
import { TRPCModule } from "nestjs-trpc";
import { Open } from "unzipper";
import { z } from "zod";
import { fileMailThread } from "../../agent/agent/lib/mail-intake";
import { AccessService } from "../src/access/access.service";
import { currentAccess } from "../src/access/access-context";
import { ActivitiesService } from "../src/activities/activities.service";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { CompaniesRouter } from "../src/companies/companies.router";
import { CompaniesService } from "../src/companies/companies.service";
import { CompanyDirectoryService } from "../src/companies/company-directory.service";
import { CustomerBulkFieldsService } from "../src/companies/customer-bulk-fields.service";
import { CustomerBulkFollowUpService } from "../src/companies/customer-bulk-follow-up.service";
import { CustomerCapacityService } from "../src/companies/customer-capacity.service";
import { CustomerDocumentController } from "../src/companies/customer-document.controller";
import { CustomerDocumentMailArchiveController } from "../src/companies/customer-document-mail-archive.controller";
import { CustomerDocumentMailArchiveService } from "../src/companies/customer-document-mail-archive.service";
import {
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
} from "../src/companies/customer-document-storage";
import { CustomerDocumentUploadController } from "../src/companies/customer-document-upload.controller";
import { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";
import { CustomerGroupsService } from "../src/companies/customer-groups.service";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { CustomerOwnerTargetsService } from "../src/companies/customer-owner-targets.service";
import { CustomerOwnerTransferService } from "../src/companies/customer-owner-transfer.service";
import { CustomerOwnershipRouter } from "../src/companies/customer-ownership.router";
import { CustomerPoolRouter } from "../src/companies/customer-pool.router";
import { customerPoolClaimCount } from "../src/companies/customer-pool-claim-count";
import { customerPoolDealVisibility } from "../src/companies/customer-pool-deal-visibility";
import { customerPoolNotificationCandidates } from "../src/companies/customer-pool-notification-candidates";
import {
	deliverCustomerPoolNotification,
	recoverCustomerPoolNotificationDelivery,
} from "../src/companies/customer-pool-notification-delivery";
import {
	enqueueCustomerPoolNotifications,
	reconcileCustomerPoolNotification,
} from "../src/companies/customer-pool-notification-queue";
import { CustomerPoolNotificationRunnerService } from "../src/companies/customer-pool-notification-runner.service";
import { CustomerPoolRuleRunnerService } from "../src/companies/customer-pool-rule-runner.service";
import { CustomerPoolTransitionsService } from "../src/companies/customer-pool-transitions.service";
import { CustomerResourceSharingRouter } from "../src/companies/customer-resource-sharing.router";
import { CustomerResourceSharingService } from "../src/companies/customer-resource-sharing.service";
import { customerScheduleDueReminders } from "../src/companies/customer-schedule-due-reminders";
import { CustomerScheduleNoticesService } from "../src/companies/customer-schedule-notices.service";
import { CustomerScheduleReminderGenerationService } from "../src/companies/customer-schedule-reminder-generation.service";
import { CustomerSchedulesService } from "../src/companies/customer-schedules.service";
import { ContactsService } from "../src/contacts/contacts.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { DATABASE } from "../src/database/database.constants";
import { DealsService } from "../src/deals/deals.service";
import { SalesOrderDocumentGenerationController } from "../src/deals/sales-order-document-generation.controller";
import { SalesOrderDocumentGenerationService } from "../src/deals/sales-order-document-generation.service";
import { SalesOrderDocumentTemplatesController } from "../src/deals/sales-order-document-templates.controller";
import { SalesOrderDocumentTemplatesService } from "../src/deals/sales-order-document-templates.service";
import { GoogleMatchService } from "../src/google/google-match.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";
import { MailOwnerTransferService } from "../src/mail/mail-owner-transfer.service";
import { ShipmentsService } from "../src/shipments/shipments.service";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";
import { MailSubmissionError } from "../src/zoho/mail-submission";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();
const namespace = `pool-release-${randomUUID()}`;
const actor = `${namespace}-actor`;
const roleId = `${namespace}-role`;
const companyIds: string[] = [];
const ruleIds: string[] = [];
const groupIds: string[] = [];
const service = new CustomerPoolTransitionsService(db);
const grants = [
	{ resource: "company", action: "read", scope: "own" },
	{ resource: "company", action: "release", scope: "own" },
];
let organizationCreated = false;
let previousPolicy: { enabled: boolean; version: number } | null = null;
let settingsCreated = false;
let reasonId = "";

beforeAll(async () => {
	expect(
		await db.customerPoolSettings.findUnique({ where: { id: WORKSPACE_ID } }),
	).toBeNull();
	previousPolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	organizationCreated = !(await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	}));
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: namespace,
			slug: namespace,
			createdAt: new Date(),
		},
		update: {},
	});
	await db.user.create({
		data: { id: actor, name: namespace, email: `${actor}@example.test` },
	});
	await db.member.create({
		data: {
			id: `${actor}-member`,
			userId: actor,
			organizationId: WORKSPACE_ID,
			role: "member",
			createdAt: new Date(),
		},
	});
	await db.accessRole.create({ data: { id: roleId, name: roleId, grants } });
	await db.accessMember.create({ data: { userId: actor, roleIds: [roleId] } });
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	await db.customerPoolSettings.create({
		data: {
			id: WORKSPACE_ID,
			cooldownEnabled: false,
			showHistoricalDealsAfterClaim: false,
			showContactsInPool: true,
			releaseReasonRequired: true,
			hideDisabledWhitelistMembers: false,
			timezone: "Asia/Shanghai",
		},
	});
	settingsCreated = true;
	reasonId = (
		await db.customerPoolReason.create({
			data: { name: namespace.slice(0, 50) },
		})
	).id;
});

afterAll(async () => {
	await db.customerPoolRuleRun.deleteMany({
		where: { ruleId: { in: ruleIds } },
	});
	await db.customerPoolRule.deleteMany({ where: { id: { in: ruleIds } } });
	await db.customerPoolEvent.deleteMany({
		where: { companyId: { in: companyIds } },
	});
	await db.accessAudit.deleteMany({ where: { actorId: actor } });
	await db.company.deleteMany({ where: { id: { in: companyIds } } });
	await db.customerGroup.deleteMany({ where: { id: { in: groupIds } } });
	if (reasonId)
		await db.customerPoolReason.deleteMany({ where: { id: reasonId } });
	if (settingsCreated)
		await db.customerPoolSettings.deleteMany({ where: { id: WORKSPACE_ID } });
	await db.accessMember.deleteMany({ where: { userId: actor } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
	await db.user.deleteMany({ where: { id: actor } });
	if (previousPolicy)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: previousPolicy,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (organizationCreated)
		await db.organization.deleteMany({
			where: { id: WORKSPACE_ID, slug: namespace },
		});
	expect(await db.company.count({ where: { id: { in: companyIds } } })).toBe(0);
	expect(
		await db.customerPoolEvent.count({
			where: { companyId: { in: companyIds } },
		}),
	).toBe(0);
	expect(
		await db.customerPoolClaimLimit.count({ where: { userId: actor } }),
	).toBe(0);
	expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(0);
	expect(await db.user.count({ where: { id: actor } })).toBe(0);
	expect(await db.accessRole.count({ where: { id: roleId } })).toBe(0);
	const restoredPolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	});
	expect(restoredPolicy).toEqual(previousPolicy);
	await db.$disconnect();
});

async function company() {
	const row = await db.company.create({
		data: { name: namespace, ownerId: actor },
	});
	companyIds.push(row.id);
	return row;
}

describe("customer pool release SQL lifecycle", () => {
	test("customer mail sharing exposes only the granted customer's messages and revokes immediately", async () => {
		const recipient = `${namespace}-mail-recipient`;
		const rows = [await company(), await company()];
		const threads: string[] = [];
		try {
			await db.user.create({
				data: {
					id: recipient,
					name: recipient,
					email: `${recipient}@example.test`,
				},
			});
			await db.member.create({
				data: {
					id: `${recipient}-member`,
					userId: recipient,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
			for (const [index, row] of rows.entries()) {
				const at = new Date();
				const thread = await db.emailThread.create({
					data: {
						rootMessageId: `${namespace}-resource-${index}`,
						companyId: row.id,
						firstMessageAt: at,
						lastMessageAt: at,
						messages: {
							create: {
								rfcMessageId: `${namespace}-resource-message-${index}`,
								syncedByUserId: actor,
								direction: "INBOUND",
								fromEmail: "buyer@example.test",
								recipients: [],
								sentAt: at,
							},
						},
					},
				});
				threads.push(thread.id);
			}
			const count = () =>
				db.emailMessage.count({
					where: {
						AND: [
							{ threadId: { in: threads } },
							readableMailMessages(recipient),
						],
					},
				});
			expect(await count()).toBe(0);
			await db.customerResourceShare.create({
				data: {
					companyId: rows[0]!.id,
					recipientId: recipient,
					kind: "ORDERS",
					grantedById: actor,
				},
			});
			expect(await count()).toBe(0);
			const share = await db.customerResourceShare.create({
				data: {
					companyId: rows[0]!.id,
					recipientId: recipient,
					kind: "MAIL",
					grantedById: actor,
				},
			});
			expect(await count()).toBe(1);
			await db.accessRole.create({
				data: {
					id: `${recipient}-role`,
					name: `${recipient}-role`,
					grants: [
						{ resource: "mail", action: "read", scope: "own" },
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "followup", action: "read", scope: "own" },
					],
				},
			});
			await db.accessMember.create({
				data: { userId: recipient, roleIds: [`${recipient}-role`] },
			});
			const context = await new AccessService(db).requestContext(
				recipient,
				"google.mail",
				false,
			);
			const scoped = scopedDatabase(db, () => context ?? undefined);
			expect(
				await scoped.emailMessage.count({
					where: { threadId: { in: threads } },
				}),
			).toBe(1);
			for (const [index, row] of rows.entries()) {
				await db.calendarEvent.create({
					data: {
						iCalUid: `${namespace}-shared-calendar-${index}`,
						originalStartTime: new Date(),
						startsAt: new Date(),
						endsAt: new Date(),
						status: "confirmed",
						companyId: row.id,
						syncedByUserId: actor,
						attendees: { create: { email: `attendee-${index}@example.test` } },
						activity: {
							create: {
								type: "MEETING",
								createdById: actor,
								companyId: row.id,
								subject: `shared-calendar-${index}`,
							},
						},
					},
				});
			}
			const calendarWhere = {
				iCalUid: { startsWith: `${namespace}-shared-calendar-` },
			};
			expect(await scoped.calendarEvent.count({ where: calendarWhere })).toBe(
				0,
			);
			const timeline = new ActivitiesService(
				scoped,
				new ActivityStampService(scoped),
			);
			const timelineInput = {
				companyId: rows[0]!.id,
				filter: "meetings" as const,
				limit: 30,
			};
			expect(
				(await timeline.timeline(timelineInput, recipient)).entries,
			).toHaveLength(0);
			const calendarShare = await db.customerResourceShare.create({
				data: {
					companyId: rows[0]!.id,
					recipientId: recipient,
					kind: "CALENDAR",
					grantedById: actor,
				},
			});
			expect(await scoped.calendarEvent.count({ where: calendarWhere })).toBe(
				1,
			);
			const entries = (await timeline.timeline(timelineInput, recipient))
				.entries;
			expect(entries).toHaveLength(1);
			expect(entries[0]!.calendarEvent).not.toBeNull();
			expect(
				(await timeline.timelineCounts({ companyId: rows[0]!.id }, recipient))
					.meetings,
			).toBe(1);
			expect(
				(
					await timeline.timeline(
						{ ...timelineInput, companyId: rows[1]!.id },
						recipient,
					)
				).entries,
			).toHaveLength(0);
			expect(
				(
					await scoped.activity.deleteMany({
						where: { companyId: rows[0]!.id, calendarEventId: { not: null } },
					})
				).count,
			).toBe(0);
			expect(
				await scoped.calendarAttendee.count({
					where: { event: { is: calendarWhere } },
				}),
			).toBe(1);
			expect(
				(
					await scoped.calendarEvent.updateMany({
						where: calendarWhere,
						data: { title: "unauthorized" },
					})
				).count,
			).toBe(0);
			expect(
				(
					await scoped.calendarAttendee.deleteMany({
						where: { event: { is: calendarWhere } },
					})
				).count,
			).toBe(0);
			const revokeService = new CustomerResourceSharingService(db);
			const revokeInput = {
				shareId: calendarShare.id,
				companyId: rows[0]!.id,
				recipientId: recipient,
				kind: "CALENDAR" as const,
				version: calendarShare.version,
			};
			await expect(revokeService.revoke(actor, revokeInput)).rejects.toThrow();
			await expect(
				revokeService.list(actor, { companyId: rows[0]!.id }),
			).rejects.toThrow();
			await expect(
				new CustomerOwnerTargetsService(db).list(actor, { q: namespace }),
			).rejects.toThrow();
			expect(
				(
					await new AccessService(db).recordPermissions(
						actor,
						"company",
						rows[0]!.id,
					)
				).share,
			).toBe(false);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "company", action: "share", scope: "own" },
					],
				},
			});
			const listed = await revokeService.list(actor, {
				companyId: rows[0]!.id,
			});
			expect(
				(
					await new AccessService(db).recordPermissions(
						actor,
						"company",
						rows[0]!.id,
					)
				).share,
			).toBe(true);
			expect(
				(
					await new AccessService(db).recordPermissions(
						recipient,
						"company",
						rows[0]!.id,
					)
				).share,
			).toBe(false);
			expect(listed.map((entry) => entry.id)).toContain(calendarShare.id);
			expect(listed.every((entry) => entry.companyId === rows[0]!.id)).toBe(
				true,
			);
			expect(
				(
					await new AccessService(db).requestContext(
						actor,
						"customerSharing.revoke",
						true,
					)
				)?.action,
			).toBe("share");
			await expect(
				revokeService.revoke(actor, { ...revokeInput, version: 2 }),
			).rejects.toThrow("已变化");
			expect(await revokeService.revoke(actor, revokeInput)).toEqual({
				revoked: true,
			});
			expect(
				await db.accessAudit.count({
					where: {
						actorId: actor,
						action: "customer.resource_share.revoke",
						targetId: calendarShare.id,
					},
				}),
			).toBe(1);
			await expect(revokeService.revoke(actor, revokeInput)).rejects.toThrow(
				"已变化",
			);
			const replacement = await db.customerResourceShare.create({
				data: {
					companyId: rows[0]!.id,
					recipientId: recipient,
					kind: "CALENDAR",
					grantedById: actor,
				},
			});
			await expect(revokeService.revoke(actor, revokeInput)).rejects.toThrow(
				"已变化",
			);
			expect(await scoped.calendarEvent.count({ where: calendarWhere })).toBe(
				1,
			);
			await revokeService.revoke(actor, {
				...revokeInput,
				shareId: replacement.id,
				version: replacement.version,
			});
			expect(await scoped.calendarEvent.count({ where: calendarWhere })).toBe(
				0,
			);
			expect(
				(await timeline.timeline(timelineInput, recipient)).entries,
			).toHaveLength(0);
			expect(
				(await timeline.timelineCounts({ companyId: rows[0]!.id }, recipient))
					.meetings,
			).toBe(0);
			expect(
				await scoped.calendarAttendee.count({
					where: { event: { is: calendarWhere } },
				}),
			).toBe(0);
			await db.accessRole.update({
				where: { id: `${recipient}-role` },
				data: {
					grants: [
						{ resource: "mail", action: "read", scope: "own" },
						{ resource: "company", action: "read", scope: "own" },
					],
				},
			});
			const orderContext = await new AccessService(db).requestContext(
				recipient,
				"deals.orders",
				false,
			);
			const orderDb = scopedDatabase(db, () => orderContext ?? undefined);
			const deals = [];
			for (const [index, row] of rows.entries()) {
				deals.push(
					await db.deal.create({
						data: {
							name: `${namespace}-shared-order-${index}`,
							companyId: row.id,
							ownerId: actor,
							salesOrders: {
								create: {
									orderNumber: `${namespace}-shared-order-${index}`,
									totalAmount: 10,
									items: {
										create: {
											description: "isolated item",
											quantity: 1,
											unitPrice: 10,
											totalPrice: 10,
										},
									},
									payments: { create: { amount: 10 } },
								},
							},
						},
					}),
				);
			}
			const orderWhere = {
				orderNumber: { startsWith: `${namespace}-shared-order-` },
			};
			expect(await orderDb.salesOrder.count({ where: orderWhere })).toBe(1);
			const orderService = new DealsService(
				orderDb,
				new ActivityStampService(orderDb),
				new AgentTriggerService(orderDb),
			);
			const sharedOrders = await orderService.orders(deals[0]!.id);
			expect(sharedOrders).toHaveLength(1);
			expect(sharedOrders[0]!.items).toHaveLength(1);
			expect(sharedOrders[0]!.payments).toHaveLength(1);
			expect(await orderService.orders(deals[1]!.id)).toHaveLength(0);
			expect(
				await orderDb.salesOrderItem.count({
					where: { order: { is: orderWhere } },
				}),
			).toBe(1);
			expect(
				await orderDb.payment.count({ where: { order: { is: orderWhere } } }),
			).toBe(1);
			expect(
				(
					await orderDb.salesOrder.updateMany({
						where: orderWhere,
						data: { notes: "unauthorized" },
					})
				).count,
			).toBe(0);
			expect(
				(
					await orderDb.salesOrderItem.deleteMany({
						where: { order: { is: orderWhere } },
					})
				).count,
			).toBe(0);
			expect(
				(
					await orderDb.payment.updateMany({
						where: { order: { is: orderWhere } },
						data: { amount: 0 },
					})
				).count,
			).toBe(0);
			await db.customerResourceShare.deleteMany({
				where: {
					companyId: rows[0]!.id,
					recipientId: recipient,
					kind: "ORDERS",
				},
			});
			expect(await orderDb.salesOrder.count({ where: orderWhere })).toBe(0);
			expect(await orderService.orders(deals[0]!.id)).toHaveLength(0);
			expect(
				await db.emailMessage.count({
					where: {
						AND: [
							{ threadId: { in: threads } },
							downloadableMailMessages(recipient, []),
						],
					},
				}),
			).toBe(0);
			await db.user.update({
				where: { id: recipient },
				data: { disabledAt: new Date() },
			});
			expect(await count()).toBe(0);
			await db.user.update({
				where: { id: recipient },
				data: { disabledAt: null },
			});
			await db.customerResourceShare.delete({ where: { id: share.id } });
			expect(await count()).toBe(0);
			expect(
				await scoped.emailMessage.count({
					where: { threadId: { in: threads } },
				}),
			).toBe(0);
			await db.emailMessage.updateMany({
				where: { threadId: threads[0] },
				data: { syncedByUserId: recipient },
			});
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "company", action: "assign", scope: "all" },
						{ resource: "company", action: "share", scope: "all" },
					],
				},
			});
			await expect(
				new CustomerOwnerTransferService(db).apply(actor, {
					requestId: randomUUID(),
					mode: "TRANSFER",
					targetUserId: recipient,
					companies: [
						{
							id: rows[0]!.id,
							ownerId: actor,
							updatedAt: rows[0]!.updatedAt.toISOString(),
						},
					],
					sharing: { orders: false, mail: true, calendar: false },
				}),
			).rejects.toThrow("全部邮件");
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: rows[0]!.id } }))
					.ownerId,
			).toBe(actor);
			await db.emailMessage.updateMany({
				where: { threadId: threads[0] },
				data: { syncedByUserId: actor },
			});
			const requestId = randomUUID();
			const request = {
				requestId,
				mode: "TRANSFER" as const,
				targetUserId: recipient,
				companies: [
					{
						id: rows[0]!.id,
						ownerId: actor,
						updatedAt: rows[0]!.updatedAt.toISOString(),
					},
				],
				sharing: { orders: true, mail: true, calendar: true },
			};
			const transfer = new CustomerOwnerTransferService(db);
			expect(
				await transfer.prepare(actor, { companyIds: [rows[0]!.id] }),
			).toEqual(request.companies);
			await expect(
				transfer.prepare(actor, { companyIds: [rows[0]!.id, randomUUID()] }),
			).rejects.toThrow("所选客户");
			const targets = new CustomerOwnerTargetsService(db);
			const targetPage = await targets.list(actor, {
				q: namespace,
				pageSize: 1,
			});
			expect(targetPage.total).toBe(2);
			expect(targetPage.rows).toHaveLength(1);
			expect(
				(await targets.list(actor, { q: namespace, page: 2, pageSize: 1 }))
					.rows,
			).toHaveLength(1);
			await db.user.update({
				where: { id: recipient },
				data: { disabledAt: new Date() },
			});
			expect(
				(await targets.list(actor, { q: namespace })).rows.map(
					(member) => member.id,
				),
			).toEqual([actor]);
			const rootTeam = `${namespace}-target-root`;
			const childTeam = `${namespace}-target-child`;
			const targetRole = await db.accessRole.findUniqueOrThrow({
				where: { id: roleId },
				select: { grants: true },
			});
			await db.user.update({
				where: { id: recipient },
				data: { disabledAt: null },
			});
			try {
				await db.accessTeam.create({ data: { id: rootTeam, name: rootTeam } });
				await db.accessTeam.create({
					data: { id: childTeam, name: childTeam, parentId: rootTeam },
				});
				await db.accessMember.update({
					where: { userId: actor },
					data: { teamIds: [rootTeam], managedTeamIds: [rootTeam] },
				});
				await db.accessMember.update({
					where: { userId: recipient },
					data: { teamIds: [childTeam] },
				});
				for (const scope of [
					"team",
					"department",
					"department_tree",
					"managed_department_tree",
				] as const) {
					await db.accessRole.update({
						where: { id: roleId },
						data: {
							grants: [{ resource: "company", action: "assign", scope }],
						},
					});
					const result = await targets.list(actor, { q: namespace });
					expect(result.rows.map((member) => member.id).sort()).toEqual(
						(scope === "team" || scope === "department"
							? [actor]
							: [actor, recipient]
						).sort(),
					);
				}
				await db.accessMember.update({
					where: { userId: recipient },
					data: { teamIds: [rootTeam] },
				});
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [{ resource: "company", action: "assign", scope: "team" }],
					},
				});
				expect((await targets.list(actor, { q: namespace })).total).toBe(2);
			} finally {
				await db.accessMember.update({
					where: { userId: actor },
					data: { teamIds: [], managedTeamIds: [] },
				});
				await db.accessMember.update({
					where: { userId: recipient },
					data: { teamIds: [] },
				});
				await db.accessTeam.deleteMany({ where: { id: childTeam } });
				await db.accessTeam.deleteMany({ where: { id: rootTeam } });
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: parseGrants(targetRole.grants) },
				});
			}
			await db.user.update({
				where: { id: recipient },
				data: { disabledAt: null },
			});
			const orderRestrictedDb = scopedDatabase(db, () => ({
				scopes: { SalesOrder: { id: { in: [] } } },
			}));
			await expect(
				new CustomerOwnerTransferService(orderRestrictedDb).apply(
					actor,
					request,
				),
			).rejects.toThrow("全部订单");
			await db.calendarEvent.updateMany({
				where: { companyId: rows[0]!.id },
				data: { syncedByUserId: recipient },
			});
			await expect(transfer.apply(actor, request)).rejects.toThrow("全部日程");
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: rows[0]!.id } }))
					.ownerId,
			).toBe(actor);
			expect(
				await db.customerOwnerTransferReceipt.count({
					where: { actorId: actor, requestId },
				}),
			).toBe(0);
			await db.calendarEvent.updateMany({
				where: { companyId: rows[0]!.id },
				data: { syncedByUserId: actor },
			});
			const result = await transfer.apply(actor, request);
			expect(result.updated).toBe(1);
			expect(
				await db.customerResourceShare.count({
					where: { companyId: rows[0]!.id, recipientId: recipient },
				}),
			).toBe(3);
			expect(await count()).toBe(1);
			expect(await transfer.apply(actor, request)).toEqual(result);
			expect(
				await db.customerResourceShare.count({
					where: {
						companyId: rows[0]!.id,
						recipientId: recipient,
						kind: "MAIL",
					},
				}),
			).toBe(1);
			expect(
				(
					await db.customerResourceShare.findFirstOrThrow({
						where: {
							companyId: rows[0]!.id,
							recipientId: recipient,
							kind: "MAIL",
						},
					})
				).version,
			).toBe(1);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [{ resource: "company", action: "assign", scope: "own" }],
				},
			});
			expect(
				(await targets.list(actor, { q: namespace })).rows.map(
					(member) => member.id,
				),
			).toEqual([actor]);
		} finally {
			await db.customerOwnerTransferReceipt.deleteMany({
				where: { actorId: actor },
			});
			await db.calendarEvent.deleteMany({
				where: { iCalUid: { startsWith: `${namespace}-shared-calendar-` } },
			});
			await db.emailThread.deleteMany({ where: { id: { in: threads } } });
			await db.company.deleteMany({
				where: { id: { in: rows.map((row) => row.id) } },
			});
			await db.member.deleteMany({ where: { userId: recipient } });
			await db.accessMember.deleteMany({ where: { userId: recipient } });
			await db.accessRole.deleteMany({ where: { id: `${recipient}-role` } });
			await db.user.deleteMany({ where: { id: recipient } });
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("ownership transfer rejects the whole batch at capacity and replays one committed receipt", async () => {
		const target = `${namespace}-transfer-target`;
		const rows = [await company(), await company()];
		const transfer = new CustomerOwnerTransferService(db);
		try {
			await db.user.create({
				data: { id: target, name: target, email: `${target}@example.test` },
			});
			await db.member.create({
				data: {
					id: `${target}-member`,
					userId: target,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "company", action: "assign", scope: "all" },
					],
				},
			});
			await db.customerCapacityLimit.create({
				data: { userId: target, quantity: 1 },
			});
			const input = {
				requestId: randomUUID(),
				mode: "TRANSFER" as const,
				targetUserId: target,
				companies: rows.map((row) => ({
					id: row.id,
					ownerId: row.ownerId,
					updatedAt: row.updatedAt.toISOString(),
				})),
				sharing: { orders: false, mail: false, calendar: false },
			};
			await expect(transfer.apply(actor, input)).rejects.toThrow(
				"客户持有上限",
			);
			expect(
				await db.company.count({
					where: { id: { in: rows.map((row) => row.id) }, ownerId: actor },
				}),
			).toBe(2);
			expect(
				await db.customerOwnerTransferReceipt.count({
					where: { actorId: actor },
				}),
			).toBe(0);
			await db.customerCapacityLimit.update({
				where: { userId: target },
				data: { quantity: 2 },
			});
			const result = await transfer.apply(actor, input);
			expect(result.updated).toBe(2);
			expect(await transfer.apply(actor, input)).toEqual(result);
			expect(
				await db.customerHistoryEvent.count({
					where: { companyId: { in: rows.map((row) => row.id) } },
				}),
			).toBe(2);
			await expect(
				transfer.apply(actor, { ...input, mode: "REASSIGN" }),
			).rejects.toThrow("权限");
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [{ resource: "company", action: "read", scope: "all" }],
				},
			});
			await expect(transfer.apply(actor, input)).rejects.toThrow("权限");
		} finally {
			await db.customerOwnerTransferReceipt.deleteMany({
				where: { actorId: actor },
			});
			await db.accessAudit.deleteMany({
				where: { actorId: actor, action: "customer.owner.transfer" },
			});
			await db.company.deleteMany({
				where: { id: { in: rows.map((row) => row.id) } },
			});
			await db.member.deleteMany({ where: { userId: target } });
			await db.user.deleteMany({ where: { id: target } });
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("automated mail assigns a different zero-capacity member and replays the original result", async () => {
		const fallback = `${namespace}-fallback`;
		const capacity = new CustomerCapacityService(db);
		const at = new Date();
		let threadId: string | null = null;
		let companyId: string | null = null;
		try {
			await db.user.create({
				data: {
					id: fallback,
					name: fallback,
					email: `${fallback}@example.test`,
				},
			});
			await db.member.create({
				data: {
					id: `${fallback}-member`,
					userId: fallback,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: at,
				},
			});
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						{ resource: "settings", action: "read", scope: "all" },
						{ resource: "settings", action: "manage", scope: "all" },
					],
				},
			});
			await capacity.saveLimits(actor, {
				members: [
					{ userId: actor, version: null },
					{ userId: fallback, version: null },
				],
				quantity: 0,
			});
			await capacity.saveSettings(actor, {
				version: null,
				overflow: "ASSIGN_USER",
				fallbackUserId: fallback,
			});
			const thread = await db.emailThread.create({
				data: {
					rootMessageId: `${namespace}-assigned-mail`,
					firstMessageAt: at,
					lastMessageAt: at,
					messages: {
						create: {
							rfcMessageId: `${namespace}-assigned-message`,
							syncedByUserId: actor,
							direction: "INBOUND",
							fromEmail: `buyer@${namespace}.com`,
							recipients: [],
							sentAt: at,
						},
					},
				},
			});
			threadId = thread.id;
			const input = {
				threadId: thread.id,
				category: "INQUIRY" as const,
				evidence: "Isolated assigned intake",
				newCustomer: {
					name: `${namespace}-assigned-agent`,
					domain: `${namespace}.com`,
					email: `buyer@${namespace}.com`,
				},
			};
			const result = await fileMailThread(input, actor, true, db, true);
			expect(result.filed).toBe(true);
			if (!result.filed) throw new Error("Expected isolated assigned customer");
			companyId = result.companyId;
			const created = await db.company.findUniqueOrThrow({
				where: { id: companyId! },
			});
			expect(created.ownerId).toBe(fallback);
			expect(created.poolState).toBe("PRIVATE");
			expect(
				await db.customerFollower.findMany({
					where: { companyId: created.id },
					select: { userId: true, grantedById: true },
				}),
			).toEqual([{ userId: fallback, grantedById: actor }]);
			expect(
				(
					await db.contact.findUniqueOrThrow({
						where: { id: result.contactId! },
					})
				).ownerId,
			).toBe(fallback);
			expect(await fileMailThread(input, actor, true, db, true)).toEqual(
				result,
			);
			expect(await db.company.count({ where: { ownerId: fallback } })).toBe(1);
			expect(
				await db.customerFollower.count({ where: { companyId: created.id } }),
			).toBe(1);
			expect(
				await db.accessAudit.count({
					where: {
						actorId: actor,
						action: "customer.mail_intake.create",
						targetId: companyId!,
					},
				}),
			).toBe(1);
			await db.emailThread.update({
				where: { id: thread.id },
				data: { category: "OTHER" },
			});
			expect((await fileMailThread(input, actor, true, db, true)).filed).toBe(
				false,
			);
			expect(
				(await db.emailThread.findUniqueOrThrow({ where: { id: thread.id } }))
					.category,
			).toBe("OTHER");
		} finally {
			if (threadId) {
				await db.activity.deleteMany({ where: { emailThreadId: threadId } });
				await db.emailThread.deleteMany({ where: { id: threadId } });
			}
			if (companyId) {
				await db.contact.deleteMany({ where: { companyId } });
				await db.company.deleteMany({ where: { id: companyId } });
			}
			await db.customerCapacitySettings.deleteMany({
				where: { id: WORKSPACE_ID },
			});
			await db.customerCapacityLimit.deleteMany({
				where: { userId: { in: [actor, fallback] } },
			});
			await db.accessAudit.deleteMany({
				where: {
					actorId: actor,
					action: {
						in: [
							"customer.mail_intake.create",
							"customer.capacity.automatic_create",
							"customer.capacity.settings.save",
							"customer.capacity.limit.save",
						],
					},
				},
			});
			await db.member.deleteMany({ where: { userId: fallback } });
			await db.user.deleteMany({ where: { id: fallback } });
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("confirmed mail intake at zero capacity preserves the unlinked thread and creates no company, contact or activity", async () => {
		const capacity = new CustomerCapacityService(db);
		const at = new Date();
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: `${namespace}-capacity-mail`,
				firstMessageAt: at,
				lastMessageAt: at,
				messages: {
					create: {
						rfcMessageId: `${namespace}-capacity-message`,
						syncedByUserId: actor,
						direction: "INBOUND",
						fromEmail: `person@${namespace}.com`,
						recipients: [],
						sentAt: at,
					},
				},
			},
		});
		const intake = new MailLeadIntakeService(
			db,
			null as never,
			null as never,
			null as never,
		);
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						{ resource: "settings", action: "read", scope: "all" },
						{ resource: "settings", action: "manage", scope: "all" },
						{ resource: "company", action: "create", scope: "own" },
						{ resource: "contact", action: "create", scope: "own" },
					],
				},
			});
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: null }],
				quantity: 0,
			});
			await expect(
				intake.createCustomerFromThreadManual(
					thread.id,
					{
						companyName: `${namespace}-mail-capacity`,
						threadId: thread.id,
						email: `person@${namespace}.com`,
						firstName: "Test",
						leadSource: null,
					},
					actor,
				),
			).rejects.toThrow("客户持有上限");
			expect(
				await db.company.count({
					where: { name: `${namespace}-mail-capacity` },
				}),
			).toBe(0);
			expect(
				await db.contact.count({ where: { email: `person@${namespace}.com` } }),
			).toBe(0);
			const unchanged = await db.emailThread.findUniqueOrThrow({
				where: { id: thread.id },
			});
			expect(unchanged.companyId).toBeNull();
			expect(unchanged.contactId).toBeNull();
			expect(
				await db.activity.count({ where: { emailThreadId: thread.id } }),
			).toBe(0);
			await capacity.saveSettings(actor, {
				version: null,
				overflow: "REJECT",
				fallbackUserId: null,
			});
			const agentInput = {
				threadId: thread.id,
				category: "INQUIRY" as const,
				evidence: "Isolated capacity acceptance",
				newCustomer: {
					name: `${namespace}-agent-capacity`,
					domain: `${namespace}.com`,
					email: `person@${namespace}.com`,
				},
			};
			const rejected = await fileMailThread(agentInput, actor, true, db, true);
			expect(rejected.filed).toBe(false);
			expect(
				(await db.emailThread.findUniqueOrThrow({ where: { id: thread.id } }))
					.category,
			).toBe("OTHER");
			await capacity.saveSettings(actor, {
				version: 1,
				overflow: "PUBLIC_POOL",
				fallbackUserId: null,
			});
			const filed = await fileMailThread(agentInput, actor, true, db, true);
			expect(filed.filed).toBe(true);
			if (filed.filed) {
				const company = await db.company.findUniqueOrThrow({
					where: { id: filed.companyId! },
				});
				expect(company.poolState).toBe("PUBLIC");
				expect(company.ownerId).toBeNull();
				expect(company.poolEnteredAt).not.toBeNull();
				expect(
					(
						await db.contact.findUniqueOrThrow({
							where: { id: filed.contactId! },
						})
					).ownerId,
				).toBeNull();
				expect(
					(
						await db.activity.findUniqueOrThrow({
							where: { emailThreadId: thread.id },
						})
					).companyId,
				).toBe(company.id);
				expect(await fileMailThread(agentInput, actor, true, db, true)).toEqual(
					filed,
				);
				expect(
					await db.company.count({
						where: { name: `${namespace}-agent-capacity` },
					}),
				).toBe(1);
				expect(
					await db.accessAudit.count({
						where: {
							actorId: actor,
							action: "customer.mail_intake.create",
							targetId: company.id,
						},
					}),
				).toBe(1);
				expect(
					(
						await fileMailThread(
							{ ...agentInput, evidence: "Different input" },
							actor,
							true,
							db,
							true,
						)
					).filed,
				).toBe(false);
				await db.user.update({
					where: { id: actor },
					data: { disabledAt: new Date() },
				});
				try {
					expect(
						(await fileMailThread(agentInput, actor, true, db, true)).filed,
					).toBe(false);
				} finally {
					await db.user.update({
						where: { id: actor },
						data: { disabledAt: null },
					});
				}
			}
		} finally {
			await db.activity.deleteMany({ where: { emailThreadId: thread.id } });
			await db.emailThread.deleteMany({ where: { id: thread.id } });
			await db.contact.deleteMany({
				where: { email: `person@${namespace}.com` },
			});
			await db.company.deleteMany({
				where: { name: `${namespace}-agent-capacity` },
			});
			await db.accessAudit.deleteMany({
				where: { actorId: actor, action: "customer.mail_intake.create" },
			});
			await db.customerCapacityLimit.deleteMany({ where: { userId: actor } });
			await db.customerCapacitySettings.deleteMany({
				where: { id: WORKSPACE_ID },
			});
			await db.accessAudit.deleteMany({
				where: { actorId: actor, action: { startsWith: "customer.capacity." } },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("customer import cannot bypass capacity and completed row replay remains available at the limit", async () => {
		const capacity = new CustomerCapacityService(db);
		const writer = new CustomerImportWriterService(db, new AccessService(db));
		const token = randomUUID();
		const job = await db.customerImportJob.create({
			data: {
				createdById: actor,
				requestId: randomUUID(),
				inputHash: namespace,
				headers: ["name"],
				status: "RUNNING",
				leaseToken: token,
				leaseExpiresAt: new Date(Date.now() + 60_000),
				rows: {
					create: [1, 2].map((recordNumber) => ({
						recordNumber,
						rawValues: [],
						errors: [],
						data: { name: `${namespace}-import-${recordNumber}` },
					})),
				},
			},
			include: { rows: { orderBy: { recordNumber: "asc" } } },
		});
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						{ resource: "settings", action: "read", scope: "all" },
						{ resource: "settings", action: "manage", scope: "all" },
						{ resource: "company", action: "create", scope: "own" },
						{ resource: "company", action: "read", scope: "own" },
					],
				},
			});
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: null }],
				quantity: 0,
			});
			await expect(
				writer.write(actor, job.id, job.rows[0]!.id, token),
			).rejects.toThrow("客户持有上限");
			expect(
				(
					await db.customerImportRow.findUniqueOrThrow({
						where: { id: job.rows[0]!.id },
					})
				).status,
			).toBe("PENDING");
			expect(
				await db.company.count({ where: { importRowId: job.rows[0]!.id } }),
			).toBe(0);
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: 1 }],
				quantity: 1,
			});
			const accepted = await writer.write(
				actor,
				job.id,
				job.rows[0]!.id,
				token,
			);
			expect(accepted.status).toBe("IMPORTED");
			expect(
				await db.customerFollower.findMany({
					where: { company: { importRowId: job.rows[0]!.id } },
					select: { userId: true, grantedById: true },
				}),
			).toEqual([{ userId: actor, grantedById: actor }]);
			expect(await writer.write(actor, job.id, job.rows[0]!.id, token)).toEqual(
				accepted,
			);
			await expect(
				writer.write(actor, job.id, job.rows[1]!.id, token),
			).rejects.toThrow("客户持有上限");
			expect(
				await db.company.count({
					where: { ownerId: actor, poolState: "PRIVATE" },
				}),
			).toBe(1);
			await db.customerImportJob.update({
				where: { id: job.id },
				data: { leaseToken: null, leaseExpiresAt: null },
			});
			const runner = new CustomerImportRunnerService(
				db,
				new AccessService(db),
				writer,
				{
					companyCreated: async () => {},
					contactCreated: async () => {},
				} as never,
			);
			await runner.run(actor, job.id);
			const failed = await db.customerImportRow.findUniqueOrThrow({
				where: { id: job.rows[1]!.id },
			});
			expect(failed.status).toBe("FAILED");
			expect(failed.errors).toEqual(["已达到成员的客户持有上限"]);
		} finally {
			await db.company.deleteMany({
				where: { importRowId: { in: job.rows.map((row) => row.id) } },
			});
			await db.customerImportJob.deleteMany({ where: { id: job.id } });
			await db.customerCapacityLimit.deleteMany({ where: { userId: actor } });
			await db.accessAudit.deleteMany({
				where: { actorId: actor, action: { startsWith: "customer.capacity." } },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("Google automatic intake rejects or creates company and contact with the configured overflow ownership", async () => {
		const agent = {
			companyCreated: async () => {},
			contactCreated: async () => {},
		};
		const directory = new CompanyDirectoryService(db, agent as never);
		const google = new GoogleMatchService(
			db,
			directory,
			agent as never,
			{
				record: async () => {},
			} as never,
		);
		const capacity = new CustomerCapacityService(db);
		const created: string[] = [];
		const context = {
			ourAddresses: new Set<string>(),
			ourDomains: new Set<string>(),
			suppressedDomains: new Set<string>(),
			suppressedEmails: new Set<string>(),
		};
		const match = (suffix: string) =>
			google.resolve(
				{
					participants: [
						{ email: `person@${namespace}-${suffix}.com`, name: "Test Person" },
					],
					allowCreate: true,
					source: "EMAIL",
					ownerId: actor,
				},
				context,
			);
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						{ resource: "settings", action: "read", scope: "all" },
						{ resource: "settings", action: "manage", scope: "all" },
					],
				},
			});
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: null }],
				quantity: 0,
			});
			await expect(
				directory.companyForEmail(`person@${namespace}-md.com`, {
					ownerId: actor,
				}),
			).rejects.toThrow("客户持有上限");
			const contacts = new ContactsService(
				db,
				directory,
				agent as never,
				null as never,
				null as never,
			);
			await expect(
				contacts.create({
					firstName: "Test",
					email: `person@${namespace}-mc.com`,
					ownerId: actor,
				}),
			).rejects.toThrow("客户持有上限");
			expect(
				await db.company.count({
					where: {
						domain: {
							in: [`${namespace}-md.com`, `${namespace}-mc.com`],
						},
					},
				}),
			).toBe(0);
			expect(
				await db.contact.count({
					where: { email: `person@${namespace}-mc.com` },
				}),
			).toBe(0);
			await capacity.saveSettings(actor, {
				version: null,
				overflow: "REJECT",
				fallbackUserId: null,
			});
			const rejected = await match("rejected");
			expect(rejected.companyId).toBeNull();
			expect(rejected.contactId).toBeNull();
			expect(
				await db.company.count({
					where: { domain: `${namespace}-rejected.com` },
				}),
			).toBe(0);
			expect(
				await db.contact.count({
					where: { email: `person@${namespace}-rejected.com` },
				}),
			).toBe(0);
			await capacity.saveSettings(actor, {
				version: 1,
				overflow: "PUBLIC_POOL",
				fallbackUserId: null,
			});
			const publicResult = await match("public");
			if (publicResult.companyId) {
				created.push(publicResult.companyId);
				companyIds.push(publicResult.companyId);
			}
			expect(publicResult.companyId).not.toBeNull();
			const publicCompany = await db.company.findUniqueOrThrow({
				where: { id: publicResult.companyId! },
			});
			expect(publicCompany.poolState).toBe("PUBLIC");
			expect(publicCompany.ownerId).toBeNull();
			expect(publicCompany.poolEnteredAt).not.toBeNull();
			expect(
				await db.customerFollower.count({
					where: { companyId: publicCompany.id },
				}),
			).toBe(0);
			expect(
				(
					await db.contact.findUniqueOrThrow({
						where: { id: publicResult.contactId! },
					})
				).ownerId,
			).toBeNull();
			await capacity.saveSettings(actor, {
				version: 2,
				overflow: "ASSIGN_USER",
				fallbackUserId: actor,
			});
			const assigned = await match("assigned");
			if (assigned.companyId) {
				created.push(assigned.companyId);
				companyIds.push(assigned.companyId);
			}
			expect(assigned.companyId).not.toBeNull();
			expect(
				await db.customerFollower.findMany({
					where: { companyId: assigned.companyId! },
					select: { userId: true },
				}),
			).toEqual([{ userId: actor }]);
			expect(
				(
					await db.company.findUniqueOrThrow({
						where: { id: assigned.companyId! },
					})
				).ownerId,
			).toBe(actor);
			expect(
				(
					await db.contact.findUniqueOrThrow({
						where: { id: assigned.contactId! },
					})
				).ownerId,
			).toBe(actor);
			expect(
				await db.accessAudit.count({
					where: {
						actorId: actor,
						action: "customer.capacity.automatic_create",
						targetId: { in: created },
					},
				}),
			).toBe(2);
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: 1 }],
				quantity: 2,
			});
			await capacity.saveSettings(actor, {
				version: 3,
				overflow: "REJECT",
				fallbackUserId: null,
			});
			const concurrent = await Promise.allSettled([
				match("last-slot-a"),
				match("last-slot-b"),
			]);
			const accepted = concurrent.flatMap((result) =>
				result.status === "fulfilled" && result.value.companyId
					? [result.value.companyId]
					: [],
			);
			created.push(...accepted);
			companyIds.push(...accepted);
			expect(accepted).toHaveLength(1);
			expect(
				await db.company.count({
					where: { ownerId: actor, poolState: "PRIVATE" },
				}),
			).toBe(2);
		} finally {
			await db.contact.deleteMany({ where: { companyId: { in: created } } });
			await db.company.deleteMany({ where: { id: { in: created } } });
			await db.customerCapacityLimit.deleteMany({ where: { userId: actor } });
			await db.customerCapacitySettings.deleteMany({
				where: { id: WORKSPACE_ID },
			});
			await db.accessAudit.deleteMany({
				where: { actorId: actor, action: { startsWith: "customer.capacity." } },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("customer holding capacity is independent of claim periods and concurrent claims cannot exceed it", async () => {
		const held = await company();
		const publicRows = [await company(), await company()];
		await db.company.updateMany({
			where: { id: { in: publicRows.map((row) => row.id) } },
			data: {
				poolState: "PUBLIC",
				ownerId: null,
				poolEnteredAt: new Date(),
				poolEntryMethod: "MANUAL",
			},
		});
		const capacity = new CustomerCapacityService(db);
		const companies = new CompaniesService(
			db,
			{
				companyCreated: async () => {},
				contactCreated: async () => {},
			} as never,
			null as never,
			{ backfill: async () => {} } as never,
			null as never,
			null as never,
		);
		const unassigned = await db.company.create({
			data: { name: `${namespace}-unassigned` },
		});
		companyIds.push(unassigned.id);
		const createdIds: string[] = [];
		const capacityGrants = [
			{ resource: "settings", action: "read", scope: "all" },
			{ resource: "settings", action: "manage", scope: "all" },
			{ resource: "customer_pool", action: "read", scope: "all" },
			{ resource: "customer_pool", action: "claim", scope: "all" },
		];
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: capacityGrants },
			});
			expect(await capacity.settings(actor)).toBeNull();
			const settings = await capacity.saveSettings(actor, {
				version: null,
				overflow: "KEEP_OWNER",
				fallbackUserId: null,
			});
			expect(settings.version).toBe(1);
			await expect(
				capacity.saveSettings(actor, {
					version: null,
					overflow: "REJECT",
					fallbackUserId: null,
				}),
			).rejects.toThrow("已更新");
			const limited = await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: null }],
				quantity: 0,
			});
			expect(limited.members[0]?.quantity).toBe(0);
			const automaticDecision = () =>
				db.$transaction((tx) => resolveAutomatedCustomerCapacity(tx, actor));
			expect(await automaticDecision()).toEqual({
				create: true,
				ownerId: actor,
				poolState: "PRIVATE",
				policyVersion: 1,
			});
			await capacity.saveSettings(actor, {
				version: 1,
				overflow: "REJECT",
				fallbackUserId: null,
			});
			expect(await automaticDecision()).toEqual({
				create: false,
				reason: "CAPACITY_REJECTED",
			});
			await capacity.saveSettings(actor, {
				version: 2,
				overflow: "PUBLIC_POOL",
				fallbackUserId: null,
			});
			expect(await automaticDecision()).toEqual({
				create: true,
				ownerId: null,
				poolState: "PUBLIC",
				policyVersion: 3,
			});
			await capacity.saveSettings(actor, {
				version: 3,
				overflow: "ASSIGN_USER",
				fallbackUserId: actor,
			});
			expect(await automaticDecision()).toEqual({
				create: true,
				ownerId: actor,
				poolState: "PRIVATE",
				policyVersion: 4,
			});
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: new Date() },
			});
			try {
				await expect(automaticDecision()).rejects.toThrow("客户持有上限");
			} finally {
				await db.user.update({
					where: { id: actor },
					data: { disabledAt: null },
				});
			}
			await capacity.saveSettings(actor, {
				version: 4,
				overflow: "KEEP_OWNER",
				fallbackUserId: null,
			});
			await expect(
				companies.create({
					name: `${namespace}-blocked-create`,
					ownerId: actor,
				}),
			).rejects.toThrow("客户持有上限");
			await expect(
				companies.update(unassigned.id, { ownerId: actor }),
			).rejects.toThrow("客户持有上限");
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: unassigned.id } }))
					.ownerId,
			).toBeNull();
			expect(
				await companies.update(held.id, { name: `${namespace}-edited` }),
			).toHaveProperty("id", held.id);
			await expect(
				service.claim(actor, {
					companyId: publicRows[0]!.id,
					version: 1,
					requestId: randomUUID(),
				}),
			).rejects.toThrow("客户持有上限");
			expect(
				await db.customerPoolEvent.count({
					where: { companyId: { in: publicRows.map((row) => row.id) } },
				}),
			).toBe(0);
			expect(
				(
					await capacity.list(actor, { q: namespace, page: 1, pageSize: 20 })
				).rows.find((row) => row.userId === actor),
			).toMatchObject({ quantity: 0, used: "1", version: 1 });
			await expect(
				capacity.saveLimits(actor, {
					members: [
						{ userId: actor, version: 1 },
						{ userId: `${namespace}-missing`, version: null },
					],
					quantity: 99,
				}),
			).rejects.toThrow();
			expect(
				(
					await db.customerCapacityLimit.findUniqueOrThrow({
						where: { userId: actor },
					})
				).quantity,
			).toBe(0);
			expect(
				(
					await db.customerCapacityLimit.findUniqueOrThrow({
						where: { userId: actor },
					})
				).version,
			).toBe(1);
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: 1 }],
				quantity: 2,
			});
			const inputs = publicRows.map((row) => ({
				companyId: row.id,
				version: 1,
				requestId: randomUUID(),
			}));
			const claimed = await Promise.allSettled(
				inputs.map((input) => service.claim(actor, input)),
			);
			expect(
				claimed.filter((result) => result.status === "fulfilled"),
			).toHaveLength(1);
			expect(
				await db.company.count({
					where: { ownerId: actor, poolState: "PRIVATE" },
				}),
			).toBe(2);
			expect(
				await db.customerPoolEvent.count({
					where: {
						companyId: { in: publicRows.map((row) => row.id) },
						kind: "CLAIM",
					},
				}),
			).toBe(1);
			const successIndex = claimed.findIndex(
				(result) => result.status === "fulfilled",
			);
			const successful = claimed[successIndex];
			if (successful?.status !== "fulfilled")
				throw new Error("Expected one successful isolated claim");
			expect(await service.claim(actor, inputs[successIndex]!)).toEqual(
				successful.value,
			);
			expect(
				(
					await capacity.list(actor, { q: namespace, page: 1, pageSize: 20 })
				).rows.find((row) => row.userId === actor)?.used,
			).toBe("2");
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: 2 }],
				quantity: null,
			});
			expect(
				(
					await db.customerCapacityLimit.findUniqueOrThrow({
						where: { userId: actor },
					})
				).quantity,
			).toBeNull();
			await capacity.saveLimits(actor, {
				members: [{ userId: actor, version: 3 }],
				quantity: 3,
			});
			const newCustomers = await Promise.allSettled([
				companies.create({ name: `${namespace}-concurrent-a`, ownerId: actor }),
				companies.create({ name: `${namespace}-concurrent-b`, ownerId: actor }),
			]);
			for (const result of newCustomers)
				if (result.status === "fulfilled") {
					companyIds.push(result.value.id);
					createdIds.push(result.value.id);
				}
			expect(createdIds).toHaveLength(1);
			expect(
				await db.company.count({
					where: { ownerId: actor, poolState: "PRIVATE" },
				}),
			).toBe(3);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: capacityGrants.filter((grant) => grant.action !== "manage"),
				},
			});
			await expect(
				capacity.saveLimits(actor, {
					members: [{ userId: actor, version: 4 }],
					quantity: 0,
				}),
			).rejects.toThrow("没有读取或管理");
			expect(
				(
					await db.customerCapacityLimit.findUniqueOrThrow({
						where: { userId: actor },
					})
				).version,
			).toBe(4);
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: held.id } }))
					.ownerId,
			).toBe(actor);
		} finally {
			await db.customerCapacityLimit.deleteMany({ where: { userId: actor } });
			await db.customerCapacitySettings.deleteMany({
				where: { id: WORKSPACE_ID },
			});
			await db.customerPoolEvent.deleteMany({
				where: { companyId: { in: publicRows.map((row) => row.id) } },
			});
			await db.accessAudit.deleteMany({
				where: {
					actorId: actor,
					OR: [
						{ action: { startsWith: "customer.capacity." } },
						{
							action: "customer.pool.claim",
							targetId: { in: publicRows.map((row) => row.id) },
						},
					],
				},
			});
			await db.company.deleteMany({
				where: {
					id: {
						in: [
							held.id,
							unassigned.id,
							...createdIds,
							...publicRows.map((row) => row.id),
						],
					},
				},
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});

	test("public customers move through ordinary groups with fresh public editing grants and atomic history", async () => {
		const first = await company();
		const second = await company();
		const privateCustomer = await company();
		await db.company.updateMany({
			where: { id: { in: [first.id, second.id] } },
			data: {
				poolState: "PUBLIC",
				ownerId: null,
				poolEnteredAt: new Date(),
				poolEntryMethod: "MANUAL",
				poolPreviousOwnerId: actor,
			},
		});
		const oldGroup = await db.customerGroup.create({
			data: { name: `${namespace}-old`, createdById: actor },
		});
		const target = await db.customerGroup.create({
			data: { name: `${namespace}-target`, createdById: actor },
		});
		groupIds.push(oldGroup.id, target.id);
		await db.customerGroupMembership.createMany({
			data: [first, second].map((row) => ({
				companyId: row.id,
				groupId: oldGroup.id,
				createdById: actor,
			})),
		});
		const groups = new CustomerGroupsService(
			scopedDatabase(db, currentAccess),
			new AccessService(db),
		);
		const input = { companyIds: [first.id, second.id], groupId: target.id };
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "company", action: "update", scope: "all" },
					],
				},
			});
			await expect(groups.move(actor, input, true)).rejects.toThrow();
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [{ resource: "customer_pool", action: "read", scope: "all" }],
				},
			});
			expect((await groups.poolOptions(actor)).map((row) => row.id)).toContain(
				target.id,
			);
			await expect(groups.move(actor, input, true)).rejects.toThrow();
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						{ resource: "customer_pool", action: "read", scope: "all" },
						{ resource: "customer_pool", action: "update", scope: "all" },
					],
				},
			});
			await expect(
				groups.move(
					actor,
					{ companyIds: [first.id, privateCustomer.id], groupId: target.id },
					true,
				),
			).rejects.toThrow();
			expect(
				await db.customerGroupMembership.count({
					where: { companyId: { in: input.companyIds }, groupId: oldGroup.id },
				}),
			).toBe(2);
			expect(
				await db.customerHistoryEvent.count({
					where: { companyId: { in: input.companyIds } },
				}),
			).toBe(0);
			expect(await groups.move(actor, input, true)).toEqual({
				...input,
				changed: 2,
			});
			expect(
				await db.customerGroupMembership.count({
					where: { companyId: { in: input.companyIds }, groupId: target.id },
				}),
			).toBe(2);
			expect(
				await db.customerGroupMembership.count({
					where: { companyId: { in: input.companyIds }, groupId: oldGroup.id },
				}),
			).toBe(0);
			expect(
				await db.customerHistoryEvent.count({
					where: { companyId: { in: input.companyIds } },
				}),
			).toBe(2);
			expect((await groups.move(actor, input, true)).changed).toBe(0);
			expect(
				await db.customerHistoryEvent.count({
					where: { companyId: { in: input.companyIds } },
				}),
			).toBe(2);
			expect(
				(await groups.move(actor, { ...input, groupId: null }, true)).changed,
			).toBe(2);
			expect(
				await db.customerGroupMembership.count({
					where: { companyId: { in: input.companyIds } },
				}),
			).toBe(0);
			expect(
				await db.company.count({
					where: {
						id: { in: input.companyIds },
						poolState: "PUBLIC",
						ownerId: null,
						poolVersion: 1,
					},
				}),
			).toBe(2);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [{ resource: "customer_pool", action: "read", scope: "all" }],
				},
			});
			await expect(groups.move(actor, input, true)).rejects.toThrow();
			expect(
				await db.customerGroupMembership.count({
					where: { companyId: { in: input.companyIds } },
				}),
			).toBe(0);
		} finally {
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});

	test("pool notification candidates include the advance window and exclude already due customers", async () => {
		const now = new Date();
		const upcoming = await company();
		const overdue = await company();
		const recent = await company();
		const rule = await db.customerPoolRule.create({
			data: {
				name: namespace,
				enabled: true,
				target: { kind: "STAGE", stageId: null },
				condition: "NO_CONTACT",
				days: 7,
				startsAt: new Date(now.getTime() - 10 * 86_400_000),
				createdById: actor,
				configuredById: actor,
			},
		});
		ruleIds.push(rule.id);
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "settings", action: "manage", scope: "all" },
					],
				},
			});
			for (const [row, age] of [
				[upcoming, 6],
				[overdue, 8],
				[recent, 4],
			] as const)
				await db.company.update({
					where: { id: row.id },
					data: { createdAt: new Date(now.getTime() - age * 86_400_000) },
				});
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { notificationLeadDays: 2 },
			});
			const result = await customerPoolNotificationCandidates(db, rule.id, now);
			expect(
				result.candidates.map((candidate) => candidate.companyId),
			).toContain(upcoming.id);
			expect(
				result.candidates.map((candidate) => candidate.companyId),
			).not.toContain(overdue.id);
			expect(
				result.candidates.map((candidate) => candidate.companyId),
			).not.toContain(recent.id);
			expect(
				result.candidates.find(
					(candidate) => candidate.companyId === upcoming.id,
				)?.recipientId,
			).toBe(actor);
			const batches = await Promise.all([
				enqueueCustomerPoolNotifications(db, rule.id, now),
				enqueueCustomerPoolNotifications(db, rule.id, now),
			]);
			expect(batches.flatMap((batch) => batch.created)).toHaveLength(1);
			const task = await db.customerPoolNotification.findFirstOrThrow({
				where: { companyId: upcoming.id, status: "PENDING" },
			});
			expect(await reconcileCustomerPoolNotification(db, task.id, now)).toEqual(
				{ cancelled: false },
			);
			const mailEnv = {
				CUSTOMER_NOTIFICATION_SMTP_HOST: "smtp.example.test",
				CUSTOMER_NOTIFICATION_FROM: "system@example.test",
				MAIL_SENDING_ENABLED: "true",
			};
			let sends = 0;
			const accepted = async (
				_config: unknown,
				message: { recipient: string },
			) => {
				sends++;
				expect(message.recipient).toBe(`${actor}@example.test`);
				return { accepted: true as const };
			};
			expect(
				await deliverCustomerPoolNotification(db, task.id, {}, accepted),
			).toEqual({ status: "UNAVAILABLE" });
			const delivered = await Promise.all([
				deliverCustomerPoolNotification(db, task.id, mailEnv, accepted),
				deliverCustomerPoolNotification(db, task.id, mailEnv, accepted),
			]);
			expect(sends).toBe(1);
			expect(delivered.map((result) => result.status).sort()).toEqual([
				"SENT",
				"SKIPPED",
			]);
			const snapshot = await db.customerPoolNotification.findUniqueOrThrow({
				where: { id: task.id },
			});
			expect(snapshot.status).toBe("SENT");
			expect(snapshot.senderEmail).toBe("system@example.test");
			expect(snapshot.recipientEmail).toBe(`${actor}@example.test`);
			expect(snapshot.companyName).toBe(upcoming.name);
			expect(snapshot.messageDate).toBeInstanceOf(Date);
			expect(snapshot.deliveredAt).toBeInstanceOf(Date);
			const contact = await db.activity.create({
				data: {
					companyId: upcoming.id,
					createdById: actor,
					type: "CALL",
					occurredAt: now,
				},
			});
			const notificationRunner = new CustomerPoolNotificationRunnerService(db);
			try {
				await notificationRunner.tick();
			} finally {
				await notificationRunner.onApplicationShutdown();
			}
			expect(
				(
					await db.customerPoolNotification.findUniqueOrThrow({
						where: { id: task.id },
					})
				).status,
			).toBe("CANCELLED");
			expect(
				(await enqueueCustomerPoolNotifications(db, rule.id, now)).created,
			).toHaveLength(0);
			await db.activity.update({
				where: { id: contact.id },
				data: { occurredAt: new Date(now.getTime() - 6 * 86_400_000) },
			});
			const nextBatch = await enqueueCustomerPoolNotifications(
				db,
				rule.id,
				now,
			);
			expect(nextBatch.created).toHaveLength(1);
			const nextId = nextBatch.created[0]!;
			expect(
				await deliverCustomerPoolNotification(db, nextId, mailEnv, async () => {
					throw new MailSubmissionError("rejected");
				}),
			).toEqual({ status: "FAILED" });
			expect(
				(await enqueueCustomerPoolNotifications(db, rule.id, now)).created,
			).toHaveLength(0);
			await db.customerPoolNotification.update({
				where: { id: nextId },
				data: {
					status: "SENDING",
					sendLeaseId: randomUUID(),
					sendLeaseUntil: new Date(now.getTime() - 1),
				},
			});
			expect(await recoverCustomerPoolNotificationDelivery(db, now)).toEqual({
				recovered: 1,
			});
			expect(
				await deliverCustomerPoolNotification(db, nextId, mailEnv, accepted),
			).toEqual({ status: "SKIPPED" });
			expect(sends).toBe(1);
			expect(
				await db.accessAudit.count({
					where: {
						actorId: actor,
						targetId: nextId,
						action: "customer.pool.notification.recover",
					},
				}),
			).toBe(1);
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { notificationLeadDays: null },
			});
			expect(
				(await customerPoolNotificationCandidates(db, rule.id, now)).candidates,
			).toHaveLength(0);
		} finally {
			await db.activity.deleteMany({ where: { companyId: upcoming.id } });
			await db.customerPoolRule.update({
				where: { id: rule.id },
				data: { enabled: false },
			});
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { notificationLeadDays: null },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("historical deal visibility targets the current claim without hiding later deals", async () => {
		const row = await company();
		const claimedAt = new Date("2024-03-01T00:00:00Z");
		try {
			await db.deal.createMany({
				data: [-1, 0, 1].map((offset) => ({
					name: `${namespace}-${offset}`,
					companyId: row.id,
					ownerId: actor,
					createdAt: new Date(claimedAt.getTime() + offset),
				})),
			});
			await db.company.update({
				where: { id: row.id },
				data: { poolVersion: 3 },
			});
			await db.customerPoolEvent.create({
				data: {
					companyId: row.id,
					actorId: actor,
					nextOwnerId: actor,
					kind: "CLAIM",
					requestId: randomUUID(),
					requestHash: "b".repeat(64),
					settingsVersion: 1,
					poolVersion: 3,
					createdAt: claimedAt,
				},
			});
			const scope = await customerPoolDealVisibility(db, actor);
			expect(scope).toEqual({
				NOT: { OR: [{ companyId: row.id, createdAt: { lt: claimedAt } }] },
			});
			expect(
				await db.deal.count({ where: { AND: [{ companyId: row.id }, scope] } }),
			).toBe(2);
			const context = await new AccessService(db).requestContext(
				actor,
				"companies.byId",
				false,
			);
			if (!context) throw new Error("Missing isolated access context");
			const restricted = scopedDatabase(
				db,
				() => context,
				(message) => new Error(message),
			);
			const deals = await db.deal.findMany({
				where: { companyId: row.id },
				orderBy: { createdAt: "asc" },
				select: { id: true },
			});
			const hiddenIds: {
				quote?: string;
				order?: string;
				payment?: string;
				sample?: string;
			} = {};
			for (const [index, deal] of deals.entries()) {
				const quote = await db.quotation.create({
					data: {
						companyId: row.id,
						dealId: deal.id,
						quoteNumber: `${namespace}-quote-${index}`,
						version: 1,
					},
				});
				const order = await db.salesOrder.create({
					data: {
						companyId: row.id,
						dealId: deal.id,
						orderNumber: `${namespace}-order-${index}`,
						totalAmount: 1,
						quotationId: quote.id,
					},
				});
				const payment = await db.payment.create({
					data: { orderId: order.id, amount: 1 },
				});
				const sample = await db.sample.create({
					data: { dealId: deal.id, companyId: row.id, product: namespace },
				});
				if (index === 0)
					Object.assign(hiddenIds, {
						quote: quote.id,
						order: order.id,
						payment: payment.id,
						sample: sample.id,
					});
			}
			expect(
				await restricted.quotation.count({
					where: { deal: { companyId: row.id } },
				}),
			).toBe(2);
			expect(
				await restricted.salesOrder.count({
					where: { deal: { companyId: row.id } },
				}),
			).toBe(2);
			expect(
				await restricted.payment.count({
					where: { order: { deal: { companyId: row.id } } },
				}),
			).toBe(2);
			expect(
				await restricted.sample.count({
					where: { deal: { companyId: row.id } },
				}),
			).toBe(2);
			expect(
				await restricted.quotation.findUnique({
					where: { id: hiddenIds.quote },
				}),
			).toBeNull();
			expect(
				await restricted.salesOrder.findUnique({
					where: { id: hiddenIds.order },
				}),
			).toBeNull();
			expect(
				await restricted.payment.findUnique({
					where: { id: hiddenIds.payment },
				}),
			).toBeNull();
			expect(
				await restricted.sample.findUnique({ where: { id: hiddenIds.sample } }),
			).toBeNull();
			expect(
				await restricted.deal.count({ where: { companyId: row.id } }),
			).toBe(2);
			const nested = await restricted.company.findUniqueOrThrow({
				where: { id: row.id },
				include: { deals: true, _count: { select: { deals: true } } },
			});
			expect(nested.deals).toHaveLength(2);
			expect(nested._count.deals).toBe(2);
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: false },
			});
			const legacyContext = await new AccessService(db).requestContext(
				actor,
				"deals.byId",
				false,
			);
			if (!legacyContext)
				throw new Error("Missing legacy historical visibility context");
			const legacy = scopedDatabase(db, () => legacyContext);
			expect(await legacy.deal.count({ where: { companyId: row.id } })).toBe(2);
			expect(
				await legacy.quotation.findUnique({ where: { id: hiddenIds.quote } }),
			).toBeNull();
			expect(
				await legacy.salesOrder.findUnique({ where: { id: hiddenIds.order } }),
			).toBeNull();
			expect(
				await legacy.payment.findUnique({ where: { id: hiddenIds.payment } }),
			).toBeNull();
			expect(
				await legacy.sample.findUnique({ where: { id: hiddenIds.sample } }),
			).toBeNull();
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: true },
			});
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { showHistoricalDealsAfterClaim: true },
			});
			expect(await customerPoolDealVisibility(db, actor)).toEqual({});
			expect(
				await db.deal.count({
					where: {
						AND: [
							{ companyId: row.id },
							await customerPoolDealVisibility(db, actor),
						],
					},
				}),
			).toBe(3);
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { showHistoricalDealsAfterClaim: false },
			});
			await db.company.update({
				where: { id: row.id },
				data: {
					poolState: "PUBLIC",
					ownerId: null,
					poolEnteredAt: new Date(),
					poolVersion: 4,
				},
			});
			expect(await customerPoolDealVisibility(db, actor)).toEqual({});
		} finally {
			await db.deal.deleteMany({ where: { companyId: row.id } });
			await db.accessPolicy.update({
				where: { id: WORKSPACE_ID },
				data: { enabled: true },
			});
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { showHistoricalDealsAfterClaim: false },
			});
			await db.customerPoolEvent.deleteMany({ where: { companyId: row.id } });
		}
	});
	test("calendar claim counts use workspace boundaries across leap years and daylight saving", async () => {
		const row = await company();
		const cases = [
			{
				period: "DAY",
				timezone: "Asia/Shanghai",
				now: "2024-02-29T12:00:00Z",
				start: "2024-02-28T16:00:00Z",
				end: "2024-02-29T16:00:00Z",
			},
			{
				period: "WEEK",
				timezone: "Asia/Shanghai",
				now: "2024-03-03T12:00:00Z",
				start: "2024-02-25T16:00:00Z",
				end: "2024-03-03T16:00:00Z",
			},
			{
				period: "MONTH",
				timezone: "Asia/Shanghai",
				now: "2024-02-29T12:00:00Z",
				start: "2024-01-31T16:00:00Z",
				end: "2024-02-29T16:00:00Z",
			},
			{
				period: "YEAR",
				timezone: "Asia/Shanghai",
				now: "2024-12-31T12:00:00Z",
				start: "2023-12-31T16:00:00Z",
				end: "2024-12-31T16:00:00Z",
			},
			{
				period: "DAY",
				timezone: "America/New_York",
				now: "2024-03-10T16:00:00Z",
				start: "2024-03-10T05:00:00Z",
				end: "2024-03-11T04:00:00Z",
			},
			{
				period: "DAY",
				timezone: "America/New_York",
				now: "2024-11-03T16:00:00Z",
				start: "2024-11-03T04:00:00Z",
				end: "2024-11-04T05:00:00Z",
			},
		] as const;
		try {
			for (const scenario of cases) {
				const start = new Date(scenario.start).getTime();
				const end = new Date(scenario.end).getTime();
				await db.customerPoolEvent.createMany({
					data: [start - 1, start, end - 1, end].map((instant, index) => ({
						companyId: row.id,
						actorId: actor,
						nextOwnerId: actor,
						kind: "CLAIM" as const,
						requestId: randomUUID(),
						requestHash: "a".repeat(64),
						settingsVersion: 1,
						poolVersion: index + 2,
						createdAt: new Date(instant),
					})),
				});
				expect(
					await customerPoolClaimCount(
						db,
						actor,
						scenario.period,
						scenario.timezone,
						new Date(scenario.now),
					),
				).toBe(2n);
				await db.customerPoolEvent.deleteMany({ where: { companyId: row.id } });
			}
		} finally {
			await db.customerPoolEvent.deleteMany({ where: { companyId: row.id } });
		}
	});
	test("concurrent claims cannot exceed the last available allowance and cooldown blocks the previous owner", async () => {
		const rows = await Promise.all([company(), company(), company()]);
		const ids = rows.map((row) => row.id);
		const claimGrants = [
			...grants,
			{ resource: "customer_pool", action: "read", scope: "all" },
			{ resource: "customer_pool", action: "claim", scope: "all" },
		];
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: claimGrants },
			});
			await db.company.updateMany({
				where: { id: { in: ids } },
				data: {
					poolState: "PUBLIC",
					ownerId: null,
					poolEnteredAt: new Date(),
					poolPreviousOwnerId: actor,
					poolVersion: 2,
				},
			});
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { cooldownEnabled: true, cooldownDays: 2 },
			});
			const first = rows[0];
			if (!first) throw new Error("Missing isolated customer");
			await expect(
				service.claim(actor, {
					companyId: first.id,
					version: 2,
					requestId: randomUUID(),
				}),
			).rejects.toThrow("冷却期");
			expect(
				await db.customerPoolEvent.count({ where: { companyId: { in: ids } } }),
			).toBe(0);
			await db.company.updateMany({
				where: { id: { in: ids } },
				data: { poolEnteredAt: new Date(Date.now() - 3 * 86_400_000) },
			});
			const claimed = await db.customerPoolEvent.count({
				where: { actorId: actor, kind: "CLAIM" },
			});
			await db.customerPoolClaimLimit.create({
				data: { userId: actor, quantity: claimed + 1, period: "YEAR" },
			});
			const attempts = await Promise.allSettled(
				rows.map((row) =>
					service.claim(actor, {
						companyId: row.id,
						version: 2,
						requestId: randomUUID(),
					}),
				),
			);
			expect(
				attempts.filter((attempt) => attempt.status === "fulfilled"),
			).toHaveLength(1);
			expect(
				attempts.filter((attempt) => attempt.status === "rejected"),
			).toHaveLength(2);
			expect(
				await db.customerPoolEvent.count({
					where: { companyId: { in: ids }, kind: "CLAIM" },
				}),
			).toBe(1);
			expect(
				await db.company.count({
					where: { id: { in: ids }, poolState: "PRIVATE", ownerId: actor },
				}),
			).toBe(1);
			expect(
				await db.accessAudit.count({
					where: { targetId: { in: ids }, action: "customer.pool.claim" },
				}),
			).toBe(1);
		} finally {
			await db.customerPoolClaimLimit.deleteMany({ where: { userId: actor } });
			await db.customerPoolSettings.update({
				where: { id: WORKSPACE_ID },
				data: { cooldownEnabled: false, cooldownDays: null },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			await db.customerPoolEvent.deleteMany({
				where: { companyId: { in: ids } },
			});
		}
	});
	test("single occurrence cancellation preserves the series and other delivered notices with fresh authorization", async () => {
		const row = await company();
		const service = new CustomerSchedulesService(db);
		const schedule = await db.customerSchedule.create({
			data: {
				companyId: row.id,
				createdById: actor,
				requestId: randomUUID(),
				inputHash: "fixture",
				title: "Occurrence cancellation",
				startsAt: new Date("2030-01-01T00:00:00Z"),
				endsAt: new Date("2030-01-02T00:00:00Z"),
				isAllDay: true,
				timezone: "Asia/Shanghai",
				recurrence: { unit: "DAY", interval: 1, until: "2030-01-04" },
				reminders: [{ kind: "ALL_DAY", daysBefore: 0, time: "08:00" }],
				participants: { create: { userId: actor } },
			},
		});
		const input = {
			companyId: row.id,
			scheduleId: schedule.id,
			version: 1,
			occurrenceIndex: 1,
		};
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "delete", scope: "own" },
					],
				},
			});
			await db.customerScheduleReminderNotice.createMany({
				data: [1, 2].map((index) => ({
					scheduleId: schedule.id,
					scheduleVersion: 1,
					recipientId: actor,
					occurrenceStartsAt: new Date(`2030-01-0${index + 1}T00:00:00Z`),
					reminderAt: new Date(`2030-01-0${index + 1}T00:00:00Z`),
					readAt: new Date("2029-12-31T00:00:00Z"),
					desktopDeliveredAt: new Date("2029-12-31T00:00:00Z"),
				})),
			});
			expect(await service.cancel(actor, input)).toEqual({
				id: schedule.id,
				version: 2,
				canceledAt: null,
			});
			expect(await service.cancel(actor, input)).toEqual({
				id: schedule.id,
				version: 2,
				canceledAt: null,
			});
			const stored = await db.customerSchedule.findUniqueOrThrow({
				where: { id: schedule.id },
			});
			expect(stored.excludedOccurrences).toEqual([1]);
			expect(stored.canceledAt).toBeNull();
			expect(stored.title).toBe(schedule.title);
			for (const invalidExclusions of [{}, [-1], [1.5], [1, 1], ["1"]]) {
				const invalidWrite = await db.customerSchedule
					.update({
						where: { id: schedule.id },
						data: { excludedOccurrences: invalidExclusions },
					})
					.then(
						() => null,
						(error) => error,
					);
				expect(invalidWrite).not.toBeNull();
				expect(
					(
						await db.customerSchedule.findUniqueOrThrow({
							where: { id: schedule.id },
						})
					).excludedOccurrences,
				).toEqual([1]);
			}
			const page = await service.occurrences(actor, {
				companyId: row.id,
				scheduleId: schedule.id,
				expectedVersion: 2,
				from: "2030-01-01T00:00:00Z",
				to: "2030-01-05T00:00:00Z",
				pageSize: 10,
				cursor: null,
			});
			expect(page.items.map((item) => item.index)).toEqual([0, 2, 3]);
			const notices = await db.customerScheduleReminderNotice.findMany({
				where: { scheduleId: schedule.id },
				orderBy: { occurrenceStartsAt: "asc" },
			});
			expect(notices[0]?.canceledAt).not.toBeNull();
			expect(notices[1]?.canceledAt).toBeNull();
			expect(notices[1]?.scheduleVersion).toBe(2);
			expect(notices[1]?.readAt?.toISOString()).toBe(
				"2029-12-31T00:00:00.000Z",
			);
			expect(notices[1]?.desktopDeliveredAt?.toISOString()).toBe(
				"2029-12-31T00:00:00.000Z",
			);
			expect(
				customerScheduleDueReminders(
					{
						...stored,
						recurrence: { unit: "DAY", interval: 1, until: "2030-01-04" },
						reminders: [{ kind: "ALL_DAY", daysBefore: 0, time: "08:00" }],
					},
					new Date("2030-01-01T23:00:00Z"),
					new Date("2030-01-02T01:00:00Z"),
				),
			).toEqual([]);
			const invalid = await service
				.cancel(actor, { ...input, version: 2, occurrenceIndex: 10 })
				.then(
					() => null,
					(error) => error,
				);
			expect(invalid?.getStatus()).toBe(400);
			const stale = await service
				.cancel(actor, { ...input, occurrenceIndex: 2 })
				.then(
					() => null,
					(error) => error,
				);
			expect(stale?.getStatus()).toBe(409);
			await db.customerSchedule.update({
				where: { id: schedule.id },
				data: {
					reminders: [
						{ kind: "ALL_DAY", daysBefore: 0, time: "08:00" },
						{ kind: "ABSOLUTE", at: "2029-12-31T12:00:00Z" },
					],
				},
			});
			await db.customerScheduleReminderNotice.createMany({
				data: ["2029-12-31T12:00:00Z", "2030-01-01T00:00:00Z"].map((at) => ({
					scheduleId: schedule.id,
					scheduleVersion: 2,
					recipientId: actor,
					occurrenceStartsAt: schedule.startsAt,
					reminderAt: new Date(at),
					readAt: new Date("2029-12-31T13:00:00Z"),
				})),
			});
			await service.cancel(actor, { ...input, version: 2, occurrenceIndex: 0 });
			const firstNotices = await db.customerScheduleReminderNotice.findMany({
				where: {
					scheduleId: schedule.id,
					occurrenceStartsAt: schedule.startsAt,
				},
				orderBy: { reminderAt: "asc" },
			});
			expect(firstNotices[0]?.canceledAt).toBeNull();
			expect(firstNotices[0]?.scheduleVersion).toBe(3);
			expect(firstNotices[0]?.readAt?.toISOString()).toBe(
				"2029-12-31T13:00:00.000Z",
			);
			expect(firstNotices[1]?.canceledAt).not.toBeNull();
			const absoluteNotice = firstNotices[0];
			if (!absoluteNotice)
				throw new Error("Missing preserved absolute reminder");
			await db.customerScheduleReminderNotice.update({
				where: { id: absoluteNotice.id },
				data: { readAt: null },
			});
			const noticeService = new CustomerScheduleNoticesService(db);
			const reminderService = new CustomerScheduleReminderGenerationService(db);
			const reminderNow = new Date("2029-12-31T12:01:00Z");
			expect(
				(
					await noticeService.list(actor, { pageSize: 50 }, reminderNow)
				).rows.map((notice) => notice.id),
			).toContain(absoluteNotice.id);
			for (let scan = 0; scan < 2; scan++) {
				await db.customerSchedule.update({
					where: { id: schedule.id },
					data: {
						remindersCheckedAt: new Date("2029-12-31T11:59:00Z"),
					},
				});
				expect(
					(await reminderService.generate(schedule.id, reminderNow)).created,
				).toBe(0);
			}
			expect(
				await db.customerScheduleReminderNotice.count({
					where: {
						scheduleId: schedule.id,
						occurrenceStartsAt: schedule.startsAt,
						reminderAt: absoluteNotice.reminderAt,
						canceledAt: null,
					},
				}),
			).toBe(1);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: grants.filter(
						(grant) =>
							!(grant.resource === "company" && grant.action === "read"),
					),
				},
			});
			const deniedNotices = await noticeService
				.list(actor, { pageSize: 50 }, reminderNow)
				.then(
					() => null,
					(error) => error,
				);
			expect(deniedNotices?.getStatus()).toBe(403);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "delete", scope: "own" },
					],
				},
			});
			await service.cancel(actor, {
				companyId: row.id,
				scheduleId: schedule.id,
				version: 3,
			});
			expect(
				await db.customerScheduleReminderNotice.count({
					where: {
						scheduleId: schedule.id,
						canceledAt: null,
					},
				}),
			).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			const revoked = await service.cancel(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(revoked?.getStatus()).toBe(403);
			expect(
				await db.accessAudit.count({
					where: {
						actorId: actor,
						targetId: schedule.id,
						action: "customer_schedule.cancel_occurrence",
					},
				}),
			).toBe(2);
		} finally {
			await db.customerSchedule.deleteMany({ where: { id: schedule.id } });
			expect(
				await db.customerScheduleReminderNotice.count({
					where: { scheduleId: schedule.id },
				}),
			).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("schedule record history paginates tied timestamps and rechecks visibility", async () => {
		const row = await company();
		const creator = `${namespace}-history-creator`;
		const prefix = `${namespace}-history`;
		const service = new CustomerSchedulesService(db);
		try {
			await db.user.create({
				data: {
					id: creator,
					name: "Isolated history creator",
					email: `${creator}@example.test`,
				},
			});
			for (const suffix of ["a", "b", "c", "d", "e"]) {
				await db.customerSchedule.create({
					data: {
						id: `${prefix}-${suffix}`,
						companyId: row.id,
						createdById: ["c", "e"].includes(suffix) ? creator : actor,
						requestId: randomUUID(),
						inputHash: "history-fixture",
						title: `History ${suffix}`,
						startsAt: new Date("2030-01-01T00:00:00Z"),
						endsAt: new Date("2030-01-02T00:00:00Z"),
						createdAt: new Date("2026-01-01T00:00:00Z"),
						timezone: "UTC",
						isAllDay: true,
						completedAt:
							suffix === "b" ? new Date("2030-01-02T00:00:00Z") : null,
						canceledAt:
							suffix === "a" ? new Date("2030-01-02T00:00:00Z") : null,
						...(suffix === "c"
							? { participants: { create: { userId: actor } } }
							: {}),
					},
				});
			}
			const first = await service.history(actor, {
				companyId: row.id,
				pageSize: 2,
			});
			expect(first.total).toBe(4);
			expect(first.rows.map((record) => record.id)).toEqual([
				`${prefix}-d`,
				`${prefix}-c`,
			]);
			expect(first.nextCursor).toBe(`${prefix}-c`);
			const second = await service.history(actor, {
				companyId: row.id,
				pageSize: 2,
				cursor: first.nextCursor,
			});
			expect(second.rows.map((record) => record.id)).toEqual([
				`${prefix}-b`,
				`${prefix}-a`,
			]);
			expect(second.nextCursor).toBeNull();
			expect(
				new Set([...first.rows, ...second.rows].map((record) => record.id))
					.size,
			).toBe(4);
			expect(
				(
					await service.history(actor, {
						companyId: row.id,
						status: "COMPLETED",
					})
				).rows.map((record) => record.id),
			).toEqual([`${prefix}-b`]);
			expect(
				(
					await service.history(actor, {
						companyId: row.id,
						status: "CANCELED",
					})
				).rows.map((record) => record.id),
			).toEqual([`${prefix}-a`]);
			await db.customerScheduleParticipant.deleteMany({
				where: { scheduleId: `${prefix}-c`, userId: actor },
			});
			const deniedCursor = await service
				.history(actor, { companyId: row.id, cursor: first.nextCursor })
				.then(
					() => null,
					(error) => error,
				);
			expect(deniedCursor?.getStatus()).toBe(404);
			expect((await service.history(actor, { companyId: row.id })).total).toBe(
				3,
			);
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: [] },
			});
			const revoked = await service.history(actor, { companyId: row.id }).then(
				() => null,
				(error) => error,
			);
			expect(revoked?.getStatus()).toBe(403);
		} finally {
			await db.customerSchedule.deleteMany({ where: { companyId: row.id } });
			await db.user.deleteMany({ where: { id: creator } });
			expect(
				await db.customerSchedule.count({ where: { companyId: row.id } }),
			).toBe(0);
			expect(await db.user.count({ where: { id: creator } })).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("single occurrence cancellation storage rejects incompatible completed state", async () => {
		const row = await company();
		const schedule = await db.customerSchedule.create({
			data: {
				companyId: row.id,
				createdById: actor,
				requestId: randomUUID(),
				inputHash: "completion-storage",
				title: "Completion storage invariant",
				startsAt: new Date("2030-01-01T00:00:00Z"),
				endsAt: new Date("2030-01-02T00:00:00Z"),
				isAllDay: true,
				timezone: "UTC",
			},
		});
		try {
			expect(schedule.completedAt).toBeNull();
			const completedAt = new Date("2030-01-02T00:00:00Z");
			await db.customerSchedule.update({
				where: { id: schedule.id },
				data: { completedAt },
			});
			const failed = await db.customerSchedule
				.update({
					where: { id: schedule.id },
					data: { canceledAt: completedAt },
				})
				.then(
					() => null,
					(error) => error,
				);
			expect(failed).not.toBeNull();
			const stored = await db.customerSchedule.findUniqueOrThrow({
				where: { id: schedule.id },
			});
			expect(stored.completedAt).toEqual(completedAt);
			expect(stored.canceledAt).toBeNull();
		} finally {
			await db.customerSchedule.deleteMany({ where: { id: schedule.id } });
			expect(
				await db.customerSchedule.count({ where: { id: schedule.id } }),
			).toBe(0);
		}
	});
	test("single occurrence cancellation and completion enforce terminal lifecycle and fresh permissions", async () => {
		const row = await company();
		const service = new CustomerSchedulesService(db);
		const schedule = await db.customerSchedule.create({
			data: {
				companyId: row.id,
				createdById: actor,
				requestId: randomUUID(),
				inputHash: "complete-service",
				title: "Schedule completion",
				startsAt: new Date("2030-01-01T00:00:00Z"),
				endsAt: new Date("2030-01-02T00:00:00Z"),
				isAllDay: true,
				timezone: "UTC",
				reminders: [{ kind: "ALL_DAY", daysBefore: 0, time: "09:00" }],
				participants: { create: { userId: actor } },
			},
		});
		const input = { companyId: row.id, scheduleId: schedule.id, version: 1 };
		try {
			const denied = await service.complete(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(denied?.getStatus()).toBe(403);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "update", scope: "own" },
						{ resource: "followup", action: "delete", scope: "own" },
					],
				},
			});
			await db.customerScheduleReminderNotice.create({
				data: {
					scheduleId: schedule.id,
					scheduleVersion: 1,
					recipientId: actor,
					occurrenceStartsAt: schedule.startsAt,
					reminderAt: schedule.startsAt,
				},
			});
			const stale = await service
				.complete(actor, { ...input, version: 2 })
				.then(
					() => null,
					(error) => error,
				);
			expect(stale?.getStatus()).toBe(409);
			const completed = await service.complete(actor, input);
			expect(completed.version).toBe(2);
			expect(await service.complete(actor, input)).toEqual(completed);
			const detail = await service.detail(actor, {
				companyId: row.id,
				scheduleId: schedule.id,
			});
			expect(detail.completedAt).toBe(completed.completedAt);
			expect(detail.canComplete).toBe(false);
			expect(detail.canEdit).toBe(false);
			expect(detail.canCancel).toBe(false);
			expect(detail.nextOccurrence).toBeNull();
			expect(
				await db.customerScheduleReminderNotice.count({
					where: { scheduleId: schedule.id, canceledAt: null },
				}),
			).toBe(0);
			expect(
				(
					await new CustomerScheduleReminderGenerationService(db).generate(
						schedule.id,
						new Date("2030-01-01T12:00:00Z"),
					)
				).created,
			).toBe(0);
			const canceled = await service
				.cancel(actor, { ...input, version: 2 })
				.then(
					() => null,
					(error) => error,
				);
			expect(canceled?.getStatus()).toBe(409);
			expect(
				await db.accessAudit.count({
					where: {
						targetId: schedule.id,
						action: "customer_schedule.complete",
					},
				}),
			).toBe(1);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			const revoked = await service.complete(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(revoked?.getStatus()).toBe(403);
		} finally {
			await db.customerSchedule.deleteMany({ where: { id: schedule.id } });
			expect(
				await db.customerSchedule.count({ where: { id: schedule.id } }),
			).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("single occurrence edits retain the original series and authorize durable replay", async () => {
		const row = await company();
		const other = await company();
		const schedules = new CustomerSchedulesService(db);
		const parent = await db.customerSchedule.create({
			data: {
				companyId: row.id,
				createdById: actor,
				requestId: randomUUID(),
				inputHash: "edit-fixture",
				title: "Original series",
				startsAt: new Date("2030-01-01T00:00:00Z"),
				endsAt: new Date("2030-01-02T00:00:00Z"),
				timezone: "Asia/Shanghai",
				recurrence: { unit: "DAY", interval: 1, until: "2030-01-03" },
				reminders: [{ kind: "ALL_DAY", daysBefore: 0, time: "09:00" }],
				participants: { create: { userId: actor } },
			},
		});
		let replacementId: string | undefined;
		const input = {
			companyId: row.id,
			scheduleId: parent.id,
			version: 1,
			occurrenceIndex: 1,
			requestId: randomUUID(),
			title: "Moved occurrence",
			description: "Only this event",
			startsAt: "2030-01-05T00:00:00Z",
			endsAt: "2030-01-06T00:00:00Z",
			isAllDay: true,
			timezone: "Asia/Shanghai",
			recurrence: null,
			participantIds: [actor],
		};
		try {
			const denied = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(denied?.getStatus()).toBe(403);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "update", scope: "own" },
					],
				},
			});
			await db.customerScheduleReminderNotice.create({
				data: {
					scheduleId: parent.id,
					scheduleVersion: 1,
					recipientId: actor,
					occurrenceStartsAt: parent.startsAt,
					reminderAt: parent.startsAt,
				},
			});
			const concurrentEdits = await Promise.allSettled([
				schedules.update(actor, input),
				schedules.update(actor, input),
			]);
			const successfulEdit = concurrentEdits.find(
				(attempt) => attempt.status === "fulfilled",
			);
			if (successfulEdit?.status !== "fulfilled")
				throw new Error("Concurrent occurrence edit did not commit");
			const result = successfulEdit.value;
			replacementId = result.id;
			for (const attempt of concurrentEdits) {
				if (attempt.status === "fulfilled")
					expect(attempt.value).toEqual(result);
				else expect(await schedules.update(actor, input)).toEqual(result);
			}
			expect(result.id).not.toBe(parent.id);
			expect(result.version).toBe(1);
			const unchanged = await db.customerSchedule.findUniqueOrThrow({
				where: { id: parent.id },
			});
			expect(unchanged.title).toBe(parent.title);
			expect(unchanged.startsAt).toEqual(parent.startsAt);
			expect(unchanged.recurrence).toEqual(parent.recurrence);
			expect(unchanged.excludedOccurrences).toEqual([1]);
			expect(unchanged.version).toBe(2);
			const replacement = await db.customerSchedule.findUniqueOrThrow({
				where: { id: result.id },
				include: { participants: true },
			});
			expect(replacement.title).toBe(input.title);
			expect(replacement.startsAt.toISOString()).toBe(
				new Date(input.startsAt).toISOString(),
			);
			expect(replacement.recurrence).toBeNull();
			expect(replacement.createdById).toBe(parent.createdById);
			expect(replacement.participants.map((member) => member.userId)).toEqual([
				actor,
			]);
			expect(replacement.reminders).toEqual(parent.reminders);
			expect(await schedules.update(actor, input)).toEqual(result);
			expect(
				await db.customerScheduleOccurrenceEdit.count({
					where: { parentScheduleId: parent.id },
				}),
			).toBe(1);
			expect(
				await db.accessAudit.count({
					where: {
						action: "customer_schedule.update_occurrence",
						targetId: parent.id,
					},
				}),
			).toBe(1);
			expect(
				await db.customerScheduleReminderNotice.count({
					where: { scheduleId: parent.id, canceledAt: null },
				}),
			).toBe(0);
			const page = await schedules.occurrences(actor, {
				companyId: row.id,
				scheduleId: parent.id,
				from: "2030-01-01T00:00:00Z",
				to: "2030-01-10T00:00:00Z",
				expectedVersion: 2,
			});
			expect(page.items.map((item) => item.index)).toEqual([0, 2]);
			const lineage = await db.customerScheduleOccurrenceEdit.findUniqueOrThrow(
				{ where: { requestId: input.requestId } },
			);
			expect(lineage.originalStartsAt.toISOString()).toBe(
				"2030-01-02T00:00:00.000Z",
			);
			expect(lineage.replacementScheduleId).toBe(result.id);
			const editedDetail = await schedules.detail(actor, {
				companyId: row.id,
				scheduleId: result.id,
			});
			expect(editedDetail.occurrenceEdit).toEqual({
				parentScheduleId: parent.id,
				parentTitle: parent.title,
				occurrenceIndex: 1,
				originalStartsAt: "2030-01-02T00:00:00.000Z",
				originalEndsAt: "2030-01-03T00:00:00.000Z",
				editedAt: lineage.createdAt.toISOString(),
			});
			for (const data of [{ companyId: other.id }, { occurrenceIndex: -1n }]) {
				let rejected = false;
				try {
					await db.customerScheduleOccurrenceEdit.update({
						where: { id: lineage.id },
						data,
					});
				} catch (error) {
					rejected = true;
					expect(
						error instanceof Error ? error.message : String(error),
					).toContain(
						"companyId" in data
							? "customerScheduleOccurrenceEdit_parentScheduleId_companyId_fkey"
							: "customerScheduleOccurrenceEdit_index_check",
					);
				}
				expect(rejected).toBe(true);
			}
			const conflict = await schedules
				.update(actor, { ...input, title: "Changed retry" })
				.then(
					() => null,
					(error) => error,
				);
			expect(conflict?.getStatus()).toBe(409);
			const duplicate = await schedules
				.update(actor, { ...input, version: 2, requestId: randomUUID() })
				.then(
					() => null,
					(error) => error,
				);
			expect(duplicate?.getStatus()).toBe(409);
			const reminderGenerator = new CustomerScheduleReminderGenerationService(
				db,
			);
			await db.customerSchedule.update({
				where: { id: replacement.id },
				data: { remindersCheckedAt: new Date("2030-01-05T00:00:00Z") },
			});
			expect(
				(
					await reminderGenerator.generate(
						replacement.id,
						new Date("2030-01-05T02:00:00Z"),
					)
				).created,
			).toBe(1);
			expect(
				(
					await reminderGenerator.generate(
						replacement.id,
						new Date("2030-01-05T02:00:00Z"),
					)
				).created,
			).toBe(0);
			const replacementNotice =
				await db.customerScheduleReminderNotice.findFirstOrThrow({
					where: { scheduleId: replacement.id, canceledAt: null },
				});
			expect(replacementNotice.recipientId).toBe(actor);
			expect(replacementNotice.occurrenceStartsAt).toEqual(
				replacement.startsAt,
			);
			expect(replacementNotice.reminderAt.toISOString()).toBe(
				"2030-01-05T01:00:00.000Z",
			);
			const notices = new CustomerScheduleNoticesService(db);
			const noticeNow = new Date("2030-01-05T02:00:00Z");
			const visibleNotice = (
				await notices.list(actor, {}, noticeNow)
			).rows.find((notice) => notice.id === replacementNotice.id);
			expect(visibleNotice?.scheduleId).toBe(replacement.id);
			expect(visibleNotice?.title).toBe(input.title);
			expect(visibleNotice?.occurrenceStartsAt).toBe(
				new Date(input.startsAt).toISOString(),
			);
			await db.customerScheduleParticipant.deleteMany({
				where: { scheduleId: replacement.id, userId: actor },
			});
			expect(
				(await notices.list(actor, {}, noticeNow)).rows.some(
					(notice) => notice.id === replacementNotice.id,
				),
			).toBe(false);
			const removedRecipient = await notices
				.markRead(actor, { id: replacementNotice.id }, noticeNow)
				.then(
					() => null,
					(error) => error,
				);
			expect(removedRecipient?.getStatus()).toBe(404);
			await db.customerScheduleParticipant.create({
				data: { scheduleId: replacement.id, userId: actor },
			});
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [{ resource: "followup", action: "update", scope: "own" }],
				},
			});
			const unreadableReminder = await notices.list(actor, {}, noticeNow).then(
				() => null,
				(error) => error,
			);
			expect(unreadableReminder?.getStatus()).toBe(403);
			expect(
				(
					await db.customerScheduleReminderNotice.findUniqueOrThrow({
						where: { id: replacementNotice.id },
					})
				).readAt,
			).toBeNull();
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "update", scope: "own" },
					],
				},
			});
			await db.customerSchedule.update({
				where: { id: parent.id },
				data: { remindersCheckedAt: new Date("2030-01-02T00:00:00Z") },
			});
			expect(
				(
					await reminderGenerator.generate(
						parent.id,
						new Date("2030-01-02T02:00:00Z"),
					)
				).created,
			).toBe(0);
			await db.customerSchedule.update({
				where: { id: parent.id },
				data: { remindersCheckedAt: new Date("2030-01-03T00:00:00Z") },
			});
			expect(
				(
					await reminderGenerator.generate(
						parent.id,
						new Date("2030-01-03T02:00:00Z"),
					)
				).created,
			).toBe(1);
			expect(await schedules.update(actor, input)).toEqual(result);
			const replacementBeforeSeriesChange =
				await db.customerSchedule.findUniqueOrThrow({
					where: { id: replacement.id },
					include: { participants: true },
				});
			const seriesChange = await schedules.update(actor, {
				companyId: row.id,
				scheduleId: parent.id,
				version: 2,
				title: "Renamed original series",
				description: null,
				startsAt: parent.startsAt.toISOString(),
				endsAt: parent.endsAt.toISOString(),
				isAllDay: unchanged.isAllDay,
				timezone: parent.timezone,
				recurrence: { unit: "DAY", interval: 1, until: "2030-01-03" },
				participantIds: [actor],
			});
			expect(seriesChange).toEqual({ id: parent.id, version: 3 });
			expect(
				(
					await db.customerSchedule.findUniqueOrThrow({
						where: { id: parent.id },
					})
				).excludedOccurrences,
			).toEqual([1]);
			expect(
				await db.customerSchedule.findUniqueOrThrow({
					where: { id: replacement.id },
					include: { participants: true },
				}),
			).toEqual(replacementBeforeSeriesChange);
			expect(
				await db.customerScheduleReminderNotice.count({
					where: { scheduleId: parent.id, canceledAt: null },
				}),
			).toBe(0);
			expect(
				(
					await schedules.occurrences(actor, {
						companyId: row.id,
						scheduleId: parent.id,
						from: "2030-01-01T00:00:00Z",
						to: "2030-01-10T00:00:00Z",
						expectedVersion: 3,
					})
				).items.map((item) => item.index),
			).toEqual([0, 2]);
			const staleEdit = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(staleEdit?.getStatus()).toBe(409);
			await db.customerSchedule.update({
				where: { id: parent.id },
				data: { remindersCheckedAt: new Date("2030-01-03T00:00:00Z") },
			});
			expect(
				(
					await reminderGenerator.generate(
						parent.id,
						new Date("2030-01-03T02:00:00Z"),
					)
				).created,
			).toBe(1);
			expect(
				(
					await db.customerScheduleReminderNotice.findMany({
						where: { scheduleId: parent.id, canceledAt: null },
					})
				).map((notice) => notice.scheduleVersion),
			).toEqual([3]);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			const revoked = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(revoked?.getStatus()).toBe(403);
		} finally {
			await db.customerSchedule.deleteMany({
				where: {
					id: { in: [parent.id, ...(replacementId ? [replacementId] : [])] },
				},
			});
			expect(
				await db.customerScheduleOccurrenceEdit.count({
					where: { parentScheduleId: parent.id },
				}),
			).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	}, 30000);
	test("single occurrence edits retain creator scope across participation and revocation", async () => {
		const row = await company();
		const creator = `${namespace}-occurrence-edit-creator`;
		const schedules = new CustomerSchedulesService(db);
		let parentId: string | undefined;
		let replacementId: string | undefined;
		try {
			await db.user.create({
				data: {
					id: creator,
					name: "Isolated occurrence creator",
					email: `${creator}@example.test`,
				},
			});
			const parent = await db.customerSchedule.create({
				data: {
					companyId: row.id,
					createdById: creator,
					requestId: randomUUID(),
					inputHash: "cross-role-edit",
					title: "Foreign series",
					startsAt: new Date("2030-01-01T00:00:00Z"),
					endsAt: new Date("2030-01-02T00:00:00Z"),
					timezone: "Asia/Shanghai",
					recurrence: { unit: "DAY", interval: 1, until: "2030-01-03" },
					participants: { create: { userId: actor } },
				},
			});
			parentId = parent.id;
			const input = {
				companyId: row.id,
				scheduleId: parent.id,
				version: 1,
				occurrenceIndex: 1,
				requestId: randomUUID(),
				title: "Foreign occurrence edited",
				description: null,
				startsAt: "2030-01-05T00:00:00Z",
				endsAt: "2030-01-06T00:00:00Z",
				isAllDay: true,
				timezone: "Asia/Shanghai",
				recurrence: null,
				participantIds: [actor],
			};
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "update", scope: "own" },
					],
				},
			});
			expect(
				(
					await schedules.detail(actor, {
						companyId: row.id,
						scheduleId: parent.id,
					})
				).canEdit,
			).toBe(false);
			const ownDenied = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(ownDenied?.getStatus()).toBe(404);
			expect(
				await db.customerScheduleOccurrenceEdit.count({
					where: { parentScheduleId: parent.id },
				}),
			).toBe(0);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "update", scope: "all" },
					],
				},
			});
			expect(
				(
					await schedules.detail(actor, {
						companyId: row.id,
						scheduleId: parent.id,
					})
				).canEdit,
			).toBe(true);
			const assignDenied = await schedules
				.update(actor, { ...input, participantIds: [actor, creator] })
				.then(
					() => null,
					(error) => error,
				);
			expect(assignDenied?.getStatus()).toBe(403);
			const result = await schedules.update(actor, input);
			replacementId = result.id;
			expect(
				(
					await db.customerSchedule.findUniqueOrThrow({
						where: { id: result.id },
					})
				).createdById,
			).toBe(creator);
			expect(await schedules.update(actor, input)).toEqual(result);
			await db.customerScheduleParticipant.deleteMany({
				where: { scheduleId: parent.id, userId: actor },
			});
			const unlinked = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(unlinked?.getStatus()).toBe(404);
			expect(
				(
					await schedules.detail(actor, {
						companyId: row.id,
						scheduleId: result.id,
					})
				).occurrenceEdit,
			).toBeUndefined();
			await db.customerScheduleParticipant.create({
				data: { scheduleId: parent.id, userId: actor },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			const revoked = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(revoked?.getStatus()).toBe(403);
			await db.customerScheduleParticipant.deleteMany({
				where: { scheduleId: parent.id, userId: actor },
			});
			await db.customerResourceShare.create({
				data: {
					companyId: row.id,
					recipientId: actor,
					kind: "CALENDAR",
					grantedById: actor,
				},
			});
			const sharedWithoutUpdate = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(sharedWithoutUpdate?.getStatus()).toBe(403);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "update", scope: "own" },
					],
				},
			});
			const sharedOwnScope = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(sharedOwnScope?.getStatus()).toBe(404);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "update", scope: "all" },
					],
				},
			});
			expect(await schedules.update(actor, input)).toEqual(result);
			await db.customerResourceShare.deleteMany({
				where: { companyId: row.id, recipientId: actor, kind: "CALENDAR" },
			});
			const withdrawnShare = await schedules.update(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(withdrawnShare?.getStatus()).toBe(404);
			expect(
				await db.accessAudit.count({
					where: {
						targetId: parent.id,
						action: "customer_schedule.update_occurrence",
					},
				}),
			).toBe(1);
		} finally {
			await db.customerResourceShare.deleteMany({
				where: { companyId: row.id, recipientId: actor, kind: "CALENDAR" },
			});
			await db.customerSchedule.deleteMany({
				where: {
					id: {
						in: [parentId, replacementId].filter((id): id is string =>
							Boolean(id),
						),
					},
				},
			});
			await db.user.deleteMany({ where: { id: creator } });
			expect(await db.user.count({ where: { id: creator } })).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	}, 30000);
	test("single occurrence cancellation intersects creator scope with participation and customer access", async () => {
		const row = await company();
		const creator = `${namespace}-schedule-creator`;
		const scheduleService = new CustomerSchedulesService(db);
		let scheduleId: string | undefined;
		try {
			await db.user.create({
				data: {
					id: creator,
					name: "Isolated schedule creator",
					email: `${creator}@example.test`,
				},
			});
			const schedule = await db.customerSchedule.create({
				data: {
					companyId: row.id,
					createdById: creator,
					requestId: randomUUID(),
					inputHash: "scope-fixture",
					title: "Cross-role occurrence",
					startsAt: new Date("2030-01-01T00:00:00Z"),
					endsAt: new Date("2030-01-02T00:00:00Z"),
					timezone: "Asia/Shanghai",
					recurrence: { unit: "DAY", interval: 1, until: "2030-01-03" },
					participants: { create: { userId: actor } },
				},
			});
			scheduleId = schedule.id;
			const input = {
				companyId: row.id,
				scheduleId: schedule.id,
				version: 1,
				occurrenceIndex: 1,
			};
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "delete", scope: "own" },
					],
				},
			});
			expect(
				(
					await scheduleService.detail(actor, {
						companyId: row.id,
						scheduleId: schedule.id,
					})
				).canCancel,
			).toBe(false);
			const denied = await scheduleService.cancel(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(denied?.getStatus()).toBe(404);
			expect(
				(
					await db.customerSchedule.findUniqueOrThrow({
						where: { id: schedule.id },
					})
				).excludedOccurrences,
			).toEqual([]);
			expect(
				await db.accessAudit.count({ where: { targetId: schedule.id } }),
			).toBe(0);
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "followup", action: "delete", scope: "all" },
					],
				},
			});
			expect(
				(
					await scheduleService.detail(actor, {
						companyId: row.id,
						scheduleId: schedule.id,
					})
				).canCancel,
			).toBe(true);
			expect(await scheduleService.cancel(actor, input)).toEqual({
				id: schedule.id,
				version: 2,
				canceledAt: null,
			});
			await db.customerScheduleParticipant.deleteMany({
				where: { scheduleId: schedule.id, userId: actor },
			});
			const unlinked = await scheduleService
				.cancel(actor, { ...input, version: 2, occurrenceIndex: 2 })
				.then(
					() => null,
					(error) => error,
				);
			expect(unlinked?.getStatus()).toBe(404);
			expect(
				(
					await db.customerSchedule.findUniqueOrThrow({
						where: { id: schedule.id },
					})
				).excludedOccurrences,
			).toEqual([1]);
			await db.customerScheduleParticipant.create({
				data: { scheduleId: schedule.id, userId: actor },
			});
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [{ resource: "followup", action: "delete", scope: "all" }],
				},
			});
			const unreadable = await scheduleService.cancel(actor, input).then(
				() => null,
				(error) => error,
			);
			expect(unreadable?.getStatus()).toBe(403);
			expect(
				await db.accessAudit.count({
					where: {
						targetId: schedule.id,
						action: "customer_schedule.cancel_occurrence",
					},
				}),
			).toBe(1);
		} finally {
			if (scheduleId)
				await db.customerSchedule.deleteMany({ where: { id: scheduleId } });
			await db.user.deleteMany({ where: { id: creator } });
			expect(await db.user.count({ where: { id: creator } })).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("claim persists ownership once and enforces the actor calendar limit", async () => {
		const first = await company();
		const second = await company();
		const claimGrants = [
			...grants,
			{ resource: "customer_pool", action: "read", scope: "all" },
			{ resource: "customer_pool", action: "claim", scope: "all" },
		];
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: claimGrants },
			});
			await db.company.updateMany({
				where: { id: { in: [first.id, second.id] } },
				data: {
					poolState: "PUBLIC",
					ownerId: null,
					poolEnteredAt: new Date(),
					poolVersion: 2,
				},
			});
			await db.customerPoolClaimLimit.create({
				data: { userId: actor, quantity: 1, period: "DAY" },
			});
			const input = {
				companyId: first.id,
				version: 2,
				requestId: randomUUID(),
			};
			const receipt = await service.claim(actor, input);
			expect(receipt.kind).toBe("CLAIM");
			expect(await service.claim(actor, input)).toEqual(receipt);
			expect(
				await db.company.findUnique({
					where: { id: first.id },
					select: { ownerId: true, poolState: true, poolVersion: true },
				}),
			).toEqual({ ownerId: actor, poolState: "PRIVATE", poolVersion: 3 });
			await expect(
				service.claim(actor, {
					companyId: second.id,
					version: 2,
					requestId: randomUUID(),
				}),
			).rejects.toThrow("领取上限");
			expect(
				await db.customerPoolEvent.count({ where: { companyId: first.id } }),
			).toBe(1);
			expect(
				await db.customerPoolEvent.count({ where: { companyId: second.id } }),
			).toBe(0);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			await expect(service.claim(actor, input)).rejects.toThrow("领取的权限");
		} finally {
			await db.customerPoolClaimLimit.deleteMany({ where: { userId: actor } });
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test(
		"real password login cookies enforce uploads and transactional claim routes",
		async () => {
			const foreignScheduleCreator = `${namespace}-http-schedule-creator`;
			const { auth: runtimeAuth } = await import("@crm/auth");
			const row = await company();
			const root = await mkdtemp(join(tmpdir(), "crm-upload-auth-"));
			const previousRoot = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			const workspace = await db.organization.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
			});
			process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
			const password = randomUUID();
			let archiveThreadId: string | undefined;
			let archivedAttachmentId: string | undefined;
			let httpTemplateId: string | undefined;
			let httpGenerationDealId: string | undefined;
			let httpGenerationOrderId: string | undefined;
			let app: INestApplication | undefined;
			try {
				await db.account.create({
					data: {
						id: `${actor}-credential`,
						accountId: actor,
						userId: actor,
						providerId: "credential",
						password: await hashPassword(password),
					},
				});
				const unusedServices = await Promise.all(
					[
						["customer-analysis.service", "CustomerAnalysisService"],
						[
							"customer-duplicate-search-preferences.service",
							"CustomerDuplicateSearchPreferencesService",
						],
						[
							"customer-list-preferences.service",
							"CustomerListPreferencesService",
						],
						[
							"customer-duplicate-search.service",
							"CustomerDuplicateSearchService",
						],
						["companies.service", "CompaniesService"],
						["customer-follows.service", "CustomerFollowsService"],
						[
							"customer-following-members.service",
							"CustomerFollowingMembersService",
						],
						["customer-segments.service", "CustomerSegmentsService"],
						["customer-monitor.service", "CustomerMonitorService"],
						["customer-export.service", "CustomerExportService"],
						["customer-history.service", "CustomerHistoryService"],
						[
							"customer-sales-analytics.service",
							"CustomerSalesAnalyticsService",
						],
						[
							"customer-communication-analytics.service",
							"CustomerCommunicationAnalyticsService",
						],
					].map(async ([file, name]) => ({
						provide: (await import(`../src/companies/${file}`))[name ?? ""],
						useValue: {},
					})),
				);
				const scheduleServices = await Promise.all(
					[
						[
							"customer-schedule-editor-preferences.service",
							"CustomerScheduleEditorPreferencesService",
						],
						[
							"customer-schedule-notices.service",
							"CustomerScheduleNoticesService",
						],
						["customer-schedules.service", "CustomerSchedulesService"],
					].map(
						async ([file, name]) =>
							(await import(`../src/companies/${file}`))[name ?? ""],
					),
				);
				const uploadService = new CustomerDocumentUploadService(db);
				const committedResponseFailures = { single: 0, folder: 0 };
				const uncertainUploads = new Proxy(uploadService, {
					get(target, property, receiver) {
						if (property === "commit")
							return async (
								...args: Parameters<CustomerDocumentUploadService["commit"]>
							) => {
								await target.commit(...args);
								committedResponseFailures.single++;
								throw new Error("Injected committed upload response failure");
							};
						if (property === "commitFolder")
							return async (
								...args: Parameters<
									CustomerDocumentUploadService["commitFolder"]
								>
							) => {
								await target.commitFolder(...args);
								committedResponseFailures.folder++;
								throw new Error("Injected committed folder response failure");
							};
						const value = Reflect.get(target, property, receiver);
						return typeof value === "function" ? value.bind(target) : value;
					},
				});
				let archiveTransactions = 0;
				const uncertainArchives = new CustomerDocumentMailArchiveService(
					new Proxy(db, {
						get(target, property, receiver) {
							if (property === "$transaction")
								return async (operation: unknown, options: unknown) => {
									archiveTransactions++;
									const result = await Reflect.apply(
										target.$transaction,
										target,
										[operation, options],
									);
									if (archiveTransactions === 2)
										throw new Error(
											"Injected committed archive response failure",
										);
									return result;
								};
							return Reflect.get(target, property, receiver);
						},
					}),
				);
				const module = await Test.createTestingModule({
					imports: [
						BetterAuthModule.forRoot({ auth: runtimeAuth }),
						TRPCModule.forRoot({
							basePath: "/api/trpc",
							context: TrpcContext,
							globalMiddlewares: [DomainErrorMiddleware],
						}),
					],
					controllers: [
						SalesOrderDocumentTemplatesController,
						SalesOrderDocumentGenerationController,
						CustomerDocumentUploadController,
						CustomerDocumentMailArchiveController,
						CustomerDocumentController,
					],
					providers: [
						CompaniesRouter,
						CustomerBulkFieldsService,
						CustomerBulkFollowUpService,
						ActivityStampService,
						CustomerPoolRouter,
						CustomerGroupsService,
						CustomerResourceSharingRouter,
						CustomerResourceSharingService,
						CustomerOwnershipRouter,
						MailOwnerTransferService,
						CustomerOwnerTargetsService,
						CustomerOwnerTransferService,
						TrpcContext,
						AuthMiddleware,
						DomainErrorMiddleware,
						AccessService,
						{ provide: DATABASE, useValue: scopedDatabase(db, currentAccess) },
						{
							provide: CustomerPoolTransitionsService,
							useValue: new CustomerPoolTransitionsService(
								scopedDatabase(db, currentAccess),
							),
						},
						...unusedServices,
						...scheduleServices,
						CustomerDocumentsService,
						SalesOrderDocumentTemplatesService,
						SalesOrderDocumentGenerationService,
						ShipmentsService,
						{
							provide: CustomerDocumentMailArchiveService,
							useValue: uncertainArchives,
						},
						{
							provide: CustomerDocumentUploadService,
							useValue: uncertainUploads,
						},
					],
				}).compile();
				app = module.createNestApplication(new ExpressAdapter(), {
					logger: false,
				});
				const requestOnce = (
					url: string,
					options: {
						method: string;
						headers: Record<string, string>;
						body: string;
						signal: AbortSignal;
					},
				) =>
					new Promise<globalThis.Response>((resolve, reject) => {
						const client = request(
							url,
							{
								method: options.method,
								headers: {
									...options.headers,
									"content-length": String(Buffer.byteLength(options.body)),
								},
								signal: options.signal,
								agent: false,
							},
							(incoming) => {
								const chunks: Buffer[] = [];
								incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
								incoming.once("error", reject);
								incoming.once("end", () =>
									resolve(
										new Response(Buffer.concat(chunks), {
											status: incoming.statusCode,
										}),
									),
								);
							},
						);
						client.once("error", reject);
						client.end(options.body);
					});
				let droppedArchiveResponses = 0;
				let droppedGenerationResponses = 0;
				let droppedTemplateDeleteResponses = 0;
				let droppedTemplateEditResponses = 0;
				let droppedOccurrenceEditResponses = 0;
				app.use((request: Request, response: Response, next: () => void) => {
					const dropResponse = (record: () => void) => {
						let dropped = false;
						response.end = () => {
							if (!dropped) {
								dropped = true;
								record();
								response.socket?.destroy();
							}
							return response;
						};
					};
					if (
						request.headers["x-fixture-drop-template-edit-response"] ===
							"once" &&
						request.path.endsWith("/edit-cells")
					) {
						dropResponse(() => {
							droppedTemplateEditResponses++;
						});
					}
					if (
						request.headers["x-fixture-drop-occurrence-edit-response"] ===
							"once" &&
						request.path === "/api/trpc/companies.updateSchedule"
					) {
						dropResponse(() => {
							droppedOccurrenceEditResponses++;
						});
					}
					if (
						request.headers["x-fixture-drop-template-delete-response"] ===
							"once" &&
						request.method === "DELETE" &&
						request.path.startsWith("/api/order-document-templates/")
					) {
						dropResponse(() => {
							droppedTemplateDeleteResponses++;
						});
					}
					if (
						request.headers["x-fixture-drop-generation-response"] === "once" &&
						request.path.endsWith("/generate")
					) {
						dropResponse(() => {
							droppedGenerationResponses++;
						});
					}
					if (
						request.headers["x-fixture-drop-archive-response"] === "once" &&
						request.path.endsWith("/archive-mail")
					) {
						dropResponse(() => {
							droppedArchiveResponses++;
						});
					}
					next();
				});
				await app.listen(0, "127.0.0.1");
				const base = await app.getUrl();
				const upload = (
					cookie?: string,
					publicPool = false,
					folder = false,
				) => {
					const body = new FormData();
					body.append(
						"file",
						new Blob(["authenticated-content"]),
						folder ? "proof/nested/authenticated.txt" : "authenticated.txt",
					);
					return fetch(
						`${base}/api/customer-documents/${publicPool ? "public" : "private"}/${row.id}${folder ? "/folder" : ""}`,
						{
							method: "POST",
							headers: cookie ? { cookie } : {},
							body,
						},
					);
				};
				expect((await upload()).status).toBe(401);
				const login = await fetch(`${base}/api/auth/sign-in/email`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						origin: runtimeAuth.options.baseURL ?? "http://localhost:3001",
					},
					body: JSON.stringify({ email: `${actor}@example.test`, password }),
				});
				expect(login.status).toBe(200);
				const cookie = login.headers
					.getSetCookie()
					.map((value) => value.split(";")[0])
					.join("; ");
				expect(cookie.length).toBeGreaterThan(0);
				const bulkFirst = await company();
				const bulkSecond = await company();
				const bulkInput = {
					companyIds: [bulkFirst.id, bulkSecond.id],
					field: "customerStarRating",
					value: 4,
				};
				const bulkRequest = (input: unknown, sessionCookie?: string) =>
					fetch(`${base}/api/trpc/companies.applyBulkField`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(input),
					});
				const bulkRows = () =>
					db.company.findMany({
						where: { id: { in: bulkInput.companyIds } },
						orderBy: { id: "asc" },
						select: { id: true, customerStarRating: true },
					});
				const bulkHistory = () =>
					db.customerHistoryEvent.count({
						where: { companyId: { in: bulkInput.companyIds } },
					});
				const originalBulkRows = await bulkRows();
				expect((await bulkRequest(bulkInput)).status).toBe(401);
				expect((await bulkRequest(bulkInput, cookie)).status).toBe(403);
				expect(await bulkRows()).toEqual(originalBulkRows);
				expect(await bulkHistory()).toBe(0);
				try {
					await db.accessRole.update({
						where: { id: roleId },
						data: {
							grants: [
								...grants,
								{ resource: "company", action: "update", scope: "own" },
							],
						},
					});
					expect(
						(
							await bulkRequest(
								{ ...bulkInput, companyIds: [bulkFirst.id, bulkFirst.id] },
								cookie,
							)
						).status,
					).toBe(400);
					expect(
						(await bulkRequest({ ...bulkInput, value: 99 }, cookie)).status,
					).toBe(400);
					expect(
						(await bulkRequest({ ...bulkInput, ownerId: actor }, cookie))
							.status,
					).toBe(400);
					expect((await bulkRequest(bulkInput, cookie)).status).toBe(200);
					expect(
						(await bulkRows()).every((item) => item.customerStarRating === 4),
					).toBe(true);
					expect(await bulkHistory()).toBe(2);
					expect((await bulkRequest(bulkInput, cookie)).status).toBe(200);
					expect(await bulkHistory()).toBe(2);
					const bulkType = await db.customerBusinessType.create({
						data: { name: `http-type-${randomUUID()}`.slice(0, 32) },
					});
					const bulkStage = await db.customerStage.create({
						data: {
							name: `http-stage-${randomUUID()}`.slice(0, 32),
							color: "#0A6AFF",
						},
					});
					try {
						for (const change of [
							{ field: "purchaseIntent", value: "HIGH" },
							{ field: "annualPurchaseBand", value: "USD_OVER_5M" },
							{ field: "businessTypeId", value: bulkType.id },
							{ field: "customerStageId", value: bulkStage.id },
						]) {
							const input = { companyIds: bulkInput.companyIds, ...change };
							expect((await bulkRequest(input, cookie)).status).toBe(200);
							const rows = await db.company.findMany({
								where: { id: { in: bulkInput.companyIds } },
								select: {
									purchaseIntent: true,
									annualPurchaseBand: true,
									businessTypeId: true,
									customerStageId: true,
								},
							});
							expect(
								rows.every(
									(item) => Reflect.get(item, change.field) === change.value,
								),
							).toBe(true);
							const count = await bulkHistory();
							expect((await bulkRequest(input, cookie)).status).toBe(200);
							expect(await bulkHistory()).toBe(count);
						}
						expect(await bulkHistory()).toBe(10);
						for (const field of ["businessTypeId", "customerStageId"]) {
							expect(
								(
									await bulkRequest(
										{
											companyIds: bulkInput.companyIds,
											field,
											value: randomUUID(),
										},
										cookie,
									)
								).status,
							).toBe(404);
						}
						expect(await bulkHistory()).toBe(10);
					} finally {
						await db.company.updateMany({
							where: { id: { in: bulkInput.companyIds } },
							data: { businessTypeId: null, customerStageId: null },
						});
						await db.customerBusinessType.delete({
							where: { id: bulkType.id },
						});
						await db.customerStage.delete({ where: { id: bulkStage.id } });
					}
					await db.company.update({
						where: { id: bulkSecond.id },
						data: {
							poolState: "PUBLIC",
							ownerId: null,
							poolEnteredAt: new Date(),
							poolVersion: 2,
						},
					});
					expect(
						(await bulkRequest({ ...bulkInput, value: 5 }, cookie)).status,
					).toBe(404);
					expect(
						(await bulkRows()).every((item) => item.customerStarRating === 4),
					).toBe(true);
					expect(await bulkHistory()).toBe(10);
					await db.accessRole.update({
						where: { id: roleId },
						data: { grants },
					});
					expect(
						(
							await bulkRequest(
								{ ...bulkInput, companyIds: [bulkFirst.id], value: 5 },
								cookie,
							)
						).status,
					).toBe(403);
					expect(await bulkHistory()).toBe(10);
				} finally {
					await db.accessRole.update({
						where: { id: roleId },
						data: { grants },
					});
				}
				const templateBook = new ExcelJS.Workbook();
				templateBook.addWorksheet("PI").getCell("A1").value =
					"HTTP template fixture";
				const templateBytes = Buffer.from(
					await templateBook.xlsx.writeBuffer(),
				);
				const templateInput = {
					requestId: randomUUID(),
					name: "HTTP PI fixture",
					bindings: { sheet: "PI", cells: { A1: "order.number" } },
				};
				const uploadTemplate = (
					metadata: unknown,
					sessionCookie?: string,
					workbookBytes: Uint8Array = templateBytes,
				) => {
					const body = new FormData();
					body.append("metadata", JSON.stringify(metadata));
					body.append(
						"file",
						new Blob([Uint8Array.from(workbookBytes).buffer]),
						"PI.xlsx",
					);
					return fetch(`${base}/api/order-document-templates`, {
						method: "POST",
						headers: sessionCookie ? { cookie: sessionCookie } : {},
						body,
					});
				};
				expect(
					(await fetch(`${base}/api/order-document-templates`)).status,
				).toBe(401);
				expect((await uploadTemplate(templateInput)).status).toBe(401);
				expect(
					(
						await uploadTemplate(
							{ ...templateInput, ownerId: "forged" },
							cookie,
						)
					).status,
				).toBe(400);
				const savedTemplateResponse = await uploadTemplate(
					templateInput,
					cookie,
				);
				expect(savedTemplateResponse.status).toBe(201);
				const templateReceipt = z
					.object({
						id: z.string(),
						revisionId: z.string(),
						version: z.number(),
					})
					.parse(await savedTemplateResponse.json());
				httpTemplateId = templateReceipt.id;
				const templateReplay = await uploadTemplate(templateInput, cookie);
				expect(templateReplay.status).toBe(201);
				expect(await templateReplay.json()).toEqual(templateReceipt);
				expect(
					await db.salesOrderDocumentTemplateVersion.count({
						where: { templateId: httpTemplateId },
					}),
				).toBe(1);
				const duplicateTemplateBody = new FormData();
				duplicateTemplateBody.append(
					"metadata",
					JSON.stringify({ ...templateInput, requestId: randomUUID() }),
				);
				duplicateTemplateBody.append(
					"file",
					new Blob([templateBytes]),
					"PI.xlsx",
				);
				duplicateTemplateBody.append(
					"file",
					new Blob([templateBytes]),
					"Other.xlsx",
				);
				expect(
					(
						await fetch(`${base}/api/order-document-templates`, {
							method: "POST",
							headers: { cookie },
							body: duplicateTemplateBody,
							signal: AbortSignal.timeout(5000),
						})
					).status,
				).toBe(400);
				const invalidTemplateBody = new FormData();
				invalidTemplateBody.append(
					"metadata",
					JSON.stringify({ ...templateInput, requestId: randomUUID() }),
				);
				invalidTemplateBody.append(
					"file",
					new Blob(["not a workbook"]),
					"PI.xlsx",
				);
				expect(
					(
						await fetch(`${base}/api/order-document-templates`, {
							method: "POST",
							headers: { cookie },
							body: invalidTemplateBody,
							signal: AbortSignal.timeout(5000),
						})
					).status,
				).toBe(400);
				expect(
					await db.salesOrderDocumentTemplateVersion.count({
						where: { templateId: httpTemplateId },
					}),
				).toBe(1);
				const templateUrl = `${base}/api/order-document-templates/${httpTemplateId}/versions/1`;
				const templateDownload = await fetch(templateUrl, {
					headers: { cookie },
				});
				expect(templateDownload.status).toBe(200);
				expect(templateDownload.headers.get("cache-control")).toBe(
					"private, no-store",
				);
				expect(Buffer.from(await templateDownload.arrayBuffer())).toEqual(
					templateBytes,
				);
				const templateMetadata = await fetch(`${templateUrl}/metadata`, {
					headers: { cookie },
				});
				expect(templateMetadata.status).toBe(200);
				expect(templateMetadata.headers.get("cache-control")).toBe(
					"private, no-store",
				);
				const metadataBody = z
					.object({
						filename: z.string(),
						version: z.number(),
						sha256: z.string().regex(/^[0-9a-f]{64}$/),
						bindings: z.object({
							sheet: z.string(),
							cells: z.record(z.string(), z.string()),
						}),
					})
					.parse(await templateMetadata.json());
				expect(metadataBody.version).toBe(1);
				expect(metadataBody.bindings.cells.A1).toBe("order.number");
				expect((await fetch(`${templateUrl}/metadata`)).status).toBe(401);
				expect((await fetch(templateUrl)).status).toBe(401);
				const webTemplateInput = {
					...templateInput,
					requestId: randomUUID(),
					name: "HTTP web edit fixture",
				};
				const linkedBook = new ExcelJS.Workbook();
				await linkedBook.xlsx.load(Uint8Array.from(templateBytes).buffer);
				linkedBook.getWorksheet("PI")!.getCell("C1").value = {
					formula: "'[1]Data'!A1",
					result: 7,
				};
				const linkedZip = await JSZip.loadAsync(
					Buffer.from(await linkedBook.xlsx.writeBuffer()),
				);
				const externalPart =
					'<externalLink xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><externalBook r:id="rId1"><sheetNames><sheetName val="Data"/></sheetNames></externalBook></externalLink>';
				const externalRelation =
					'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLinkPath" Target="file:///owned/http-source.xlsx" TargetMode="External"/></Relationships>';
				linkedZip.file("xl/externalLinks/externalLink1.xml", externalPart);
				linkedZip.file(
					"xl/externalLinks/_rels/externalLink1.xml.rels",
					externalRelation,
				);
				for (const [path, marker, addition] of [
					[
						"xl/workbook.xml",
						"<calcPr",
						'<externalReferences><externalReference r:id="rIdOwned"/></externalReferences><calcPr',
					],
					[
						"xl/_rels/workbook.xml.rels",
						"</Relationships>",
						'<Relationship Id="rIdOwned" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/externalLink" Target="externalLinks/externalLink1.xml"/></Relationships>',
					],
					[
						"[Content_Types].xml",
						"</Types>",
						'<Override PartName="/xl/externalLinks/externalLink1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.externalLink+xml"/></Types>',
					],
				] as const) {
					const xml = await linkedZip.file(path)?.async("string");
					if (!xml?.includes(marker))
						throw Error("HTTP linked workbook fixture metadata missing");
					linkedZip.file(path, xml.replace(marker, addition));
				}
				const linkedBytes = await linkedZip.generateAsync({
					type: "nodebuffer",
				});
				const webTemplateCreate = await uploadTemplate(
					webTemplateInput,
					cookie,
					linkedBytes,
				);
				expect(webTemplateCreate.status).toBe(201);
				const webTemplate = z
					.object({ id: z.string() })
					.parse(await webTemplateCreate.json());
				const linkedStructureRequestId = randomUUID();
				const webEditInput = {
					requestId: randomUUID(),
					expectedVersion: 1,
					name: "HTTP edited template",
					edits: [
						{ sheet: "PI", address: "A1", value: "=literal" },
						{
							sheet: "PI",
							address: "A2",
							value: { formula: "SUM(1,2)" },
							style: { bold: true, textColor: "#ff0000", numberFormat: "0.00" },
						},
						{
							sheet: "PI",
							address: "A3",
							style: {
								italic: true,
								rowHeight: 36,
								columnWidth: 24,
								borders: {
									left: { style: "thick", color: "#ff0000" },
									bottom: null,
								},
							},
						},
					],
				};
				const editUrl = `${base}/api/order-document-templates/${webTemplate.id}/edit-cells`;
				const webEdit = (body: unknown, sessionCookie?: string) =>
					fetch(editUrl, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				try {
					expect((await webEdit(webEditInput)).status).toBe(401);
					const gridUrl = `${base}/api/order-document-templates/${webTemplate.id}/versions/1/grid`;
					const readTemplateGrid = (body: unknown, sessionCookie?: string) =>
						fetch(gridUrl, {
							method: "POST",
							headers: {
								"content-type": "application/json",
								...(sessionCookie ? { cookie: sessionCookie } : {}),
							},
							body: JSON.stringify(body),
						});
					expect((await readTemplateGrid({})).status).toBe(401);
					expect(
						(await readTemplateGrid({ columnCount: 21 }, cookie)).status,
					).toBe(400);
					expect(
						(await readTemplateGrid({ requestId: randomUUID() }, cookie))
							.status,
					).toBe(400);
					const templateGridResponse = await readTemplateGrid({}, cookie);
					expect(templateGridResponse.status).toBe(200);
					expect(templateGridResponse.headers.get("cache-control")).toBe(
						"private, no-store",
					);
					const linkedGridSchema = z.object({
						rows: z.array(
							z.object({
								cells: z.array(
									z.object({
										address: z.string(),
										text: z.string(),
										formula: z.string().nullable(),
									}),
								),
							}),
						),
						sha256: z.string().regex(/^[0-9a-f]{64}$/),
						version: z.number(),
					});
					const originalGrid = linkedGridSchema.parse(
						await templateGridResponse.json(),
					);
					expect(originalGrid.rows[0]?.cells[0]?.text).toBe(
						"HTTP template fixture",
					);
					expect(originalGrid.version).toBe(1);
					expect(
						originalGrid.rows
							.flatMap((row) => row.cells)
							.find((cell) => cell.address === "C1")?.formula,
					).toBe("'[1]Data'!A1");
					const linkedMetadataUrl = `${base}/api/order-document-templates/${webTemplate.id}/versions/1/metadata`;
					expect((await fetch(linkedMetadataUrl)).status).toBe(401);
					const linkedMetadataResponse = await fetch(linkedMetadataUrl, {
						headers: { cookie },
					});
					expect(linkedMetadataResponse.status).toBe(200);
					expect(linkedMetadataResponse.headers.get("cache-control")).toBe(
						"private, no-store",
					);
					expect(
						z
							.object({ sha256: z.string(), version: z.number() })
							.parse(await linkedMetadataResponse.json()),
					).toEqual({ sha256: originalGrid.sha256, version: 1 });
					expect(
						(await webEdit({ ...webEditInput, templateId: "forged" }, cookie))
							.status,
					).toBe(400);
					expect(
						(
							await webEdit(
								{
									...webEditInput,
									edits: [webEditInput.edits[0], webEditInput.edits[0]],
								},
								cookie,
							)
						).status,
					).toBe(400);
					await db.salesOrderDocumentTemplate.update({
						where: { id: webTemplate.id },
						data: { ownerId: "unreadable-fixture-owner" },
					});
					expect((await webEdit(webEditInput, cookie)).status).toBe(404);
					expect((await readTemplateGrid({}, cookie)).status).toBe(404);
					expect(
						(await fetch(linkedMetadataUrl, { headers: { cookie } })).status,
					).toBe(404);
					await db.salesOrderDocumentTemplate.update({
						where: { id: webTemplate.id },
						data: { ownerId: actor },
					});
					const disconnectedEdit = await requestOnce(editUrl, {
						method: "POST",
						headers: {
							cookie,
							"content-type": "application/json",
							"x-fixture-drop-template-edit-response": "once",
						},
						body: JSON.stringify(webEditInput),
						signal: AbortSignal.timeout(10000),
					})
						.then((response) => response.json())
						.then(
							() => "complete",
							() => "disconnected",
						);
					expect(disconnectedEdit).toBe("disconnected");
					expect(droppedTemplateEditResponses).toBe(1);
					const restoredEdit = await webEdit(webEditInput, cookie);
					expect(restoredEdit.status).toBe(201);
					expect(restoredEdit.headers.get("cache-control")).toBe(
						"private, no-store",
					);
					expect(
						z.object({ version: z.number() }).parse(await restoredEdit.json())
							.version,
					).toBe(2);
					expect(
						await db.salesOrderDocumentTemplateVersion.count({
							where: { templateId: webTemplate.id },
						}),
					).toBe(2);
					expect(
						await db.accessAudit.count({
							where: {
								action: "sales_order_document_template.save",
								targetId: webEditInput.requestId,
							},
						}),
					).toBe(1);
					const editedGridResponse = await fetch(
						gridUrl.replace("/versions/1/", "/versions/2/"),
						{
							method: "POST",
							headers: { cookie, "content-type": "application/json" },
							body: JSON.stringify({}),
						},
					);
					expect(editedGridResponse.status).toBe(200);
					const editedGrid = linkedGridSchema.parse(
						await editedGridResponse.json(),
					);
					expect(editedGrid.version).toBe(2);
					expect(editedGrid.sha256).not.toBe(originalGrid.sha256);
					expect(
						editedGrid.rows
							.flatMap((row) => row.cells)
							.find((cell) => cell.address === "C1")?.formula,
					).toBe("'[1]Data'!A1");
					const oldAsset = await fetch(
						`${base}/api/order-document-templates/${webTemplate.id}/versions/1`,
						{ headers: { cookie } },
					);
					expect(oldAsset.status).toBe(200);
					expect(
						Array.from(new Uint8Array(await oldAsset.arrayBuffer())),
					).toEqual(Array.from(linkedBytes));
					const newAsset = await fetch(
						`${base}/api/order-document-templates/${webTemplate.id}/versions/2`,
						{ headers: { cookie } },
					);
					expect(newAsset.status).toBe(200);
					const editedBook = new ExcelJS.Workbook();
					const editedBytes = await newAsset.arrayBuffer();
					const editedZip = await JSZip.loadAsync(editedBytes);
					expect(
						await editedZip
							.file("xl/externalLinks/externalLink1.xml")
							?.async("string"),
					).toBe(externalPart);
					expect(
						await editedZip
							.file("xl/externalLinks/_rels/externalLink1.xml.rels")
							?.async("string"),
					).toBe(externalRelation);
					await editedBook.xlsx.load(editedBytes);
					expect(editedBook.getWorksheet("PI")?.getCell("C1").formula).toBe(
						"'[1]Data'!A1",
					);
					expect(editedBook.getWorksheet("PI")?.getCell("A1").value).toBe(
						"=literal",
					);
					expect(editedBook.getWorksheet("PI")?.getCell("A2").formula).toBe(
						"SUM(1,2)",
					);
					expect(
						editedBook.getWorksheet("PI")?.getCell("A2").result,
					).toBeUndefined();
					expect(
						editedBook.getWorksheet("PI")?.getCell("A2").font,
					).toMatchObject({ bold: true, color: { argb: "FFFF0000" } });
					expect(editedBook.getWorksheet("PI")?.getCell("A2").numFmt).toBe(
						"0.00",
					);
					expect(editedBook.getWorksheet("PI")?.getCell("A3").value).toBeNull();
					expect(editedBook.getWorksheet("PI")?.getCell("A3").font.italic).toBe(
						true,
					);
					expect(
						editedBook.getWorksheet("PI")?.getCell("A3").border.left,
					).toMatchObject({ style: "thick", color: { argb: "FFFF0000" } });
					expect(editedBook.getWorksheet("PI")?.getRow(3).height).toBe(36);
					expect(editedBook.getWorksheet("PI")?.getColumn(1).width).toBe(24);
					expect(
						(
							await webEdit(
								{ ...webEditInput, requestId: randomUUID() },
								cookie,
							)
						).status,
					).toBe(409);
					expect(
						(
							await webEdit(
								{
									...webEditInput,
									edits: [{ ...webEditInput.edits[0], value: "changed" }],
								},
								cookie,
							)
						).status,
					).toBe(409);
					const linkedStructureUrl = `${base}/api/order-document-templates/${webTemplate.id}/edit-structure`;
					const linkedStructureInput = {
						requestId: linkedStructureRequestId,
						expectedVersion: 2,
						name: "HTTP linked structure",
						operations: [
							{
								sheet: "PI",
								axis: "ROW",
								action: "INSERT",
								position: 1,
								count: 2,
							},
						],
					};
					const saveLinkedStructure = (sessionCookie?: string) =>
						fetch(linkedStructureUrl, {
							method: "POST",
							headers: {
								"content-type": "application/json",
								...(sessionCookie ? { cookie: sessionCookie } : {}),
							},
							body: JSON.stringify(linkedStructureInput),
						});
					expect((await saveLinkedStructure()).status).toBe(401);
					const linkedStructureResponse = await saveLinkedStructure(cookie);
					expect(linkedStructureResponse.status).toBe(201);
					const linkedStructureReceipt = z
						.object({ version: z.number() })
						.parse(await linkedStructureResponse.json());
					expect(linkedStructureReceipt.version).toBe(3);
					const linkedStructureReplay = await saveLinkedStructure(cookie);
					expect(linkedStructureReplay.status).toBe(201);
					expect(
						z
							.object({ version: z.number() })
							.parse(await linkedStructureReplay.json()),
					).toEqual(linkedStructureReceipt);
					expect(
						await db.salesOrderDocumentTemplateVersion.count({
							where: { templateId: webTemplate.id },
						}),
					).toBe(3);
					const structuredAsset = await fetch(
						`${base}/api/order-document-templates/${webTemplate.id}/versions/3`,
						{ headers: { cookie } },
					);
					expect(structuredAsset.status).toBe(200);
					const structuredBytes = await structuredAsset.arrayBuffer();
					const structuredZip = await JSZip.loadAsync(structuredBytes);
					expect(
						await structuredZip
							.file("xl/externalLinks/externalLink1.xml")
							?.async("string"),
					).toBe(externalPart);
					expect(
						await structuredZip
							.file("xl/externalLinks/_rels/externalLink1.xml.rels")
							?.async("string"),
					).toBe(externalRelation);
					const structuredBook = new ExcelJS.Workbook();
					await structuredBook.xlsx.load(structuredBytes);
					expect(structuredBook.getWorksheet("PI")?.getCell("C3").formula).toBe(
						"'[1]Data'!A1",
					);
				} finally {
					await db.salesOrderDocumentTemplateVersion.deleteMany({
						where: { templateId: webTemplate.id },
					});
					await db.salesOrderDocumentTemplate.delete({
						where: { id: webTemplate.id },
					});
					await db.accessAudit.deleteMany({
						where: {
							targetId: {
								in: [
									webTemplateInput.requestId,
									webEditInput.requestId,
									linkedStructureRequestId,
								],
							},
						},
					});
				}
				const structureCreate = await uploadTemplate(
					{
						...templateInput,
						requestId: randomUUID(),
						name: "HTTP structure fixture",
					},
					cookie,
				);
				expect(structureCreate.status).toBe(201);
				const structureTemplate = z
					.object({ id: z.string() })
					.parse(await structureCreate.json());
				const structureUrl = `${base}/api/order-document-templates/${structureTemplate.id}/edit-structure`;
				const structureInput = {
					requestId: randomUUID(),
					expectedVersion: 1,
					name: "HTTP structure edited",
					operations: [
						{
							sheet: "PI",
							axis: "ROW",
							action: "INSERT",
							position: 1,
							count: 2,
						},
					],
				};
				const editStructure = (body: unknown, sessionCookie?: string) =>
					fetch(structureUrl, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				try {
					expect((await editStructure(structureInput)).status).toBe(401);
					const previewStructure = (body: unknown, sessionCookie?: string) =>
						fetch(
							`${base}/api/order-document-templates/${structureTemplate.id}/versions/1/structure-preview`,
							{
								method: "POST",
								headers: {
									"content-type": "application/json",
									...(sessionCookie ? { cookie: sessionCookie } : {}),
								},
								body: JSON.stringify(body),
							},
						);
					expect(
						(await previewStructure({ operations: structureInput.operations }))
							.status,
					).toBe(401);
					expect(
						(
							await previewStructure(
								{
									operations: structureInput.operations,
									grid: { columnCount: 21 },
								},
								cookie,
							)
						).status,
					).toBe(400);
					const previewResponse = await previewStructure(
						{ operations: structureInput.operations },
						cookie,
					);
					expect(previewResponse.status).toBe(200);
					expect(previewResponse.headers.get("cache-control")).toBe(
						"private, no-store",
					);
					const preview = z
						.object({
							sha256: z.string(),
							sourceSha256: z.string(),
							bindings: z.object({ cells: z.record(z.string(), z.string()) }),
							removedBindings: z.array(z.unknown()),
						})
						.parse(await previewResponse.json());
					expect(preview.bindings.cells.A3).toBe("order.number");
					expect(preview.removedBindings).toEqual([]);
					expect(preview.sha256).not.toBe(preview.sourceSha256);
					expect(
						await db.salesOrderDocumentTemplateVersion.count({
							where: { templateId: structureTemplate.id },
						}),
					).toBe(1);
					const removedPreviewResponse = await previewStructure(
						{
							operations: [
								{
									sheet: "PI",
									axis: "ROW",
									action: "DELETE",
									position: 1,
									count: 1,
								},
							],
						},
						cookie,
					);
					expect(removedPreviewResponse.status).toBe(200);
					expect(
						z
							.object({ removedBindings: z.array(z.unknown()) })
							.parse(await removedPreviewResponse.json()).removedBindings,
					).toHaveLength(1);
					expect(
						(
							await editStructure(
								{ ...structureInput, templateId: "forged" },
								cookie,
							)
						).status,
					).toBe(400);
					await db.salesOrderDocumentTemplate.update({
						where: { id: structureTemplate.id },
						data: { ownerId: "unreadable-fixture-owner" },
					});
					expect((await editStructure(structureInput, cookie)).status).toBe(
						404,
					);
					expect(
						(
							await previewStructure(
								{ operations: structureInput.operations },
								cookie,
							)
						).status,
					).toBe(404);
					await db.salesOrderDocumentTemplate.update({
						where: { id: structureTemplate.id },
						data: { ownerId: actor },
					});
					const changed = await editStructure(structureInput, cookie);
					expect(changed.status).toBe(201);
					expect(changed.headers.get("cache-control")).toBe(
						"private, no-store",
					);
					const receipt = await changed.json();
					expect(
						await (await editStructure(structureInput, cookie)).json(),
					).toEqual(receipt);
					expect(
						(
							await editStructure(
								{ ...structureInput, requestId: randomUUID() },
								cookie,
							)
						).status,
					).toBe(409);
					const changedAsset = await fetch(
						`${base}/api/order-document-templates/${structureTemplate.id}/versions/2`,
						{ headers: { cookie } },
					);
					expect(changedAsset.status).toBe(200);
					const savedStructureMetadata = await fetch(
						`${base}/api/order-document-templates/${structureTemplate.id}/versions/2/metadata`,
						{ headers: { cookie } },
					);
					expect(savedStructureMetadata.status).toBe(200);
					expect(
						z
							.object({ sha256: z.string() })
							.parse(await savedStructureMetadata.json()).sha256,
					).toBe(preview.sha256);
					const changedBook = new ExcelJS.Workbook();
					await changedBook.xlsx.load(await changedAsset.arrayBuffer());
					expect(changedBook.getWorksheet("PI")?.getCell("A3").value).toBe(
						"HTTP template fixture",
					);
					const removal = {
						...structureInput,
						requestId: randomUUID(),
						expectedVersion: 2,
						operations: [
							{
								sheet: "PI",
								axis: "ROW",
								action: "DELETE",
								position: 3,
								count: 1,
							},
						],
					};
					expect((await editStructure(removal, cookie)).status).toBe(400);
					expect(
						await db.salesOrderDocumentTemplateVersion.count({
							where: { templateId: structureTemplate.id },
						}),
					).toBe(2);
					expect(
						(
							await editStructure(
								{ ...removal, confirmRemovedBindings: true },
								cookie,
							)
						).status,
					).toBe(201);
				} finally {
					await db.salesOrderDocumentTemplateVersion.deleteMany({
						where: { templateId: structureTemplate.id },
					});
					await db.salesOrderDocumentTemplate.delete({
						where: { id: structureTemplate.id },
					});
				}
				await db.salesOrderDocumentTemplate.update({
					where: { id: httpTemplateId },
					data: { ownerId: "unreadable-fixture-owner" },
				});
				expect((await fetch(templateUrl, { headers: { cookie } })).status).toBe(
					404,
				);
				expect(
					(await fetch(`${templateUrl}/metadata`, { headers: { cookie } }))
						.status,
				).toBe(404);
				await db.salesOrderDocumentTemplate.update({
					where: { id: httpTemplateId },
					data: { ownerId: actor },
				});
				const archiveMail = (
					body: unknown,
					sessionCookie?: string,
					publicPool = false,
					companyId = row.id,
				) =>
					fetch(
						`${base}/api/customer-documents/${publicPool ? "public" : "private"}/${companyId}/archive-mail`,
						{
							method: "POST",
							headers: {
								"content-type": "application/json",
								...(sessionCookie ? { cookie: sessionCookie } : {}),
							},
							body: JSON.stringify(body),
						},
					);
				expect((await archiveMail({ attachmentId: "missing" })).status).toBe(
					401,
				);
				expect(
					(await archiveMail({ attachmentId: "missing" }, undefined, true))
						.status,
				).toBe(401);
				expect(
					(
						await archiveMail(
							{ attachmentId: "missing", source: "MAIL" },
							cookie,
						)
					).status,
				).toBe(400);
				const generationDeal = await db.deal.create({
					data: {
						name: "HTTP generation fixture",
						companyId: row.id,
						ownerId: actor,
					},
				});
				httpGenerationDealId = generationDeal.id;
				const generationOrder = await db.salesOrder.create({
					data: {
						companyId: generationDeal.companyId,
						orderNumber: `HTTP-${namespace}`,
						status: "CONFIRMED",
						approvalState: "APPROVED",
						dealId: generationDeal.id,
						totalAmount: "10.00",
					},
				});
				httpGenerationOrderId = generationOrder.id;
				const exportEdits = [
					{
						sheet: "PI",
						address: "A2",
						value: "HTTP export copy",
						style: { strike: true },
						merge: { endAddress: "B2", discardOtherValues: false },
						freeze: true,
					},
				];
				const exportPrintSettings = [
					{
						sheet: "PI",
						paperSize: "A4",
						header: "HTTP header",
						footer: null,
						rowBreaks: [20, 40],
					},
				];
				const generationInput = {
					requestId: randomUUID(),
					orderId: generationOrder.id,
					templateId: httpTemplateId,
					templateVersion: 1,
					edits: exportEdits,
					printSettings: exportPrintSettings,
					exportSteps: [
						{
							kind: "CELLS",
							edits: [
								{
									sheet: "PI",
									address: "A4",
									value: "Recovered ordered export",
								},
							],
						},
						{
							kind: "STRUCTURE",
							operations: [
								{
									sheet: "PI",
									axis: "ROW",
									action: "INSERT",
									position: 4,
									count: 1,
								},
							],
						},
					],
				};
				const generateOrderDocument = (body: unknown, sessionCookie?: string) =>
					fetch(`${base}/api/order-documents/${row.id}/generate`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				const filePreviewInput = {
					orderId: generationOrder.id,
					templateId: httpTemplateId,
					templateVersion: 1,
					edits: exportEdits,
					printSettings: exportPrintSettings,
				};
				const downloadPreview = (body: unknown, sessionCookie?: string) =>
					fetch(`${base}/api/order-documents/${row.id}/preview-file`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				const gridPreview = (body: unknown, sessionCookie?: string) =>
					fetch(`${base}/api/order-documents/${row.id}/preview-grid`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				expect((await gridPreview(filePreviewInput)).status).toBe(401);
				expect((await gridPreview(filePreviewInput, cookie)).status).toBe(403);
				expect((await downloadPreview(filePreviewInput)).status).toBe(401);
				expect((await downloadPreview(filePreviewInput, cookie)).status).toBe(
					403,
				);
				expect(
					(await downloadPreview({ ...filePreviewInput, format: "PDF" }))
						.status,
				).toBe(401);
				expect(
					(
						await downloadPreview(
							{ ...filePreviewInput, format: "PDF" },
							cookie,
						)
					).status,
				).toBe(403);
				const capabilityUrl = `${base}/api/order-documents/${row.id}/capabilities`;
				expect((await fetch(capabilityUrl)).status).toBe(401);
				expect(
					(await fetch(capabilityUrl, { headers: { cookie } })).status,
				).toBe(403);
				expect(
					(
						await downloadPreview(
							{ ...filePreviewInput, source: "SALES_ORDER" },
							cookie,
						)
					).status,
				).toBe(400);
				expect((await generateOrderDocument(generationInput)).status).toBe(401);
				const previewUrl = `${base}/api/order-documents/${row.id}/orders/${generationOrder.id}/preview`;
				expect((await fetch(previewUrl)).status).toBe(401);
				expect(
					(
						await generateOrderDocument(
							{ ...generationInput, source: "MANUAL" },
							cookie,
						)
					).status,
				).toBe(400);
				expect(
					(await generateOrderDocument(generationInput, cookie)).status,
				).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "update", scope: "own" },
							{ resource: "mail", action: "read", scope: "own" },
							{ resource: "mail", action: "download", scope: "own" },
						],
					},
				});
				const originalPdfConverter =
					process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
				delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
				try {
					expect(
						(
							await downloadPreview(
								{ ...filePreviewInput, format: "PDF" },
								cookie,
							)
						).status,
					).toBe(503);
					const capabilities = await fetch(capabilityUrl, {
						headers: { cookie },
					});
					expect(capabilities.status).toBe(200);
					expect(capabilities.headers.get("cache-control")).toBe(
						"private, no-store",
					);
					expect(await capabilities.json()).toEqual({ pdf: false });
					process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = process.execPath;
					const unrelatedConverter = await fetch(capabilityUrl, {
						headers: { cookie },
					});
					expect(unrelatedConverter.status).toBe(200);
					expect(await unrelatedConverter.json()).toEqual({ pdf: false });
					delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
					expect(
						(
							await generateOrderDocument(
								{ ...generationInput, format: "PDF" },
								cookie,
							)
						).status,
					).toBe(503);
					expect(
						(await gridPreview({ ...filePreviewInput, format: "PDF" }, cookie))
							.status,
					).toBe(400);
					expect(
						await db.salesOrderDocumentGeneration.count({
							where: { orderId: generationOrder.id },
						}),
					).toBe(0);
					expect(
						await db.customerDocument.count({
							where: { sourceOrderId: generationOrder.id },
						}),
					).toBe(0);
				} finally {
					if (originalPdfConverter === undefined)
						delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
					else
						process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH =
							originalPdfConverter;
				}
				if (originalPdfConverter) {
					const readyCapabilities = await fetch(capabilityUrl, {
						headers: { cookie },
					});
					expect(readyCapabilities.status).toBe(200);
					expect(await readyCapabilities.json()).toEqual({ pdf: true });
					const actualPdf = await downloadPreview(
						{ ...filePreviewInput, format: "PDF" },
						cookie,
					);
					expect(actualPdf.status).toBe(200);
					expect(actualPdf.headers.get("content-type")).toContain(
						"application/pdf",
					);
					expect(actualPdf.headers.get("cache-control")).toBe(
						"private, no-store",
					);
					expect(
						Buffer.from(await actualPdf.arrayBuffer())
							.subarray(0, 5)
							.toString(),
					).toBe("%PDF-");
				}
				const actualPreviewFile = await downloadPreview(
					filePreviewInput,
					cookie,
				);
				expect(actualPreviewFile.status).toBe(200);
				expect(actualPreviewFile.headers.get("cache-control")).toBe(
					"private, no-store",
				);
				expect(actualPreviewFile.headers.get("x-content-type-options")).toBe(
					"nosniff",
				);
				expect(actualPreviewFile.headers.get("content-type")).toContain(
					"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
				);
				const httpPreviewBook = new ExcelJS.Workbook();
				await httpPreviewBook.xlsx.load(await actualPreviewFile.arrayBuffer());
				expect(httpPreviewBook.getWorksheet("PI")?.getCell("A1").value).toBe(
					generationOrder.orderNumber,
				);
				expect(httpPreviewBook.getWorksheet("PI")?.getCell("A2").value).toBe(
					"HTTP export copy",
				);
				expect(
					httpPreviewBook.getWorksheet("PI")?.getCell("B2").master.address,
				).toBe("A2");
				expect(httpPreviewBook.getWorksheet("PI")?.views[0]).toMatchObject({
					state: "frozen",
					xSplit: 0,
					ySplit: 1,
				});
				expect(
					httpPreviewBook.getWorksheet("PI")?.getCell("A2").font.strike,
				).toBe(true);
				expect(httpPreviewBook.getWorksheet("PI")?.pageSetup.paperSize).toBe(9);
				expect(httpPreviewBook.getWorksheet("PI")?.headerFooter.oddHeader).toBe(
					"&CHTTP header",
				);
				const actualGrid = await gridPreview(
					{ ...filePreviewInput, rowCount: 1, columnCount: 1 },
					cookie,
				);
				expect(actualGrid.status).toBe(200);
				expect(actualGrid.headers.get("cache-control")).toBe(
					"private, no-store",
				);
				const gridBody = z
					.object({
						sheet: z.string(),
						sheets: z.array(z.string()),
						rows: z.array(
							z.object({
								row: z.number(),
								cells: z.array(
									z.object({ address: z.string(), text: z.string() }),
								),
							}),
						),
					})
					.parse(await actualGrid.json());
				expect(gridBody.sheet).toBe("PI");
				expect(gridBody.rows).toEqual([
					{
						row: 1,
						cells: [{ address: "A1", text: generationOrder.orderNumber }],
					},
				]);
				expect(
					(await gridPreview({ ...filePreviewInput, sheet: "missing" }, cookie))
						.status,
				).toBe(400);
				const mergedGridResponse = await gridPreview(
					{ ...filePreviewInput, rowStart: 2, rowCount: 1, columnCount: 2 },
					cookie,
				);
				expect(mergedGridResponse.status).toBe(200);
				const mergedGrid = z
					.object({
						rows: z.array(
							z.object({
								cells: z.array(
									z.object({
										address: z.string(),
										columnSpan: z.number(),
										mergedInto: z.string().nullable(),
									}),
								),
							}),
						),
					})
					.parse(await mergedGridResponse.json());
				expect(mergedGrid.rows[0]?.cells.map((cell) => cell.address)).toEqual([
					"A1",
					"B1",
				]);
				expect(
					mergedGrid.rows.find((row) => row.cells[0]?.address === "A2")?.cells,
				).toEqual([
					{ address: "A2", columnSpan: 2, mergedInto: null },
					{ address: "B2", columnSpan: 1, mergedInto: "A2" },
				]);
				expect(
					(
						await downloadPreview(
							{
								...filePreviewInput,
								edits: [
									{
										...exportEdits[0],
										merge: { endAddress: "XFE2", discardOtherValues: false },
									},
								],
							},
							cookie,
						)
					).status,
				).toBe(400);
				expect(
					(
						await downloadPreview(
							{
								...filePreviewInput,
								edits: [{ sheet: "PI", address: "XFE2", value: "Invalid" }],
							},
							cookie,
						)
					).status,
				).toBe(400);
				expect(
					(await gridPreview({ ...filePreviewInput, columnCount: 21 }, cookie))
						.status,
				).toBe(400);
				expect(
					(
						await gridPreview(
							{ ...filePreviewInput, requestId: randomUUID() },
							cookie,
						)
					).status,
				).toBe(400);
				expect(
					(
						await gridPreview(
							{ ...filePreviewInput, expectedSnapshotSha256: "0".repeat(64) },
							cookie,
						)
					).status,
				).toBe(409);
				expect(
					await db.salesOrderDocumentGeneration.count({
						where: { orderId: generationOrder.id },
					}),
				).toBe(0);
				expect(
					await db.customerDocument.count({
						where: { sourceOrderId: generationOrder.id },
					}),
				).toBe(0);
				expect(
					(
						await downloadPreview(
							{ ...filePreviewInput, expectedSnapshotSha256: "0".repeat(64) },
							cookie,
						)
					).status,
				).toBe(409);
				const orderedPreviewInput = {
					orderId: generationOrder.id,
					templateId: httpTemplateId,
					templateVersion: 1,
					exportSteps: [
						{
							kind: "CELLS",
							edits: [
								{ sheet: "PI", address: "A1", value: "Ordered HTTP export" },
							],
						},
						{
							kind: "PRINT",
							settings: [
								{ sheet: "PI", header: "Ordered header", rowBreaks: [20] },
							],
						},
						{
							kind: "STRUCTURE",
							operations: [
								{
									sheet: "PI",
									axis: "ROW",
									action: "INSERT",
									position: 1,
									count: 2,
								},
							],
						},
					],
				};
				expect((await downloadPreview(orderedPreviewInput)).status).toBe(401);
				expect((await gridPreview(orderedPreviewInput)).status).toBe(401);
				const orderedDownload = await downloadPreview(
					orderedPreviewInput,
					cookie,
				);
				expect(orderedDownload.status).toBe(200);
				expect(orderedDownload.headers.get("cache-control")).toBe(
					"private, no-store",
				);
				const orderedBook = new ExcelJS.Workbook();
				await orderedBook.xlsx.load(await orderedDownload.arrayBuffer());
				expect(orderedBook.getWorksheet("PI")?.getCell("A1").value).toBeNull();
				expect(orderedBook.getWorksheet("PI")?.getCell("A3").value).toBe(
					"Ordered HTTP export",
				);
				expect(orderedBook.getWorksheet("PI")?.headerFooter.oddHeader).toBe(
					"&COrdered header",
				);
				const orderedGridResponse = await gridPreview(
					{ ...orderedPreviewInput, rowCount: 3, columnCount: 1 },
					cookie,
				);
				expect(orderedGridResponse.status).toBe(200);
				const orderedGrid = z
					.object({
						rows: z.array(
							z.object({
								row: z.number(),
								cells: z.array(
									z.object({ address: z.string(), text: z.string() }),
								),
							}),
						),
					})
					.parse(await orderedGridResponse.json());
				expect(orderedGrid.rows.find((item) => item.row === 3)?.cells).toEqual([
					{ address: "A3", text: "Ordered HTTP export" },
				]);
				expect(
					(
						await downloadPreview(
							{
								...orderedPreviewInput,
								exportSteps: [
									{
										kind: "STRUCTURE",
										operations: [
											{
												sheet: "PI",
												axis: "ROW",
												action: "INSERT",
												position: 0,
												count: 2,
											},
										],
									},
								],
							},
							cookie,
						)
					).status,
				).toBe(400);
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				try {
					expect(
						(await downloadPreview(orderedPreviewInput, cookie)).status,
					).toBe(403);
					expect((await gridPreview(orderedPreviewInput, cookie)).status).toBe(
						403,
					);
				} finally {
					await db.accessRole.update({
						where: { id: roleId },
						data: {
							grants: [
								...grants,
								{ resource: "company", action: "update", scope: "own" },
								{ resource: "mail", action: "read", scope: "own" },
								{ resource: "mail", action: "download", scope: "own" },
							],
						},
					});
				}
				expect(
					await db.salesOrderDocumentGeneration.count({
						where: { orderId: generationOrder.id },
					}),
				).toBe(0);
				expect(
					await db.customerDocument.count({
						where: { sourceOrderId: generationOrder.id },
					}),
				).toBe(0);
				const disconnectedGeneration = await requestOnce(
					`${base}/api/order-documents/${row.id}/generate`,
					{
						method: "POST",
						headers: {
							cookie,
							"content-type": "application/json",
							"x-fixture-drop-generation-response": "once",
						},
						body: JSON.stringify(generationInput),
						signal: AbortSignal.timeout(10000),
					},
				)
					.then((response) => response.json())
					.then(
						() => "complete",
						() => "disconnected",
					);
				expect(disconnectedGeneration).toBe("disconnected");
				expect(droppedGenerationResponses).toBe(1);
				const committedGeneration =
					await db.salesOrderDocumentGeneration.findUniqueOrThrow({
						where: { requestId: generationInput.requestId },
						include: { document: true },
					});
				if (!committedGeneration.documentId)
					throw new Error("Committed generation document missing");
				expect(committedGeneration.document?.status).toBe("READY");
				expect(committedGeneration.document?.source).toBe("SALES_ORDER");
				const generationResponse = await generateOrderDocument(
					generationInput,
					cookie,
				);
				const previewResponse = await fetch(previewUrl, {
					headers: { cookie },
				});
				expect(previewResponse.status).toBe(200);
				expect(
					z
						.object({
							sha256: z.string().length(64),
							snapshot: z.object({ order: z.object({ number: z.string() }) }),
						})
						.parse(await previewResponse.json()).snapshot.order.number,
				).toBe(generationOrder.orderNumber);
				expect(generationResponse.status).toBe(201);
				const generationReceipt = z
					.object({ id: z.string(), name: z.string(), version: z.number() })
					.parse(await generationResponse.json());
				const generationReplay = await generateOrderDocument(
					generationInput,
					cookie,
				);
				expect(generationReplay.status).toBe(201);
				expect(await generationReplay.json()).toEqual(generationReceipt);
				expect(
					(
						await generateOrderDocument(
							{ ...generationInput, edits: undefined },
							cookie,
						)
					).status,
				).toBe(409);
				expect(
					(
						await generateOrderDocument(
							{
								...generationInput,
								edits: [{ ...exportEdits[0], merge: null }],
							},
							cookie,
						)
					).status,
				).toBe(409);
				expect(
					(
						await generateOrderDocument(
							{ ...generationInput, printSettings: undefined },
							cookie,
						)
					).status,
				).toBe(409);
				expect(
					(
						await generateOrderDocument(
							{ ...generationInput, exportSteps: undefined },
							cookie,
						)
					).status,
				).toBe(409);
				expect(
					(
						await generateOrderDocument(
							{
								...generationInput,
								printSettings: [{ sheet: "PI", header: "Changed header" }],
							},
							cookie,
						)
					).status,
				).toBe(409);
				const generatedDocument = await db.customerDocument.findUniqueOrThrow({
					where: { id: generationReceipt.id },
				});
				expect(generatedDocument.id).toBe(committedGeneration.documentId);
				expect(
					await db.customerDocument.count({
						where: { sourceOrderId: generationOrder.id },
					}),
				).toBe(1);
				expect(generatedDocument.source).toBe("SALES_ORDER");
				expect(generatedDocument.sourceOrderId).toBe(generationOrder.id);
				expect(
					await db.salesOrderDocumentGeneration.count({
						where: { orderId: generationOrder.id },
					}),
				).toBe(1);
				expect(
					await db.accessAudit.count({
						where: {
							action: "customer_document.generate_order",
							targetId: generatedDocument.id,
						},
					}),
				).toBe(1);
				const generatedWorkbook = new ExcelJS.Workbook();
				const generatedBytes = await readVerifiedCustomerDocument(
					root,
					generatedDocument.storageKey,
					generatedDocument,
					1024 * 1024,
				);
				await generatedWorkbook.xlsx.load(
					Uint8Array.from(generatedBytes).buffer,
				);
				const generatedZip = await Open.buffer(generatedBytes);
				const generatedWorksheetXml = (
					await generatedZip.files
						.find((entry) => entry.path === "xl/worksheets/sheet1.xml")
						?.buffer()
				)?.toString("utf8");
				expect(generatedWorksheetXml).toMatch(/<brk id="20"/);
				expect(generatedWorksheetXml).toMatch(/<brk id="40"/);
				expect(generatedWorkbook.getWorksheet("PI")?.getCell("A1").value).toBe(
					generationOrder.orderNumber,
				);
				expect(generatedWorkbook.getWorksheet("PI")?.getCell("A2").value).toBe(
					"HTTP export copy",
				);
				expect(
					generatedWorkbook.getWorksheet("PI")?.getCell("A4").value,
				).toBeNull();
				expect(generatedWorkbook.getWorksheet("PI")?.getCell("A5").value).toBe(
					"Recovered ordered export",
				);
				expect(
					generatedWorkbook.getWorksheet("PI")?.getCell("B2").master.address,
				).toBe("A2");
				expect(generatedWorkbook.getWorksheet("PI")?.views[0]).toMatchObject({
					state: "frozen",
					xSplit: 0,
					ySplit: 1,
				});
				expect(
					generatedWorkbook.getWorksheet("PI")?.headerFooter.oddHeader,
				).toBe("&CHTTP header");
				await db.customerDocument.delete({
					where: { id: generatedDocument.id },
				});
				await deleteCustomerDocumentStorage(root, generatedDocument.storageKey);
				await db.salesOrderDocumentGeneration.deleteMany({
					where: { orderId: generationOrder.id },
				});
				if (originalPdfConverter) {
					const pdfInput = {
						...generationInput,
						requestId: randomUUID(),
						format: "PDF",
					};
					const pdfResponse = await generateOrderDocument(pdfInput, cookie);
					expect(pdfResponse.status).toBe(201);
					const pdfReceipt = z
						.object({ id: z.string(), name: z.string() })
						.parse(await pdfResponse.json());
					expect(pdfReceipt.name).toMatch(/\.pdf$/);
					const pdfDocument = await db.customerDocument.findUniqueOrThrow({
						where: { id: pdfReceipt.id },
					});
					expect(pdfDocument.contentType).toBe("application/pdf");
					expect(pdfDocument.source).toBe("SALES_ORDER");
					const pdfBytes = await readVerifiedCustomerDocument(
						root,
						pdfDocument.storageKey,
						pdfDocument,
						1024 * 1024,
					);
					expect(pdfBytes.subarray(0, 5).toString()).toBe("%PDF-");
					expect(
						await (await generateOrderDocument(pdfInput, cookie)).json(),
					).toMatchObject(pdfReceipt);
					expect(
						await db.customerDocument.count({
							where: { sourceOrderId: generationOrder.id },
						}),
					).toBe(1);
					await db.customerDocument.delete({ where: { id: pdfDocument.id } });
					await deleteCustomerDocumentStorage(root, pdfDocument.storageKey);
					await db.salesOrderDocumentGeneration.deleteMany({
						where: { orderId: generationOrder.id },
					});
				}
				const deleteTemplate = (body: unknown, sessionCookie?: string) =>
					fetch(`${base}/api/order-document-templates/${httpTemplateId}`, {
						method: "DELETE",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				expect((await deleteTemplate({ expectedVersion: 1 })).status).toBe(401);
				expect(
					(await deleteTemplate({ expectedVersion: 1, ownerId: actor }, cookie))
						.status,
				).toBe(400);
				expect(
					(await deleteTemplate({ expectedVersion: 2 }, cookie)).status,
				).toBe(409);
				await db.salesOrderDocumentTemplate.update({
					where: { id: httpTemplateId },
					data: { ownerId: "unreadable-fixture-owner" },
				});
				expect(
					(await deleteTemplate({ expectedVersion: 1 }, cookie)).status,
				).toBe(404);
				await db.salesOrderDocumentTemplate.update({
					where: { id: httpTemplateId },
					data: { ownerId: actor },
				});
				const disconnectedDelete = await requestOnce(
					`${base}/api/order-document-templates/${httpTemplateId}`,
					{
						method: "DELETE",
						headers: {
							cookie,
							"content-type": "application/json",
							"x-fixture-drop-template-delete-response": "once",
						},
						body: JSON.stringify({ expectedVersion: 1 }),
						signal: AbortSignal.timeout(10000),
					},
				)
					.then((response) => response.json())
					.then(
						() => "complete",
						() => "disconnected",
					);
				expect(disconnectedDelete).toBe("disconnected");
				expect(droppedTemplateDeleteResponses).toBeGreaterThanOrEqual(1);
				const deletedTemplateRow =
					await db.salesOrderDocumentTemplate.findUniqueOrThrow({
						where: { id: httpTemplateId },
					});
				expect(deletedTemplateRow.deletedAt).not.toBeNull();
				expect(deletedTemplateRow.version).toBe(2);
				const deleteReplay = await deleteTemplate(
					{ expectedVersion: 1 },
					cookie,
				);
				expect(deleteReplay.status).toBe(200);
				expect(await deleteReplay.json()).toEqual({
					id: httpTemplateId,
					version: 2,
				});
				expect(
					await db.accessAudit.count({
						where: {
							action: "sales_order_document_template.delete",
							targetId: httpTemplateId,
						},
					}),
				).toBe(1);
				expect(
					await db.salesOrderDocumentTemplateVersion.count({
						where: { templateId: httpTemplateId },
					}),
				).toBe(1);
				expect((await fetch(templateUrl, { headers: { cookie } })).status).toBe(
					404,
				);
				expect(
					(await fetch(`${templateUrl}/metadata`, { headers: { cookie } }))
						.status,
				).toBe(404);
				expect((await downloadPreview(filePreviewInput, cookie)).status).toBe(
					404,
				);
				const archivedThread = await db.emailThread.create({
					data: {
						rootMessageId: `${namespace}-archive-http`,
						companyId: row.id,
						firstMessageAt: new Date(),
						lastMessageAt: new Date(),
						messages: {
							create: {
								rfcMessageId: `${namespace}-archive-http-message`,
								syncedByUserId: actor,
								direction: "INBOUND",
								fromEmail: "source@example.test",
								recipients: [],
								sentAt: new Date(),
								attachments: {
									create: {
										filename: "archive-http.txt",
										mimeType: "text/plain",
										content: Buffer.from("archive-http"),
									},
								},
							},
						},
					},
					include: { messages: { include: { attachments: true } } },
				});
				archiveThreadId = archivedThread.id;
				const archiveAttachment = archivedThread.messages[0]?.attachments[0];
				if (!archiveAttachment)
					throw new Error("HTTP archive attachment missing");
				archivedAttachmentId = archiveAttachment.id;
				const httpArchiveRequestId = randomUUID();
				const archiveResponse = await archiveMail(
					{
						attachmentId: archiveAttachment.id,
						requestId: httpArchiveRequestId,
					},
					cookie,
				);
				expect(archiveResponse.status).toBe(201);
				expect(archiveTransactions).toBe(3);
				const archiveReceipt = z
					.object({ id: z.string(), version: z.number() })
					.parse(await archiveResponse.json());
				const replayResponse = await archiveMail(
					{
						attachmentId: archiveAttachment.id,
						requestId: httpArchiveRequestId,
					},
					cookie,
				);
				expect(replayResponse.status).toBe(201);
				expect(
					z
						.object({ id: z.string(), version: z.number() })
						.parse(await replayResponse.json()),
				).toEqual(archiveReceipt);
				const archiveRow = await db.customerDocument.findUniqueOrThrow({
					where: { id: archiveReceipt.id },
				});
				expect(archiveRow.source).toBe("MAIL");
				expect(archiveRow.sourceAttachmentId).toBe(archiveAttachment.id);
				expect(
					await db.customerDocument.count({
						where: { sourceAttachmentId: archiveAttachment.id },
					}),
				).toBe(1);
				expect(
					await db.accessAudit.count({
						where: {
							action: "customer_document.archive_mail",
							targetId: archiveRow.id,
						},
					}),
				).toBe(1);
				expect(
					await readVerifiedCustomerDocument(
						root,
						archiveRow.storageKey,
						archiveRow,
						100,
					),
				).toEqual(Buffer.from("archive-http"));
				await db.customerDocument.delete({ where: { id: archiveRow.id } });
				await deleteCustomerDocumentStorage(root, archiveRow.storageKey);
				const disconnectedRequestId = randomUUID();
				const disconnectedResult = await requestOnce(
					`${base}/api/customer-documents/private/${row.id}/archive-mail`,
					{
						method: "POST",
						headers: {
							cookie,
							"content-type": "application/json",
							"x-fixture-drop-archive-response": "once",
						},
						body: JSON.stringify({
							attachmentId: archiveAttachment.id,
							requestId: disconnectedRequestId,
						}),
						signal: AbortSignal.timeout(10000),
					},
				)
					.then((response) => response.json())
					.then(
						() => "complete",
						() => "disconnected",
					);
				expect(droppedArchiveResponses).toBe(1);
				expect(disconnectedResult).toBe("disconnected");
				const disconnectedRow = await db.customerDocument.findUniqueOrThrow({
					where: { archiveRequestId: disconnectedRequestId },
				});
				expect(disconnectedRow.status).toBe("READY");
				const reconnectResponse = await archiveMail(
					{
						attachmentId: archiveAttachment.id,
						requestId: disconnectedRequestId,
					},
					cookie,
				);
				expect(reconnectResponse.status).toBe(201);
				expect(
					z
						.object({ id: z.string(), version: z.number() })
						.parse(await reconnectResponse.json()),
				).toEqual({ id: disconnectedRow.id, version: disconnectedRow.version });
				expect(
					await db.customerDocument.count({
						where: { sourceAttachmentId: archiveAttachment.id },
					}),
				).toBe(1);
				expect(
					await db.accessAudit.count({
						where: {
							action: "customer_document.archive_mail",
							targetId: disconnectedRow.id,
						},
					}),
				).toBe(1);
				expect(
					await readVerifiedCustomerDocument(
						root,
						disconnectedRow.storageKey,
						disconnectedRow,
						100,
					),
				).toEqual(Buffer.from("archive-http"));
				await db.customerDocument.delete({ where: { id: disconnectedRow.id } });
				await deleteCustomerDocumentStorage(root, disconnectedRow.storageKey);
				expect(
					(
						await archiveMail(
							{ attachmentId: archiveAttachment.id },
							cookie,
							true,
						)
					).status,
				).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "update", scope: "own" },
							{ resource: "mail", action: "read", scope: "own" },
							{ resource: "mail", action: "download", scope: "own" },
							{ resource: "customer_pool", action: "read", scope: "all" },
							{ resource: "customer_pool", action: "update", scope: "all" },
						],
					},
				});
				expect(
					(
						await archiveMail(
							{ attachmentId: archiveAttachment.id },
							cookie,
							true,
						)
					).status,
				).toBe(404);
				const archivePublicCompany = await company();
				await db.company.update({
					where: { id: archivePublicCompany.id },
					data: {
						poolState: "PUBLIC",
						ownerId: null,
						poolEnteredAt: new Date(),
					},
				});
				await db.emailThread.update({
					where: { id: archivedThread.id },
					data: { companyId: archivePublicCompany.id },
				});
				expect(
					(
						await archiveMail(
							{ attachmentId: archiveAttachment.id },
							cookie,
							false,
							archivePublicCompany.id,
						)
					).status,
				).toBe(404);
				const publicArchiveResponse = await archiveMail(
					{ attachmentId: archiveAttachment.id },
					cookie,
					true,
					archivePublicCompany.id,
				);
				expect(publicArchiveResponse.status).toBe(201);
				const publicArchiveReceipt = z
					.object({ id: z.string() })
					.parse(await publicArchiveResponse.json());
				const publicArchiveRow = await db.customerDocument.findUniqueOrThrow({
					where: { id: publicArchiveReceipt.id },
				});
				expect(publicArchiveRow.companyId).toBe(archivePublicCompany.id);
				expect(publicArchiveRow.source).toBe("MAIL");
				expect(
					await readVerifiedCustomerDocument(
						root,
						publicArchiveRow.storageKey,
						publicArchiveRow,
						100,
					),
				).toEqual(Buffer.from("archive-http"));
				await db.customerDocument.delete({
					where: { id: publicArchiveRow.id },
				});
				await deleteCustomerDocumentStorage(root, publicArchiveRow.storageKey);
				await db.emailThread.delete({ where: { id: archivedThread.id } });
				archiveThreadId = undefined;
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				const previousScheduleGrants = parseGrants(
					(await db.accessRole.findUniqueOrThrow({ where: { id: roleId } }))
						.grants,
				);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: previousScheduleGrants.filter(
							(grant) => grant.resource !== "followup",
						),
					},
				});
				const editParent = await db.customerSchedule.create({
					data: {
						companyId: row.id,
						createdById: actor,
						requestId: randomUUID(),
						inputHash: "http-occurrence-edit",
						title: "HTTP occurrence series",
						startsAt: new Date("2030-01-01T00:00:00Z"),
						endsAt: new Date("2030-01-02T00:00:00Z"),
						timezone: "UTC",
						recurrence: { unit: "DAY", interval: 1, until: "2030-01-03" },
						participants: { create: { userId: actor } },
					},
				});
				const occurrenceEditInput = {
					companyId: row.id,
					scheduleId: editParent.id,
					version: 1,
					occurrenceIndex: 1,
					requestId: randomUUID(),
					title: "Moved HTTP occurrence",
					description: null,
					startsAt: "2030-01-06T00:00:00Z",
					endsAt: "2030-01-07T00:00:00Z",
					isAllDay: true,
					timezone: "UTC",
					recurrence: null,
					participantIds: [actor],
				};
				const editOccurrence = (
					body: unknown,
					sessionCookie?: string,
					disconnect = false,
				) =>
					(disconnect ? requestOnce : fetch)(
						`${base}/api/trpc/companies.updateSchedule`,
						{
							method: "POST",
							headers: {
								"content-type": "application/json",
								...(sessionCookie ? { cookie: sessionCookie } : {}),
								...(disconnect
									? { "x-fixture-drop-occurrence-edit-response": "once" }
									: {}),
							},
							body: JSON.stringify(body),
							signal: AbortSignal.timeout(10000),
						},
					);
				expect((await editOccurrence(occurrenceEditInput)).status).toBe(401);
				expect((await editOccurrence(occurrenceEditInput, cookie)).status).toBe(
					403,
				);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...previousScheduleGrants,
							{ resource: "followup", action: "update", scope: "own" },
						],
					},
				});
				expect(
					(
						await editOccurrence(
							{ ...occurrenceEditInput, requestId: undefined },
							cookie,
						)
					).status,
				).toBe(400);
				expect(
					(
						await editOccurrence(
							{
								...occurrenceEditInput,
								recurrence: { unit: "DAY", interval: 1 },
							},
							cookie,
						)
					).status,
				).toBe(400);
				expect(
					(await editOccurrence({ ...occurrenceEditInput, version: 2 }, cookie))
						.status,
				).toBe(409);
				const lostOccurrenceResponse = await editOccurrence(
					occurrenceEditInput,
					cookie,
					true,
				)
					.then((response) => response.json())
					.then(
						() => "complete",
						() => "disconnected",
					);
				expect(lostOccurrenceResponse).toBe("disconnected");
				expect(droppedOccurrenceEditResponses).toBe(1);
				const committedOccurrence =
					await db.customerScheduleOccurrenceEdit.findUniqueOrThrow({
						where: { requestId: occurrenceEditInput.requestId },
					});
				const recoveredOccurrence = await editOccurrence(
					occurrenceEditInput,
					cookie,
				);
				expect(recoveredOccurrence.status).toBe(200);
				const occurrenceReceipt = z
					.object({
						result: z.object({
							data: z.object({ id: z.string(), version: z.number() }),
						}),
					})
					.parse(await recoveredOccurrence.json()).result.data;
				expect(occurrenceReceipt).toEqual({
					id: committedOccurrence.replacementScheduleId,
					version: 1,
				});
				const occurrenceDetailUrl = `${base}/api/trpc/companies.scheduleDetail?input=${encodeURIComponent(JSON.stringify({ companyId: row.id, scheduleId: occurrenceReceipt.id }))}`;
				expect((await fetch(occurrenceDetailUrl)).status).toBe(401);
				const occurrenceDetailResponse = await fetch(occurrenceDetailUrl, {
					headers: { cookie },
				});
				expect(occurrenceDetailResponse.status).toBe(200);
				const occurrenceDetail = z
					.object({
						result: z.object({
							data: z.object({
								occurrenceEdit: z.object({
									parentScheduleId: z.string(),
									parentTitle: z.string(),
									occurrenceIndex: z.number(),
									originalStartsAt: z.string(),
									originalEndsAt: z.string(),
									editedAt: z.string(),
								}),
							}),
						}),
					})
					.parse(await occurrenceDetailResponse.json()).result.data;
				expect(occurrenceDetail.occurrenceEdit).toEqual({
					parentScheduleId: editParent.id,
					parentTitle: editParent.title,
					occurrenceIndex: 1,
					originalStartsAt: "2030-01-02T00:00:00.000Z",
					originalEndsAt: "2030-01-03T00:00:00.000Z",
					editedAt: committedOccurrence.createdAt.toISOString(),
				});
				await db.user.create({
					data: {
						id: foreignScheduleCreator,
						name: "Isolated HTTP source creator",
						email: `${foreignScheduleCreator}@example.test`,
					},
				});
				await db.customerSchedule.update({
					where: { id: editParent.id },
					data: { createdById: foreignScheduleCreator },
				});
				await db.customerScheduleParticipant.deleteMany({
					where: { scheduleId: editParent.id, userId: actor },
				});
				const hiddenSourceResponse = await fetch(occurrenceDetailUrl, {
					headers: { cookie },
				});
				expect(hiddenSourceResponse.status).toBe(200);
				const hiddenSource = z
					.object({
						result: z.object({
							data: z.object({
								id: z.string(),
								occurrenceEdit: z.unknown().optional(),
							}),
						}),
					})
					.parse(await hiddenSourceResponse.json()).result.data;
				expect(hiddenSource.id).toBe(occurrenceReceipt.id);
				expect(hiddenSource.occurrenceEdit).toBeUndefined();
				await db.customerSchedule.update({
					where: { id: editParent.id },
					data: { createdById: actor },
				});
				await db.customerScheduleParticipant.create({
					data: { scheduleId: editParent.id, userId: actor },
				});
				await db.user.delete({ where: { id: foreignScheduleCreator } });
				expect(
					await db.customerScheduleOccurrenceEdit.count({
						where: { parentScheduleId: editParent.id },
					}),
				).toBe(1);
				expect(
					await db.accessAudit.count({
						where: {
							action: "customer_schedule.update_occurrence",
							targetId: editParent.id,
						},
					}),
				).toBe(1);
				expect(
					(
						await db.customerSchedule.findUniqueOrThrow({
							where: { id: editParent.id },
						})
					).excludedOccurrences,
				).toEqual([1]);
				expect(
					(
						await db.customerSchedule.findUniqueOrThrow({
							where: { id: occurrenceReceipt.id },
						})
					).startsAt.toISOString(),
				).toBe(new Date(occurrenceEditInput.startsAt).toISOString());
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: previousScheduleGrants.filter(
							(grant) => grant.resource !== "followup",
						),
					},
				});
				expect((await editOccurrence(occurrenceEditInput, cookie)).status).toBe(
					403,
				);
				await db.customerSchedule.deleteMany({
					where: { id: { in: [editParent.id, occurrenceReceipt.id] } },
				});
				expect(
					await db.customerScheduleOccurrenceEdit.count({
						where: { parentScheduleId: editParent.id },
					}),
				).toBe(0);
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: previousScheduleGrants },
				});
				const recurrenceSchedule = await db.customerSchedule.create({
					data: {
						companyId: row.id,
						createdById: actor,
						requestId: randomUUID(),
						inputHash: "http-fixture",
						title: "HTTP occurrence cancellation",
						startsAt: new Date("2030-01-01T00:00:00Z"),
						endsAt: new Date("2030-01-02T00:00:00Z"),
						isAllDay: true,
						timezone: "Asia/Shanghai",
						recurrence: { unit: "DAY", interval: 1, until: "2030-01-03" },
						participants: { create: { userId: actor } },
					},
				});
				const cancelOccurrence = (
					version: number,
					occurrenceIndex: number,
					sessionCookie?: string,
				) =>
					fetch(`${base}/api/trpc/companies.cancelSchedule`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify({
							companyId: row.id,
							scheduleId: recurrenceSchedule.id,
							version,
							occurrenceIndex,
						}),
					});
				expect((await cancelOccurrence(1, 1)).status).toBe(401);
				expect((await cancelOccurrence(1, 1, cookie)).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "followup", action: "delete", scope: "own" },
						],
					},
				});
				expect((await cancelOccurrence(1, 10, cookie)).status).toBe(400);
				expect((await cancelOccurrence(2, 1, cookie)).status).toBe(409);
				expect((await cancelOccurrence(1, 1, cookie)).status).toBe(200);
				expect((await cancelOccurrence(1, 1, cookie)).status).toBe(200);
				const canceledOccurrenceSchedule =
					await db.customerSchedule.findUniqueOrThrow({
						where: { id: recurrenceSchedule.id },
					});
				expect(canceledOccurrenceSchedule.version).toBe(2);
				expect(canceledOccurrenceSchedule.excludedOccurrences).toEqual([1]);
				expect(canceledOccurrenceSchedule.canceledAt).toBeNull();
				const occurrencesRequest = (expectedVersion: number) =>
					fetch(
						`${base}/api/trpc/companies.scheduleOccurrences?input=${encodeURIComponent(JSON.stringify({ companyId: row.id, scheduleId: recurrenceSchedule.id, expectedVersion, from: "2030-01-01T00:00:00Z", to: "2030-01-04T00:00:00Z", pageSize: 10, cursor: null }))}`,
						{ headers: { cookie } },
					);
				expect((await occurrencesRequest(1)).status).toBe(409);
				const occurrencesResponse = await occurrencesRequest(2);
				expect(occurrencesResponse.status).toBe(200);
				const occurrencesBody = z
					.object({
						result: z.object({
							data: z.object({
								items: z.array(
									z.object({ index: z.number().int().nonnegative() }),
								),
							}),
						}),
					})
					.parse(await occurrencesResponse.json());
				expect(
					occurrencesBody.result.data.items.map(
						(item: { index: number }) => item.index,
					),
				).toEqual([0, 2]);
				expect(
					await db.accessAudit.count({
						where: {
							actorId: actor,
							targetId: recurrenceSchedule.id,
							action: "customer_schedule.cancel_occurrence",
						},
					}),
				).toBe(1);
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				expect((await cancelOccurrence(1, 1, cookie)).status).toBe(403);
				expect((await cancelOccurrence(2, 2, cookie)).status).toBe(403);
				expect(
					(
						await db.customerSchedule.findUniqueOrThrow({
							where: { id: recurrenceSchedule.id },
						})
					).excludedOccurrences,
				).toEqual([1]);
				await db.user.create({
					data: {
						id: foreignScheduleCreator,
						name: "Isolated HTTP schedule creator",
						email: `${foreignScheduleCreator}@example.test`,
					},
				});
				await db.customerSchedule.update({
					where: { id: recurrenceSchedule.id },
					data: { createdById: foreignScheduleCreator },
				});
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "followup", action: "delete", scope: "own" },
						],
					},
				});
				expect((await cancelOccurrence(2, 2, cookie)).status).toBe(404);
				expect(
					(
						await db.customerSchedule.findUniqueOrThrow({
							where: { id: recurrenceSchedule.id },
						})
					).excludedOccurrences,
				).toEqual([1]);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "followup", action: "delete", scope: "all" },
						],
					},
				});
				expect((await cancelOccurrence(2, 2, cookie)).status).toBe(200);
				await db.customerScheduleParticipant.deleteMany({
					where: { scheduleId: recurrenceSchedule.id, userId: actor },
				});
				expect((await cancelOccurrence(3, 0, cookie)).status).toBe(404);
				await db.customerScheduleParticipant.create({
					data: { scheduleId: recurrenceSchedule.id, userId: actor },
				});
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants.filter(
								(grant) =>
									!(grant.resource === "company" && grant.action === "read"),
							),
							{ resource: "followup", action: "delete", scope: "all" },
						],
					},
				});
				expect((await cancelOccurrence(2, 2, cookie)).status).toBe(403);
				expect(
					(
						await db.customerSchedule.findUniqueOrThrow({
							where: { id: recurrenceSchedule.id },
						})
					).excludedOccurrences,
				).toEqual([1, 2]);
				expect(
					await db.accessAudit.count({
						where: {
							actorId: actor,
							targetId: recurrenceSchedule.id,
							action: "customer_schedule.cancel_occurrence",
						},
					}),
				).toBe(2);
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				const completionSchedule = await db.customerSchedule.create({
					data: {
						companyId: row.id,
						createdById: actor,
						requestId: randomUUID(),
						inputHash: "http-complete",
						title: "HTTP schedule completion",
						startsAt: new Date("2030-02-01T00:00:00Z"),
						endsAt: new Date("2030-02-02T00:00:00Z"),
						timezone: "UTC",
						isAllDay: true,
						participants: { create: { userId: actor } },
					},
				});
				const completeRequest = (version: number, sessionCookie?: string) =>
					fetch(`${base}/api/trpc/companies.completeSchedule`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify({
							companyId: row.id,
							scheduleId: completionSchedule.id,
							version,
						}),
					});
				const completionQuery = (procedure: string, input: unknown) =>
					fetch(
						`${base}/api/trpc/companies.${procedure}?input=${encodeURIComponent(JSON.stringify(input))}`,
						{ headers: { cookie } },
					);
				expect((await completeRequest(1)).status).toBe(401);
				expect((await completeRequest(1, cookie)).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "followup", action: "update", scope: "own" },
						],
					},
				});
				const plannedBefore = await completionQuery("schedules", {
					companyId: row.id,
					pageSize: 50,
				});
				expect(plannedBefore.status).toBe(200);
				expect(await plannedBefore.text()).toContain(completionSchedule.id);
				expect((await completeRequest(2, cookie)).status).toBe(409);
				expect((await completeRequest(1, cookie)).status).toBe(200);
				expect((await completeRequest(1, cookie)).status).toBe(200);
				const completedDetailResponse = await completionQuery(
					"scheduleDetail",
					{
						companyId: row.id,
						scheduleId: completionSchedule.id,
					},
				);
				expect(completedDetailResponse.status).toBe(200);
				const completedDetail = z
					.object({
						result: z.object({
							data: z.object({
								completedAt: z.string(),
								version: z.number(),
								canComplete: z.boolean(),
								canEdit: z.boolean(),
								canCancel: z.boolean(),
								nextOccurrence: z.null(),
							}),
						}),
					})
					.parse(await completedDetailResponse.json()).result.data;
				expect(completedDetail.version).toBe(2);
				expect(completedDetail.canComplete).toBe(false);
				expect(completedDetail.canEdit).toBe(false);
				expect(completedDetail.canCancel).toBe(false);
				const historyResponse = await completionQuery("scheduleHistory", {
					companyId: row.id,
					status: "COMPLETED",
					pageSize: 1,
				});
				expect(historyResponse.status).toBe(200);
				const history = z
					.object({
						result: z.object({
							data: z.object({
								total: z.number(),
								rows: z.array(
									z.object({ id: z.string(), completedAt: z.string() }),
								),
							}),
						}),
					})
					.parse(await historyResponse.json()).result.data;
				expect(history.total).toBe(1);
				expect(history.rows.map((record) => record.id)).toEqual([
					completionSchedule.id,
				]);
				expect(history.rows[0]?.completedAt).toBe(completedDetail.completedAt);
				expect(
					(
						await completionQuery("scheduleHistory", {
							companyId: row.id,
							status: "COMPLETED",
							cursor: recurrenceSchedule.id,
						})
					).status,
				).toBe(404);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [{ resource: "followup", action: "update", scope: "own" }],
					},
				});
				expect(
					(await completionQuery("scheduleHistory", { companyId: row.id }))
						.status,
				).toBe(403);
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				const plannedAfter = await completionQuery("schedules", {
					companyId: row.id,
					pageSize: 50,
				});
				expect(plannedAfter.status).toBe(200);
				expect(await plannedAfter.text()).not.toContain(completionSchedule.id);
				expect(
					await db.accessAudit.count({
						where: {
							targetId: completionSchedule.id,
							action: "customer_schedule.complete",
						},
					}),
				).toBe(1);
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				expect((await completeRequest(1, cookie)).status).toBe(403);
				const targetRequest = (sessionCookie?: string) =>
					fetch(
						`${base}/api/trpc/customerOwnership.targets?input=${encodeURIComponent(JSON.stringify({ q: namespace, page: 1, pageSize: 1 }))}`,
						{ headers: sessionCookie ? { cookie: sessionCookie } : {} },
					);
				expect((await targetRequest()).status).toBe(401);
				expect((await targetRequest(cookie)).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							{ resource: "company", action: "assign", scope: "own" },
							{ resource: "company", action: "read", scope: "own" },
						],
					},
				});
				const targetResponse = await targetRequest(cookie);
				expect(targetResponse.status).toBe(200);
				const targetBody = await targetResponse.text();
				expect(targetBody).toContain(actor);
				expect(targetBody).not.toContain(`${actor}@example.test`);
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				expect((await targetRequest(cookie)).status).toBe(403);
				const ownershipInput = {
					requestId: randomUUID(),
					mode: "TRANSFER",
					targetUserId: actor,
					companies: [
						{
							id: row.id,
							ownerId: actor,
							updatedAt: row.updatedAt.toISOString(),
						},
					],
					sharing: { orders: false, mail: false, calendar: false },
				};
				const ownershipRequest = (sessionCookie?: string, mode = "TRANSFER") =>
					fetch(`${base}/api/trpc/customerOwnership.transfer`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify({ ...ownershipInput, mode }),
					});
				expect((await ownershipRequest()).status).toBe(401);
				expect((await ownershipRequest(cookie)).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "assign", scope: "own" },
						],
					},
				});
				const preparedResponse = await fetch(
					`${base}/api/trpc/customerOwnership.prepare?input=${encodeURIComponent(JSON.stringify({ companyIds: [row.id] }))}`,
					{ headers: { cookie } },
				);
				expect(preparedResponse.status).toBe(200);
				expect(await preparedResponse.text()).toContain(
					row.updatedAt.toISOString(),
				);
				const applied = await ownershipRequest(cookie);
				expect(applied.status).toBe(200);
				const appliedBody = await applied.text();
				const replayed = await ownershipRequest(cookie);
				expect(replayed.status).toBe(200);
				expect(await replayed.text()).toBe(appliedBody);
				expect((await ownershipRequest(cookie, "REASSIGN")).status).toBe(403);
				expect(
					await db.customerOwnerTransferReceipt.count({
						where: { actorId: actor, requestId: ownershipInput.requestId },
					}),
				).toBe(1);
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				expect((await ownershipRequest(cookie)).status).toBe(403);
				const resourceShare = await db.customerResourceShare.create({
					data: {
						companyId: row.id,
						recipientId: actor,
						kind: "MAIL",
						grantedById: actor,
					},
				});
				const sharingList = (sessionCookie?: string) =>
					fetch(
						`${base}/api/trpc/customerSharing.list?input=${encodeURIComponent(JSON.stringify({ companyId: row.id }))}`,
						{ headers: sessionCookie ? { cookie: sessionCookie } : {} },
					);
				const sharingRevoke = (version: number, sessionCookie?: string) =>
					fetch(`${base}/api/trpc/customerSharing.revoke`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify({
							shareId: resourceShare.id,
							companyId: row.id,
							recipientId: actor,
							kind: "MAIL",
							version,
						}),
					});
				expect((await sharingList()).status).toBe(401);
				expect((await sharingRevoke(1)).status).toBe(401);
				expect((await sharingList(cookie)).status).toBe(403);
				expect((await sharingRevoke(1, cookie)).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "share", scope: "own" },
						],
					},
				});
				const listedResponse = await sharingList(cookie);
				expect(listedResponse.status).toBe(200);
				expect(await listedResponse.text()).toContain(resourceShare.id);
				expect((await sharingRevoke(2, cookie)).status).toBe(409);
				expect(
					await db.customerResourceShare.count({
						where: { id: resourceShare.id },
					}),
				).toBe(1);
				expect((await sharingRevoke(1, cookie)).status).toBe(200);
				expect(
					await db.customerResourceShare.count({
						where: { id: resourceShare.id },
					}),
				).toBe(0);
				expect(
					await db.accessAudit.count({
						where: {
							targetId: resourceShare.id,
							action: "customer.resource_share.revoke",
							actorId: actor,
						},
					}),
				).toBe(1);
				await db.user.update({
					where: { id: actor },
					data: { disabledAt: new Date() },
				});
				expect((await sharingList(cookie)).status).toBe(403);
				await db.user.update({
					where: { id: actor },
					data: { disabledAt: null },
				});
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				expect((await sharingList(cookie)).status).toBe(403);
				expect((await upload(cookie)).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "update", scope: "own" },
						],
					},
				});
				const accepted = await upload(cookie);
				expect(committedResponseFailures.single).toBe(1);
				expect(accepted.status).toBe(201);
				const receipt = (await accepted.json()) as { id: string };
				const document = await db.customerDocument.findUniqueOrThrow({
					where: { id: receipt.id },
				});
				expect(document.uploadedById).toBe(actor);
				const moveDocument = (
					documentId: string,
					version: number,
					folderId: string | null,
					publicPool: boolean,
					sessionCookie?: string,
				) =>
					fetch(
						`${base}/api/trpc/${publicPool ? "customerPool" : "companies"}.documentMove`,
						{
							method: "POST",
							headers: {
								"content-type": "application/json",
								...(sessionCookie ? { cookie: sessionCookie } : {}),
							},
							body: JSON.stringify({
								companyId: row.id,
								folderId,
								documents: [{ id: documentId, version }],
							}),
						},
					);
				expect((await moveDocument(document.id, 1, null, false)).status).toBe(
					401,
				);
				const refreshDocuments = (
					documentIds: string[],
					publicPool: boolean,
					sessionCookie?: string,
				) =>
					fetch(
						`${base}/api/trpc/${publicPool ? "customerPool" : "companies"}.documentSelection?input=${encodeURIComponent(JSON.stringify({ companyId: row.id, documentIds }))}`,
						{ headers: sessionCookie ? { cookie: sessionCookie } : {} },
					);
				expect((await refreshDocuments([document.id], false)).status).toBe(401);
				expect(
					(await refreshDocuments([document.id], false, cookie)).status,
				).toBe(200);
				expect(
					(await refreshDocuments([document.id, randomUUID()], false, cookie))
						.status,
				).toBe(409);
				expect(
					(await refreshDocuments([document.id, document.id], false, cookie))
						.status,
				).toBe(400);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants.filter(
								(grant) =>
									!(grant.resource === "company" && grant.action === "read"),
							),
							{ resource: "company", action: "update", scope: "own" },
						],
					},
				});
				const unreadableSelection = await refreshDocuments(
					[document.id],
					false,
					cookie,
				);
				expect(unreadableSelection.status).toBe(403);
				expect(await unreadableSelection.text()).not.toContain(document.name);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "update", scope: "own" },
						],
					},
				});
				expect(
					(await moveDocument(document.id, 1, null, false, cookie)).status,
				).toBe(200);
				expect(
					await readVerifiedCustomerDocument(
						root,
						document.storageKey,
						document,
						100,
					),
				).toEqual(Buffer.from("authenticated-content"));
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				expect((await upload(cookie)).status).toBe(403);
				expect(
					(await moveDocument(document.id, 1, null, false, cookie)).status,
				).toBe(403);
				expect(
					(await refreshDocuments([document.id], false, cookie)).status,
				).toBe(403);
				expect(
					await db.customerDocument.count({ where: { companyId: row.id } }),
				).toBe(1);
				await db.company.update({
					where: { id: row.id },
					data: {
						poolState: "PUBLIC",
						ownerId: null,
						poolEnteredAt: new Date(),
						poolVersion: { increment: 1 },
					},
				});
				const publicGrants = [
					...grants,
					{ resource: "company", action: "update", scope: "all" },
					{ resource: "customer_pool", action: "read", scope: "all" },
				];
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: publicGrants },
				});
				expect((await upload(cookie, true, true)).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...publicGrants,
							{ resource: "customer_pool", action: "update", scope: "all" },
						],
					},
				});
				expect((await upload(cookie)).status).toBe(404);
				const publicAccepted = await upload(cookie, true, true);
				expect(committedResponseFailures.folder).toBe(1);
				expect(publicAccepted.status).toBe(201);
				const batch = (await publicAccepted.json()) as {
					documents: { id: string }[];
				};
				expect(batch.documents).toHaveLength(1);
				const publicDocument = await db.customerDocument.findUniqueOrThrow({
					where: { id: batch.documents[0]?.id },
				});
				expect(publicDocument.companyId).toBe(row.id);
				expect(publicDocument.uploadedById).toBe(actor);
				expect(publicDocument.folderId).not.toBeNull();
				expect(
					(await moveDocument(publicDocument.id, 1, null, false, cookie))
						.status,
				).toBe(404);
				expect(
					(await moveDocument(publicDocument.id, 2, null, true, cookie)).status,
				).toBe(409);
				const movedPublicResponse = await moveDocument(
					publicDocument.id,
					1,
					null,
					true,
					cookie,
				);
				expect(movedPublicResponse.status).toBe(200);
				const movedPublicBody = z
					.object({
						result: z.object({
							data: z.object({
								moved: z.number(),
								documents: z.array(
									z.object({
										id: z.string(),
										version: z.number(),
										folderId: z.string().nullable(),
									}),
								),
							}),
						}),
					})
					.parse(await movedPublicResponse.json());
				expect(movedPublicBody.result.data).toEqual({
					moved: 1,
					documents: [{ id: publicDocument.id, version: 2, folderId: null }],
				});
				const selectionResponse = await refreshDocuments(
					[publicDocument.id],
					true,
					cookie,
				);
				expect(selectionResponse.status).toBe(200);
				const selectionBody = z
					.object({
						result: z.object({
							data: z.array(
								z.object({
									id: z.string(),
									name: z.string(),
									version: z.number(),
								}),
							),
						}),
					})
					.parse(await selectionResponse.json());
				expect(selectionBody.result.data).toEqual([
					{ id: publicDocument.id, name: publicDocument.name, version: 2 },
				]);
				const publicBundleUrl = `${base}/api/customer-documents/public/${row.id}/download-bundle`;
				const publicBundleRequest = (body: unknown, sessionCookie?: string) =>
					fetch(publicBundleUrl, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				const publicBundleInput = {
					documents: [
						{ id: publicDocument.id, version: 2 },
						{
							id: document.id,
							version: (
								await db.customerDocument.findUniqueOrThrow({
									where: { id: document.id },
								})
							).version,
						},
					],
				};
				expect((await publicBundleRequest(publicBundleInput)).status).toBe(401);
				expect(
					(await publicBundleRequest(publicBundleInput, cookie)).status,
				).toBe(403);
				const beforePublicDownloadGrants = parseGrants(
					(await db.accessRole.findUniqueOrThrow({ where: { id: roleId } }))
						.grants,
				);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...beforePublicDownloadGrants,
							{ resource: "customer_pool", action: "download", scope: "all" },
							{ resource: "company", action: "download", scope: "all" },
						],
					},
				});
				const publicBundle = await publicBundleRequest(
					publicBundleInput,
					cookie,
				);
				expect(publicBundle.status).toBe(200);
				const publicZip = await Open.buffer(
					Buffer.from(await publicBundle.arrayBuffer()),
				);
				expect(publicZip.files.length).toBe(2);
				expect(publicZip.files[0]?.path.startsWith("001-")).toBe(true);
				expect(publicZip.files[1]?.path.startsWith("002-")).toBe(true);
				for (const file of publicZip.files)
					expect(await file.buffer()).toEqual(
						Buffer.from("authenticated-content"),
					);
				const wrongPoolBundle = await fetch(
					`${base}/api/customer-documents/private/${row.id}/download-bundle`,
					{
						method: "POST",
						headers: { cookie, "content-type": "application/json" },
						body: JSON.stringify(publicBundleInput),
					},
				);
				expect(wrongPoolBundle.status).toBe(404);
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: beforePublicDownloadGrants },
				});
				expect(
					(
						await db.customerDocument.findUniqueOrThrow({
							where: { id: publicDocument.id },
						})
					).folderId,
				).toBeNull();
				expect(
					await readVerifiedCustomerDocument(
						root,
						publicDocument.storageKey,
						publicDocument,
						100,
					),
				).toEqual(Buffer.from("authenticated-content"));
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: publicGrants },
				});
				expect((await upload(cookie, true, true)).status).toBe(403);
				expect(
					await db.customerDocument.count({ where: { companyId: row.id } }),
				).toBe(2);
				expect(
					(
						await moveDocument(
							publicDocument.id,
							2,
							publicDocument.folderId,
							true,
							cookie,
						)
					).status,
				).toBe(403);
				expect(
					(await refreshDocuments([publicDocument.id], true, cookie)).status,
				).toBe(403);
				const claimInput = {
					companyId: row.id,
					version: 2,
					requestId: randomUUID(),
				};
				const claimRequest = (sessionCookie?: string) =>
					fetch(`${base}/api/trpc/companies.claimFromPool`, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(claimInput),
					});
				expect((await claimRequest()).status).toBe(401);
				expect((await claimRequest(cookie)).status).toBe(403);
				const claimConfigurationRequest = () =>
					fetch(
						`${base}/api/trpc/companies.poolClaimConfiguration?input=${encodeURIComponent(JSON.stringify({ id: row.id }))}`,
						{ headers: { cookie } },
					);
				expect((await claimConfigurationRequest()).status).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...publicGrants,
							{ resource: "customer_pool", action: "claim", scope: "all" },
						],
					},
				});
				expect((await claimConfigurationRequest()).status).toBe(200);
				expect((await claimRequest(cookie)).status).toBe(200);
				expect((await claimRequest(cookie)).status).toBe(200);
				expect(
					await db.company.findUnique({
						where: { id: row.id },
						select: { poolState: true, ownerId: true, poolVersion: true },
					}),
				).toEqual({ poolState: "PRIVATE", ownerId: actor, poolVersion: 3 });
				expect(
					await db.customerPoolEvent.count({
						where: { companyId: row.id, kind: "CLAIM" },
					}),
				).toBe(1);
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: publicGrants },
				});
				expect((await claimRequest(cookie)).status).toBe(403);
				expect(
					await db.customerDocumentFolder.count({
						where: { companyId: row.id },
					}),
				).toBe(2);
				expect(
					(
						await moveDocument(
							publicDocument.id,
							2,
							publicDocument.folderId,
							true,
							cookie,
						)
					).status,
				).toBe(403);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...publicGrants,
							{ resource: "customer_pool", action: "update", scope: "all" },
						],
					},
				});
				expect(
					(
						await moveDocument(
							publicDocument.id,
							2,
							publicDocument.folderId,
							true,
							cookie,
						)
					).status,
				).toBe(404);
				expect(
					(
						await moveDocument(
							publicDocument.id,
							2,
							publicDocument.folderId,
							false,
							cookie,
						)
					).status,
				).toBe(200);
				expect(
					await db.customerDocument.findUnique({
						where: { id: publicDocument.id },
						select: { version: true, folderId: true },
					}),
				).toEqual({ version: 3, folderId: publicDocument.folderId });
				const documentUrl = `${base}/api/customer-documents/private/${row.id}/${document.id}`;
				const bundleUrl = `${base}/api/customer-documents/private/${row.id}/download-bundle`;
				const bundleRequest = (body: unknown, sessionCookie?: string) =>
					fetch(bundleUrl, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify(body),
					});
				const bundleInput = {
					documents: [{ id: document.id, version: document.version }],
				};
				expect((await bundleRequest(bundleInput)).status).toBe(401);
				expect((await bundleRequest(bundleInput, cookie)).status).toBe(403);
				expect((await fetch(documentUrl)).status).toBe(401);
				expect((await fetch(documentUrl, { headers: { cookie } })).status).toBe(
					403,
				);
				const documentGrants = [
					...grants,
					{ resource: "company", action: "download", scope: "own" },
					{ resource: "company", action: "delete_document", scope: "own" },
				];
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: documentGrants },
				});
				const downloaded = await fetch(documentUrl, { headers: { cookie } });
				expect(downloaded.status).toBe(200);
				expect(downloaded.headers.get("cache-control")).toBe(
					"private, no-store",
				);
				expect(await downloaded.text()).toBe("authenticated-content");
				expect(
					(await bundleRequest({ ...bundleInput, folderId: null }, cookie))
						.status,
				).toBe(400);
				expect(
					(
						await bundleRequest(
							{
								documents: [...bundleInput.documents, ...bundleInput.documents],
							},
							cookie,
						)
					).status,
				).toBe(400);
				expect(
					(
						await bundleRequest(
							{
								documents: [{ id: document.id, version: document.version + 1 }],
							},
							cookie,
						)
					).status,
				).toBe(409);
				const bundleResponse = await bundleRequest(bundleInput, cookie);
				expect(bundleResponse.status).toBe(200);
				expect(bundleResponse.headers.get("content-type")).toContain(
					"application/zip",
				);
				expect(bundleResponse.headers.get("cache-control")).toBe(
					"private, no-store",
				);
				expect(bundleResponse.headers.get("x-content-type-options")).toBe(
					"nosniff",
				);
				const bundleArchive = await Open.buffer(
					Buffer.from(await bundleResponse.arrayBuffer()),
				);
				expect(bundleArchive.files.length).toBe(1);
				expect(await bundleArchive.files[0]?.buffer()).toEqual(
					Buffer.from("authenticated-content"),
				);
				const multipleBundle = await bundleRequest(
					{
						documents: [
							{ id: publicDocument.id, version: 3 },
							...bundleInput.documents,
						],
					},
					cookie,
				);
				expect(multipleBundle.status).toBe(200);
				const multipleZip = await Open.buffer(
					Buffer.from(await multipleBundle.arrayBuffer()),
				);
				expect(multipleZip.files.length).toBe(2);
				expect(multipleZip.files[0]?.path).toBe(`001-${publicDocument.name}`);
				expect(multipleZip.files[1]?.path).toBe(`002-${document.name}`);
				const missingBundle = await bundleRequest(
					{
						documents: [
							...bundleInput.documents,
							{ id: randomUUID(), version: 1 },
						],
					},
					cookie,
				);
				expect(missingBundle.status).toBe(404);
				expect(missingBundle.headers.get("content-type")).not.toContain(
					"application/zip",
				);
				const actualBundleService = app.get(CustomerDocumentsService);
				const originalBatchRead =
					actualBundleService.documentsForBundle.bind(actualBundleService);
				let bundleReads = 0;
				const bundleDirectoriesBefore = new Set(await readdir(tmpdir()));
				const withdrawnBundleDirectories = new Set<string>();
				actualBundleService.documentsForBundle = async (
					...args: Parameters<CustomerDocumentsService["documentsForBundle"]>
				) => {
					bundleReads++;
					if (bundleReads === 2) {
						for (const name of await readdir(tmpdir()))
							if (
								name.startsWith("crm-document-bundle-") &&
								!bundleDirectoriesBefore.has(name)
							)
								withdrawnBundleDirectories.add(name);
						await db.accessRole.update({
							where: { id: roleId },
							data: { grants },
						});
					}
					return originalBatchRead(...args);
				};
				try {
					const withdrawnBeforeDelivery = await bundleRequest(
						bundleInput,
						cookie,
					);
					expect(bundleReads).toBe(2);
					expect(withdrawnBeforeDelivery.status).toBe(403);
					expect(
						withdrawnBeforeDelivery.headers.get("content-type"),
					).not.toContain("application/zip");
					expect(withdrawnBundleDirectories.size).toBe(1);
					for (const directory of withdrawnBundleDirectories)
						await expect(access(join(tmpdir(), directory))).rejects.toThrow();
				} finally {
					actualBundleService.documentsForBundle = originalBatchRead;
					await db.accessRole.update({
						where: { id: roleId },
						data: { grants: documentGrants },
					});
				}
				let changedBundleReads = 0;
				actualBundleService.documentsForBundle = async (
					...args: Parameters<CustomerDocumentsService["documentsForBundle"]>
				) => {
					changedBundleReads++;
					if (changedBundleReads === 2)
						await db.customerDocument.update({
							where: { id: document.id },
							data: { version: { increment: 1 } },
						});
					return originalBatchRead(...args);
				};
				try {
					const changedBeforeDelivery = await bundleRequest(
						bundleInput,
						cookie,
					);
					expect(changedBundleReads).toBe(2);
					expect(changedBeforeDelivery.status).toBe(409);
					expect(
						changedBeforeDelivery.headers.get("content-type"),
					).not.toContain("application/zip");
				} finally {
					actualBundleService.documentsForBundle = originalBatchRead;
					await db.customerDocument.update({
						where: { id: document.id },
						data: { version: document.version },
					});
				}
				const removeDocument = (version: number, sessionCookie?: string) =>
					fetch(documentUrl, {
						method: "DELETE",
						headers: {
							"content-type": "application/json",
							...(sessionCookie ? { cookie: sessionCookie } : {}),
						},
						body: JSON.stringify({ version }),
					});
				expect((await removeDocument(document.version)).status).toBe(401);
				expect(
					(await removeDocument(document.version + 1, cookie)).status,
				).toBe(409);
				expect(
					(
						await db.customerDocument.findUniqueOrThrow({
							where: { id: document.id },
						})
					).status,
				).toBe("READY");
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				expect((await fetch(documentUrl, { headers: { cookie } })).status).toBe(
					403,
				);
				expect((await removeDocument(document.version, cookie)).status).toBe(
					403,
				);
				expect((await bundleRequest(bundleInput, cookie)).status).toBe(403);
				expect(
					await readVerifiedCustomerDocument(
						root,
						document.storageKey,
						document,
						100,
					),
				).toEqual(Buffer.from("authenticated-content"));
				await db.accessRole.update({
					where: { id: roleId },
					data: { grants: documentGrants },
				});
				expect((await removeDocument(document.version, cookie)).status).toBe(
					200,
				);
				expect(
					(
						await db.customerDocument.findUniqueOrThrow({
							where: { id: document.id },
						})
					).status,
				).toBe("DELETED");
				expect((await fetch(documentUrl, { headers: { cookie } })).status).toBe(
					404,
				);
				expect((await readdir(root)).includes(document.storageKey)).toBe(false);
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: [
							...grants,
							{ resource: "company", action: "update", scope: "own" },
						],
					},
				});
				expect(
					(
						await moveDocument(
							publicDocument.id,
							3,
							publicDocument.folderId,
							false,
							cookie,
						)
					).status,
				).toBe(200);
				expect(
					(await refreshDocuments([publicDocument.id], false, cookie)).status,
				).toBe(200);
				await db.session.deleteMany({ where: { userId: actor } });
				expect(
					(await generateOrderDocument(generationInput, cookie)).status,
				).toBe(401);
				expect((await bulkRequest(bulkInput, cookie)).status).toBe(401);
				expect((await fetch(previewUrl, { headers: { cookie } })).status).toBe(
					401,
				);
				expect((await fetch(templateUrl, { headers: { cookie } })).status).toBe(
					401,
				);
				expect((await uploadTemplate(templateInput, cookie)).status).toBe(401);
				expect(
					(await archiveMail({ attachmentId: "missing" }, cookie)).status,
				).toBe(401);
				expect(
					(await archiveMail({ attachmentId: "missing" }, cookie, true)).status,
				).toBe(401);
				expect(
					(
						await moveDocument(
							publicDocument.id,
							3,
							publicDocument.folderId,
							false,
							cookie,
						)
					).status,
				).toBe(401);
				expect(
					(await refreshDocuments([publicDocument.id], false, cookie)).status,
				).toBe(401);
			} finally {
				app?.getHttpServer().closeAllConnections();
				await app?.close();
				if (httpGenerationOrderId) {
					const generatedDocuments = await db.customerDocument.findMany({
						where: {
							sourceOrderId: httpGenerationOrderId,
							uploadedById: actor,
						},
					});
					await db.salesOrderDocumentGeneration.deleteMany({
						where: { orderId: httpGenerationOrderId },
					});
					await db.customerDocument.deleteMany({
						where: {
							sourceOrderId: httpGenerationOrderId,
							uploadedById: actor,
						},
					});
					for (const document of generatedDocuments)
						await deleteCustomerDocumentStorage(root, document.storageKey);
					expect(
						await db.salesOrderDocumentGeneration.count({
							where: { orderId: httpGenerationOrderId },
						}),
					).toBe(0);
				}
				if (httpGenerationDealId)
					await db.deal.deleteMany({ where: { id: httpGenerationDealId } });
				if (httpTemplateId) {
					await db.salesOrderDocumentTemplateVersion.deleteMany({
						where: { templateId: httpTemplateId },
					});
					await db.salesOrderDocumentTemplate.delete({
						where: { id: httpTemplateId },
					});
					expect(
						await db.salesOrderDocumentTemplateVersion.count({
							where: { templateId: httpTemplateId },
						}),
					).toBe(0);
				}
				if (archivedAttachmentId) {
					const archiveDocuments = await db.customerDocument.findMany({
						where: {
							sourceAttachmentId: archivedAttachmentId,
							uploadedById: actor,
						},
					});
					await db.customerDocument.deleteMany({
						where: {
							sourceAttachmentId: archivedAttachmentId,
							uploadedById: actor,
						},
					});
					for (const document of archiveDocuments)
						await deleteCustomerDocumentStorage(root, document.storageKey);
					expect(
						await db.customerDocument.count({
							where: {
								sourceAttachmentId: archivedAttachmentId,
								uploadedById: actor,
							},
						}),
					).toBe(0);
				}
				if (archiveThreadId)
					await db.emailThread.deleteMany({ where: { id: archiveThreadId } });
				await db.customerSchedule.deleteMany({
					where: {
						companyId: row.id,
						createdById: { in: [actor, foreignScheduleCreator] },
					},
				});
				expect(
					await db.customerSchedule.count({
						where: {
							companyId: row.id,
							createdById: { in: [actor, foreignScheduleCreator] },
						},
					}),
				).toBe(0);
				await db.user.deleteMany({ where: { id: foreignScheduleCreator } });
				expect(
					await db.user.count({ where: { id: foreignScheduleCreator } }),
				).toBe(0);
				const documents = await db.customerDocument.findMany({
					where: { companyId: row.id },
				});
				await db.customerDocument.deleteMany({ where: { companyId: row.id } });
				await db.customerDocumentFolder.deleteMany({
					where: { companyId: row.id },
				});
				for (const document of documents)
					await deleteCustomerDocumentStorage(root, document.storageKey);
				await rmdir(root);
				await db.session.deleteMany({ where: { userId: actor } });
				await db.account.deleteMany({ where: { id: `${actor}-credential` } });
				await db.customerOwnerTransferReceipt.deleteMany({
					where: { actorId: actor },
				});
				await db.accessRole.update({ where: { id: roleId }, data: { grants } });
				await db.organization.update({
					where: { id: WORKSPACE_ID },
					data: { slug: workspace.slug },
				});
				if (previousRoot === undefined)
					delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
				else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousRoot;
			}
		},
		process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH ? 150_000 : 30_000,
	);
	test("multipart upload controller persists matching SQL metadata and verified disk content", async () => {
		const row = await company();
		const root = await mkdtemp(join(tmpdir(), "crm-upload-sql-"));
		const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
		const session = { user: { id: actor } } as unknown as UserSession<
			typeof auth
		>;
		const controller = new CustomerDocumentUploadController(
			new CustomerDocumentUploadService(db),
		);
		const request = Object.assign(
			Readable.from([
				'--sqlfixture\r\nContent-Disposition: form-data; name="file"; filename="actual.txt"\r\nContent-Type: text/plain\r\n\r\nisolated-content\r\n--sqlfixture--\r\n',
			]),
			{
				headers: { "content-type": "multipart/form-data; boundary=sqlfixture" },
				aborted: false,
			},
		) as unknown as Request;
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: {
					grants: [
						...grants,
						{ resource: "company", action: "update", scope: "own" },
					],
				},
			});
			const result = await controller.privateUpload(
				row.id,
				{},
				request,
				session,
			);
			const stored = await db.customerDocument.findUniqueOrThrow({
				where: { id: result.id },
			});
			expect(
				await db.accessAudit.count({
					where: {
						actorId: actor,
						action: "customer_document.upload",
						targetId: result.id,
					},
				}),
			).toBe(1);
			expect(stored.companyId).toBe(row.id);
			expect(stored.uploadedById).toBe(actor);
			expect(stored.status).toBe("READY");
			expect(stored.byteSize).toBe(16n);
			expect(
				await readVerifiedCustomerDocument(
					root,
					stored.storageKey,
					stored,
					100,
				),
			).toEqual(Buffer.from("isolated-content"));
			const module = await Test.createTestingModule({
				controllers: [CustomerDocumentUploadController],
				providers: [
					{
						provide: CustomerDocumentUploadService,
						useValue: new CustomerDocumentUploadService(db),
					},
				],
			}).compile();
			const app = module.createNestApplication(new ExpressAdapter(), {
				logger: false,
			});
			app.use(
				(
					req: Request & { session?: unknown },
					_res: unknown,
					next: () => void,
				) => {
					if (req.headers["x-fixture-session"] === "isolated")
						req.session = session;
					next();
				},
			);
			try {
				await app.listen(0, "127.0.0.1");
				const body = new FormData();
				body.append("file", new Blob(["network-content"]), "network.txt");
				const response = await fetch(
					`${await app.getUrl()}/api/customer-documents/private/${row.id}`,
					{
						method: "POST",
						headers: { "x-fixture-session": "isolated" },
						body,
					},
				);
				expect(response.status).toBe(201);
				const receipt = (await response.json()) as { id: string };
				const network = await db.customerDocument.findUniqueOrThrow({
					where: { id: receipt.id },
				});
				expect(network.uploadedById).toBe(actor);
				expect(
					await readVerifiedCustomerDocument(
						root,
						network.storageKey,
						network,
						100,
					),
				).toEqual(Buffer.from("network-content"));
				const folderBody = new FormData();
				folderBody.append("file", new Blob(["folder-first"]), "folder/a.txt");
				folderBody.append(
					"file",
					new Blob(["folder-second"]),
					"folder/sub/b.txt",
				);
				const folderResponse = await fetch(
					`${await app.getUrl()}/api/customer-documents/private/${row.id}/folder`,
					{
						method: "POST",
						headers: { "x-fixture-session": "isolated" },
						body: folderBody,
					},
				);
				expect(folderResponse.status).toBe(201);
				const folderReceipt = (await folderResponse.json()) as {
					documents: Array<{ id: string; relativePath: string }>;
				};
				expect(folderReceipt.documents).toHaveLength(2);
				for (const document of folderReceipt.documents) {
					const metadata = await db.customerDocument.findUniqueOrThrow({
						where: { id: document.id },
					});
					expect(metadata.companyId).toBe(row.id);
					expect(
						await readVerifiedCustomerDocument(
							root,
							metadata.storageKey,
							metadata,
							100,
						),
					).toEqual(
						Buffer.from(
							document.relativePath === "folder/a.txt"
								? "folder-first"
								: "folder-second",
						),
					);
				}
				expect(
					await db.customerDocumentFolder.count({
						where: { companyId: row.id },
					}),
				).toBe(2);
				expect(
					await db.accessAudit.count({
						where: {
							actorId: actor,
							targetId: row.id,
							action: "customer_document.upload_folder",
						},
					}),
				).toBe(1);
			} finally {
				await app.close();
			}
		} finally {
			await db.customerDocument.deleteMany({ where: { companyId: row.id } });
			await db.customerDocumentFolder.deleteMany({
				where: { companyId: row.id },
			});
			for (const key of await readdir(root))
				await deleteCustomerDocumentStorage(root, key);
			await rmdir(root);
			if (previous === undefined)
				delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("document upload rechecks editing and folder ownership before committing SQL metadata", async () => {
		const row = await company();
		const other = await company();
		const folder = await db.customerDocumentFolder.create({
			data: { companyId: other.id, name: "foreign" },
		});
		const uploads = new CustomerDocumentUploadService(db);
		const target = { companyId: row.id, folderId: null };
		const file = {
			name: "isolated.txt",
			contentType: "text/plain",
			byteSize: 4,
			sha256: "0".repeat(64),
			storageKey: randomUUID(),
		};
		const editable = [
			...grants,
			{ resource: "company", action: "update", scope: "own" },
		];
		try {
			await expect(uploads.authorize(actor, target)).rejects.toThrow(
				"文档操作权限",
			);
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: editable },
			});
			expect(await uploads.authorize(actor, target)).toEqual(target);
			await expect(
				uploads.commit(actor, { ...target, folderId: folder.id }, file),
			).rejects.toThrow("文件夹不存在");
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			await expect(uploads.commit(actor, target, file)).rejects.toThrow(
				"文档操作权限",
			);
			expect(
				await db.customerDocument.count({
					where: { storageKey: file.storageKey },
				}),
			).toBe(0);
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: editable },
			});
			const result = await uploads.commit(actor, target, file);
			const failedFile = { ...file, storageKey: randomUUID() };
			const brokenAudit = db.$extends({
				query: {
					accessAudit: {
						create: async () => {
							throw new Error("isolated audit failure");
						},
					},
				},
			});
			await expect(
				new CustomerDocumentUploadService(brokenAudit as unknown as Db).commit(
					actor,
					target,
					failedFile,
				),
			).rejects.toThrow("isolated audit failure");
			expect(
				await db.customerDocument.count({
					where: { storageKey: failedFile.storageKey },
				}),
			).toBe(0);
			expect(await uploads.receipt(actor, target, file)).toEqual(result);
			const folderFiles = [
				{
					relativePath: "quotes/2026/quote.txt",
					contentType: file.contentType,
					byteSize: file.byteSize,
					sha256: file.sha256,
					storageKey: randomUUID(),
				},
			];
			const batch = await uploads.commitFolder(actor, target, folderFiles);
			const failedFolder = folderFiles.map((item) => ({
				...item,
				relativePath: "rollback/nested/file.txt",
				storageKey: randomUUID(),
			}));
			await expect(
				new CustomerDocumentUploadService(
					brokenAudit as unknown as Db,
				).commitFolder(actor, target, failedFolder),
			).rejects.toThrow("isolated audit failure");
			expect(
				await db.customerDocument.count({
					where: {
						storageKey: { in: failedFolder.map((item) => item.storageKey) },
					},
				}),
			).toBe(0);
			expect(
				await db.customerDocumentFolder.count({
					where: { companyId: row.id, name: "rollback" },
				}),
			).toBe(0);
			expect(
				await uploads.folderReceipt(actor, target, failedFolder),
			).toBeNull();
			expect(await uploads.folderReceipt(actor, target, folderFiles)).toEqual(
				batch,
			);
			await expect(
				uploads.folderReceipt(
					actor,
					target,
					folderFiles.map((item) => ({
						...item,
						relativePath: "wrong/2026/quote.txt",
					})),
				),
			).rejects.toThrow("path mismatch");
			expect(batch).toHaveLength(1);
			expect(
				await db.customerDocument.count({
					where: {
						id: batch[0]?.id,
						companyId: row.id,
						uploadedById: actor,
						status: "READY",
					},
				}),
			).toBe(1);
			expect(
				await db.customerDocumentFolder.count({ where: { companyId: row.id } }),
			).toBe(2);
			expect(
				await db.customerDocument.count({
					where: {
						storageKey: file.storageKey,
						companyId: row.id,
						uploadedById: actor,
						status: "READY",
					},
				}),
			).toBe(1);
		} finally {
			await db.customerDocument.deleteMany({ where: { companyId: row.id } });
			await db.customerDocumentFolder.deleteMany({
				where: { companyId: row.id },
			});
			await db.customerDocumentFolder.deleteMany({ where: { id: folder.id } });
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("document download metadata intersects fresh private and public grants and follows current pool state", async () => {
		const row = await company();
		const document = await db.customerDocument.create({
			data: {
				companyId: row.id,
				name: "isolated.bin",
				contentType: "application/octet-stream",
				byteSize: BigInt(4),
				sha256: "0".repeat(64),
				storageKey: randomUUID(),
				uploadedById: actor,
				status: "READY",
			},
		});
		const documents = new CustomerDocumentsService(db);
		const input = { companyId: row.id, documentId: document.id };
		const privateGrants = [
			...grants,
			{ resource: "company", action: "download", scope: "own" },
		];
		try {
			await expect(
				documents.documentForOperation(actor, input, "download"),
			).rejects.toThrow("文档操作权限");
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: privateGrants },
			});
			expect(
				(await documents.documentForOperation(actor, input, "download")).id,
			).toBe(document.id);
			await db.company.update({
				where: { id: row.id },
				data: { ownerId: null },
			});
			await expect(
				documents.documentForOperation(actor, input, "download"),
			).rejects.toThrow("文档操作权限");
			await db.company.update({
				where: { id: row.id },
				data: {
					poolState: "PUBLIC",
					poolEnteredAt: new Date(),
					poolVersion: 2,
				},
			});
			await expect(
				documents.documentForOperation(actor, input, "download", true),
			).rejects.toThrow("文档操作权限");
			const publicGrants = [
				...privateGrants,
				{ resource: "customer_pool", action: "read", scope: "all" },
				{ resource: "customer_pool", action: "download", scope: "all" },
			];
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: publicGrants },
			});
			expect(
				(await documents.documentForOperation(actor, input, "download", true))
					.id,
			).toBe(document.id);
			for (const removed of ["read", "download"]) {
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: publicGrants.filter(
							(grant) =>
								!(
									grant.resource === "customer_pool" && grant.action === removed
								),
						),
					},
				});
				await expect(
					documents.documentForOperation(actor, input, "download", true),
				).rejects.toThrow("文档操作权限");
			}
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: publicGrants },
			});
			await db.company.update({
				where: { id: row.id },
				data: { poolState: "PRIVATE", ownerId: actor, poolVersion: 3 },
			});
			await expect(
				documents.documentForOperation(actor, input, "download", true),
			).rejects.toThrow("文档操作权限");
			expect(
				(await documents.documentForOperation(actor, input, "download")).id,
			).toBe(document.id);
			await db.customerDocument.update({
				where: { id: document.id },
				data: { status: "DELETING" },
			});
			await expect(
				documents.documentForOperation(actor, input, "download"),
			).rejects.toThrow();
		} finally {
			await db.customerDocument.deleteMany({
				where: { id: document.id, storageKey: document.storageKey },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("claim preflight reads the actor limit and rejects withdrawn grants without changing pool ownership", async () => {
		const row = await company();
		const claimGrants = [
			...grants,
			{ resource: "customer_pool", action: "read", scope: "all" },
			{ resource: "customer_pool", action: "claim", scope: "all" },
		];
		try {
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: claimGrants },
			});
			await expect(service.claimConfiguration(actor, row.id)).rejects.toThrow(
				"不能领取",
			);
			await db.company.update({
				where: { id: row.id },
				data: {
					poolState: "PUBLIC",
					ownerId: null,
					poolPreviousOwnerId: actor,
					poolEnteredAt: new Date(),
					poolVersion: 2,
				},
			});
			const unlimited = await service.claimConfiguration(actor, row.id);
			expect(unlimited.limit).toBeNull();
			expect(unlimited.poolVersion).toBe(2);
			expect(unlimited.settings.showHistoricalDealsAfterClaim).toBe(false);
			await db.customerPoolClaimLimit.create({
				data: { userId: actor, quantity: 3, period: "WEEK" },
			});
			const limited = await service.claimConfiguration(actor, row.id);
			expect(limited.limit).toEqual({
				quantity: 3,
				period: "WEEK",
				version: 1,
			});
			for (const removed of ["claim", "read"]) {
				await db.accessRole.update({
					where: { id: roleId },
					data: {
						grants: claimGrants.filter(
							(grant) =>
								!(
									grant.resource === "customer_pool" && grant.action === removed
								),
						),
					},
				});
				await expect(service.claimConfiguration(actor, row.id)).rejects.toThrow(
					"领取的权限",
				);
			}
			await db.accessRole.update({
				where: { id: roleId },
				data: { grants: claimGrants },
			});
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: new Date() },
			});
			await expect(service.claimConfiguration(actor, row.id)).rejects.toThrow();
			expect(
				await db.company.findUnique({
					where: { id: row.id },
					select: { poolState: true, ownerId: true, poolVersion: true },
				}),
			).toEqual({ poolState: "PUBLIC", ownerId: null, poolVersion: 2 });
			expect(
				await db.customerPoolEvent.count({ where: { companyId: row.id } }),
			).toBe(0);
		} finally {
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: null },
			});
			await db.customerPoolClaimLimit.deleteMany({ where: { userId: actor } });
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("the runner persists and executes an enabled rule through a real leased SQL job", async () => {
		const row = await company();
		await db.customerFollower.create({
			data: { companyId: row.id, userId: actor },
		});
		await db.company.update({
			where: { id: row.id },
			data: { createdAt: new Date(Date.now() - 3 * 86_400_000) },
		});
		const group = await db.customerGroup.create({
			data: { name: namespace, createdById: actor },
		});
		groupIds.push(group.id);
		await db.customerGroupMembership.create({
			data: { companyId: row.id, groupId: group.id, createdById: actor },
		});
		const rule = await db.customerPoolRule.create({
			data: {
				name: namespace,
				enabled: true,
				target: { kind: "GROUP", groupId: group.id },
				condition: "NO_CONTACT",
				days: 1,
				startsAt: new Date(Date.now() - 86_400_000),
				createdById: actor,
				configuredById: actor,
			},
		});
		ruleIds.push(rule.id);
		await db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: [
					...grants,
					{ resource: "settings", action: "manage", scope: "all" },
				],
			},
		});
		const runner = new CustomerPoolRuleRunnerService(db, service);
		try {
			await runner.tick();
			const current = await db.company.findUniqueOrThrow({
				where: { id: row.id },
			});
			expect(current.poolState).toBe("PUBLIC");
			expect(current.poolEntryMethod).toBe("RULE");
			expect(current.poolVersion).toBe(2);
			expect(current.followingVersion).toBe(1);
			expect(
				await db.customerFollower.count({ where: { companyId: row.id } }),
			).toBe(0);
			const runs = await db.customerPoolRuleRun.findMany({
				where: { ruleId: rule.id },
			});
			expect(runs).toHaveLength(1);
			expect(runs[0]?.status).toBe("COMPLETE");
			expect(runs[0]?.leaseId).toBeNull();
			const events = await db.customerPoolEvent.findMany({
				where: { companyId: row.id },
			});
			expect(events).toHaveLength(1);
			expect(events[0]?.kind).toBe("AUTO_RELEASE");
			expect(events[0]?.ruleId).toBe(rule.id);
		} finally {
			await runner.onApplicationShutdown();
			await db.customerPoolRule.update({
				where: { id: rule.id },
				data: { enabled: false },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("a leased segment rule releases only readable customers matching the saved continent", async () => {
		const asian = await company();
		const codePriority = await company();
		const european = await company();
		const unowned = await company();
		const old = new Date(Date.now() - 3 * 86_400_000);
		await db.$transaction(async (tx) => {
			await tx.company.update({
				where: { id: asian.id },
				data: { country: "中国", countryCode: " CN ", createdAt: old },
			});
			await tx.company.update({
				where: { id: codePriority.id },
				data: { country: "印度", countryCode: "US", createdAt: old },
			});
			await tx.company.update({
				where: { id: european.id },
				data: { country: "俄罗斯", countryCode: "RU", createdAt: old },
			});
			await tx.company.update({
				where: { id: unowned.id },
				data: {
					country: "中国",
					countryCode: "CN",
					ownerId: null,
					createdAt: old,
				},
			});
		});
		const segment = await db.customerSegment.create({
			data: {
				userId: actor,
				name: "Asia rule fixture",
				normalizedName: "asia rule fixture",
				filters: { continent: "ASIA", q: namespace },
			},
		});
		const rule = await db.customerPoolRule.create({
			data: {
				name: namespace,
				enabled: true,
				target: { kind: "SEGMENT", segmentId: segment.id },
				condition: "NO_CONTACT",
				days: 1,
				startsAt: new Date(Date.now() - 86_400_000),
				createdById: actor,
				configuredById: actor,
			},
		});
		ruleIds.push(rule.id);
		await db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: [
					...grants,
					{ resource: "settings", action: "manage", scope: "all" },
				],
			},
		});
		const runner = new CustomerPoolRuleRunnerService(db, service);
		try {
			await runner.tick();
			const released = await db.company.findUniqueOrThrow({
				where: { id: asian.id },
			});
			expect(released).toMatchObject({
				poolState: "PUBLIC",
				poolEntryMethod: "RULE",
				poolVersion: 2,
			});
			for (const row of [codePriority, european, unowned])
				expect(
					(await db.company.findUniqueOrThrow({ where: { id: row.id } }))
						.poolState,
				).toBe("PRIVATE");
			const events = await db.customerPoolEvent.findMany({
				where: { ruleId: rule.id },
			});
			expect(events.map((event) => event.companyId)).toEqual([asian.id]);
			const runs = await db.customerPoolRuleRun.findMany({
				where: { ruleId: rule.id },
			});
			expect(runs).toHaveLength(1);
			expect(runs[0]).toMatchObject({ status: "COMPLETE", leaseId: null });
		} finally {
			await runner.onApplicationShutdown();
			await db.customerPoolRule.update({
				where: { id: rule.id },
				data: { enabled: false },
			});
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
	});
	test("business followers are cleared on release and rebuilt only for the current claimant", async () => {
		const row = await company();
		const claimant = `${namespace}-follower-claimant`;
		await db.user.create({
			data: { id: claimant, name: claimant, email: `${claimant}@example.test` },
		});
		await db.member.create({
			data: {
				id: claimant,
				userId: claimant,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: { userId: claimant, roleIds: [roleId] },
		});
		await db.customerFollower.createMany({
			data: [
				{ companyId: row.id, userId: actor },
				{ companyId: row.id, userId: claimant },
			],
		});
		await db.accessRole.update({
			where: { id: roleId },
			data: {
				grants: [
					...grants,
					{ resource: "customer_pool", action: "read", scope: "all" },
					{ resource: "customer_pool", action: "claim", scope: "all" },
				],
			},
		});
		try {
			await service.release(actor, {
				companyId: row.id,
				version: 1,
				requestId: randomUUID(),
				reasonId,
			});
			expect(
				await db.customerFollower.count({ where: { companyId: row.id } }),
			).toBe(0);
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: row.id } }))
					.followingVersion,
			).toBe(1);
			expect(
				await recordActionAllowed(db, actor, "company", row.id, "read"),
			).toBe(false);
			const input = { companyId: row.id, version: 2, requestId: randomUUID() };
			const result = await service.claim(claimant, input);
			expect(await service.claim(claimant, input)).toEqual(result);
			expect(
				(
					await db.customerFollower.findMany({
						where: { companyId: row.id },
						select: { userId: true },
					})
				).map((item) => item.userId),
			).toEqual([claimant]);
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: row.id } }))
					.followingVersion,
			).toBe(2);
			expect(
				await recordActionAllowed(db, actor, "company", row.id, "read"),
			).toBe(false);
			expect(
				await recordActionAllowed(db, claimant, "company", row.id, "read"),
			).toBe(true);
			expect(
				await db.customerPoolEvent.count({ where: { companyId: row.id } }),
			).toBe(2);
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			await expect(service.claim(claimant, input)).rejects.toThrow();
		} finally {
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
			await db.accessAudit.deleteMany({ where: { actorId: claimant } });
			await db.user.delete({ where: { id: claimant } });
		}
	});

	test("concurrent release permits one transition and preserves previous owner and reason snapshot", async () => {
		const row = await company();
		const outcomes = await Promise.allSettled(
			[randomUUID(), randomUUID()].map((requestId) =>
				service.release(actor, {
					companyId: row.id,
					version: 1,
					requestId,
					reasonId,
				}),
			),
		);
		expect(
			outcomes.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		expect(
			outcomes.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		const current = await db.company.findUniqueOrThrow({
			where: { id: row.id },
		});
		expect(current.poolState).toBe("PUBLIC");
		expect(current.ownerId).toBeNull();
		expect(current.poolPreviousOwnerId).toBe(actor);
		expect(current.poolVersion).toBe(2);
		const events = await db.customerPoolEvent.findMany({
			where: { companyId: row.id },
		});
		expect(events).toHaveLength(1);
		expect(events[0]?.previousOwnerId).toBe(actor);
		expect(events[0]?.reasonName).toBe(namespace.slice(0, 50));
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					targetId: row.id,
					action: "customer.pool.release",
				},
			}),
		).toBe(1);
	});

	test("replays the same request once but rejects conflicting reuse and revoked replay", async () => {
		const row = await company();
		const input = {
			companyId: row.id,
			version: 1,
			requestId: randomUUID(),
			reasonId,
		};
		const receipt = await service.release(actor, input);
		expect(await service.release(actor, input)).toEqual(receipt);
		await expect(
			service.release(actor, { ...input, reasonId: null }),
		).rejects.toThrow();
		await db.accessRole.update({
			where: { id: roleId },
			data: { grants: grants.slice(0, 1) },
		});
		try {
			await expect(service.release(actor, input)).rejects.toThrow();
		} finally {
			await db.accessRole.update({ where: { id: roleId }, data: { grants } });
		}
		expect(
			await db.customerPoolEvent.count({ where: { companyId: row.id } }),
		).toBe(1);
		expect(
			await db.accessAudit.count({
				where: { actorId: actor, targetId: row.id },
			}),
		).toBe(1);
	});

	test("required reason rejects before changing state or recording an event", async () => {
		const row = await company();
		await expect(
			service.release(actor, {
				companyId: row.id,
				version: 1,
				requestId: randomUUID(),
				reasonId: null,
			}),
		).rejects.toThrow();
		expect(
			await db.company.findUniqueOrThrow({ where: { id: row.id } }),
		).toEqual(row);
		expect(
			await db.customerPoolEvent.count({ where: { companyId: row.id } }),
		).toBe(0);
		expect(await db.accessAudit.count({ where: { targetId: row.id } })).toBe(0);
	});

	test("an event constraint failure rolls back the preceding customer update", async () => {
		const row = await company();
		await db.customerFollower.create({
			data: { companyId: row.id, userId: actor },
		});
		await db.customerPoolEvent.create({
			data: {
				companyId: row.id,
				kind: "RELEASE",
				actorId: actor,
				requestId: randomUUID(),
				requestHash: "0".repeat(64),
				previousOwnerId: actor,
				poolVersion: 2,
				settingsVersion: 1,
			},
		});
		await expect(
			service.release(actor, {
				companyId: row.id,
				version: 1,
				requestId: randomUUID(),
				reasonId,
			}),
		).rejects.toThrow();
		expect(
			await db.company.findUniqueOrThrow({ where: { id: row.id } }),
		).toEqual(row);
		expect(
			await db.customerPoolEvent.count({ where: { companyId: row.id } }),
		).toBe(1);
		expect(await db.accessAudit.count({ where: { targetId: row.id } })).toBe(0);
		expect(
			await db.customerFollower.count({
				where: { companyId: row.id, userId: actor },
			}),
		).toBe(1);
	});
});
