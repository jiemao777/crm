import { expect, test } from "bun:test";
import { db, Prisma } from "@crm/db";
import {
	assertStoredContactDuplicateAllowed,
	assertStoredCustomerDuplicateAllowed,
	assertStoredCustomerPoolOwnership,
	CustomerDuplicateScopeError,
	checkCustomerDuplicates,
	customerAutomaticMatchingScope,
	readCustomerDuplicateScope,
	resolveAutomaticCustomerPoolAssignment,
	resolveAutomaticCustomerPoolGroup,
	resolveNewCustomerPoolGroup,
} from "@crm/db/customer-duplicate-check";
import {
	customerDuplicateFields,
	customerDuplicateRejection,
	defaultCustomerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import { applyCustomerRecycleTransition } from "@crm/db/customer-recycle-transition";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException } from "@nestjs/common";
import type { z } from "zod";
import { fileMailThread } from "../../agent/agent/lib/mail-intake";
import createCompanyTool from "../../agent/agent/tools/create_company";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { companyCreateInput } from "../src/companies/companies.contracts";
import { CompaniesService } from "../src/companies/companies.service";
import { CompanyDirectoryService } from "../src/companies/company-directory.service";
import type { customerBulkFieldInput } from "../src/companies/customer-bulk-fields.contracts";
import { CustomerBulkFieldsService } from "../src/companies/customer-bulk-fields.service";
import { CustomerDuplicateSearchService } from "../src/companies/customer-duplicate-search.service";
import { CustomerFollowingMembersService } from "../src/companies/customer-following-members.service";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { customerImportHash } from "../src/companies/customer-import-hash";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { CustomerPoolTransitionsService } from "../src/companies/customer-pool-transitions.service";
import { ContactsService } from "../src/contacts/contacts.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	persistMatchedCalendarEvent,
	projectMatchedCalendarEvent,
} from "../src/google/calendar-match-write";
import { ConversationService } from "../src/google/conversation.service";
import { GoogleMatchService } from "../src/google/google-match.service";
import { MailLeadIntakeService } from "../src/mail/mail-lead-intake.service";
import { assertSingleToolResult } from "./support/assert-single-tool-result";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	target.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(target.pathname)
)
	throw Error("Owned pool duplicate scope database required");

test("save checks and search apply actual group scope and bind confirmations to scope versions", async () => {
	try {
		await useEmptyCustomerFieldCatalog(db);
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned duplicate scope",
				slug: "owned-duplicate-scope",
				createdAt: new Date(),
			},
		});
		for (const id of ["owner", "other", "no-group"]) {
			await db.user.create({
				data: { id, name: id, email: `${id}@example.test` },
			});
			await db.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role: id === "owner" ? "owner" : "member",
					createdAt: new Date(),
				},
			});
			if (id !== "owner") {
				await db.accessRole.create({
					data: {
						id,
						name: id,
						grants: [
							{ resource: "company", action: "read", scope: "all" },
							{ resource: "company", action: "duplicate_search", scope: "all" },
							{ resource: "contact", action: "read", scope: "all" },
							{ resource: "customer_pool", action: "read", scope: "all" },
						],
					},
				});
				await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
			}
		}
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		for (const id of ["first", "second"])
			await db.customerPoolGroup.create({
				data: { id, name: id, createdById: "owner" },
			});
		await db.customerPoolGroupMember.createMany({
			data: [
				{ groupId: "first", userId: "owner", addedById: "owner" },
				{ groupId: "second", userId: "other", addedById: "owner" },
			],
		});
		await db.customerPoolOrganizationSettings.create({
			data: {
				id: WORKSPACE_ID,
				enabled: true,
				defaultGroupId: "first",
				activeDuplicateScope: "POOL_GROUP",
				updatedById: "owner",
			},
		});
		expect(
			await db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, { ownerId: null }),
			),
		).toBe("first");
		expect(
			await db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).toBe("first");
		await expect(
			db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, {
					ownerId: "owner",
					poolGroupId: "second",
				}),
			),
		).rejects.toThrow(CustomerDuplicateScopeError);
		await expect(
			db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, { ownerId: "no-group" }),
			),
		).rejects.toThrow(CustomerDuplicateScopeError);
		await expect(
			db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, {
					ownerId: null,
					poolGroupId: "missing",
				}),
			),
		).rejects.toThrow(CustomerDuplicateScopeError);
		await db.customerPoolGroupMember.create({
			data: { groupId: "second", userId: "owner", addedById: "owner" },
		});
		await expect(
			db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).rejects.toThrow(CustomerDuplicateScopeError);
		expect(
			await db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, {
					ownerId: "owner",
					poolGroupId: "second",
				}),
			),
		).toBe("second");
		await db.customerPoolGroupMember.delete({
			where: { groupId_userId: { groupId: "second", userId: "owner" } },
		});
		await db.user.update({
			where: { id: "other" },
			data: { disabledAt: new Date() },
		});
		await expect(
			db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, { ownerId: "other" }),
			),
		).rejects.toThrow(CustomerDuplicateScopeError);
		await db.user.update({
			where: { id: "other" },
			data: { disabledAt: null },
		});
		const companies = new CompaniesService(
			db,
			{ companyCreated: async () => {} } as never,
			{} as never,
			{ backfill: async () => {} } as never,
			{} as never,
			{} as never,
		);
		const selected = await companies.create(
			companyCreateInput.parse({
				name: "Owned explicit creation",
				ownerId: "owner",
				poolGroupId: "first",
				customerType: "LEAD",
			}),
		);
		expect(
			(await companies.creationPoolGroups("owner", "owner")).groups.map(
				(group) => group.id,
			),
		).toEqual(["first"]);
		expect(
			(await companies.creationPoolGroups("owner", null)).defaultGroupId,
		).toBe("first");
		await expect(
			companies.creationPoolGroups("no-group", "no-group"),
		).rejects.toThrow();
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: selected.id } }))
				.poolGroupId,
		).toBe("first");
		await expect(
			companies.create(
				companyCreateInput.parse({
					name: "Rejected foreign group",
					ownerId: "owner",
					poolGroupId: "second",
				}),
			),
		).rejects.toThrow("客户负责人不属于所选公海组");
		expect(
			await db.company.count({ where: { name: "Rejected foreign group" } }),
		).toBe(0);
		await db.customerFollower.deleteMany({ where: { companyId: selected.id } });
		await db.company.delete({ where: { id: selected.id } });
		const importWriter = new CustomerImportWriterService(
			db,
			new AccessService(db),
		);
		const importer = new CustomerImportService(db, new AccessService(db));
		expect(
			(await importer.poolGroups("owner", "PRIVATE")).groups.map(
				(group) => group.id,
			),
		).toEqual(["first"]);
		expect((await importer.poolGroups("owner", "PUBLIC")).defaultGroupId).toBe(
			"first",
		);
		await expect(importer.poolGroups("no-group", "PRIVATE")).rejects.toThrow();
		const previewInput = {
			csv: "Name\nOwned preview",
			mapping: [{ field: "name" as const, column: 0 }],
			poolGroupId: "first",
		};
		const importPreview = await importer.preview("owner", previewInput);
		expect(importPreview.organizationPoolSelection).toEqual({
			groupId: "first",
			settingsVersion: 1,
			groupVersion: 1,
		});
		await expect(
			importer.start("owner", {
				...previewInput,
				requestId: crypto.randomUUID(),
				expectedValidRecordNumbers: [2],
			}),
		).rejects.toThrow("公海组归属配置已变化");
		const previewJob = await importer.start("owner", {
			...previewInput,
			requestId: crypto.randomUUID(),
			expectedValidRecordNumbers: [2],
			expectedOrganizationPoolSelection:
				importPreview.organizationPoolSelection,
		});
		expect(
			(
				await db.customerImportRow.findFirstOrThrow({
					where: { jobId: previewJob.id },
				})
			).data,
		).toMatchObject({
			organizationPoolSelection: importPreview.organizationPoolSelection,
		});
		expect(previewJob.organizationSnapshotIssue).toBeNull();
		await db.customerPoolGroup.update({
			where: { id: "first" },
			data: { version: 2 },
		});
		expect(
			(await importer.job("owner", previewJob.id)).organizationSnapshotIssue,
		).toContain("配置已变化");
		expect(
			await db.customerImportRow.count({
				where: { jobId: previewJob.id, status: "PENDING" },
			}),
		).toBe(1);
		await db.customerPoolGroup.update({
			where: { id: "first" },
			data: { version: 1 },
		});
		await db.customerPoolGroupMember.delete({
			where: { groupId_userId: { groupId: "first", userId: "owner" } },
		});
		expect(
			(await importer.job("owner", previewJob.id)).organizationSnapshotIssue,
		).toBeTruthy();
		await db.customerPoolGroupMember.create({
			data: { groupId: "first", userId: "owner", addedById: "owner" },
		});
		expect(
			(await importer.job("owner", previewJob.id)).organizationSnapshotIssue,
		).toBeNull();
		await db.customerImportJob.delete({ where: { id: previewJob.id } });
		for (const [suffix, groupId] of [
			["valid", "first"],
			["invalid", "second"],
		] as const) {
			await db.customerImportJob.create({
				data: {
					id: `pool-import-${suffix}`,
					createdById: "owner",
					requestId: suffix,
					inputHash: suffix,
					headers: ["Name"],
					status: "RUNNING",
					leaseToken: "owned-lease",
					leaseExpiresAt: new Date(Date.now() + 60000),
					rows: {
						create: {
							id: `pool-row-${suffix}`,
							recordNumber: 2,
							rawValues: [suffix],
							errors: [],
							data: {
								name: `Owned import ${suffix}`,
								customerType: "LEAD",
								importTarget: "PRIVATE",
								poolGroupId: groupId,
								organizationPoolSelection: {
									groupId,
									settingsVersion: 1,
									groupVersion: 1,
								},
							},
						},
					},
				},
			});
		}
		const imported = await importWriter.write(
			"owner",
			"pool-import-valid",
			"pool-row-valid",
			"owned-lease",
		);
		expect(imported.status).toBe("IMPORTED");
		expect(
			(
				await db.company.findUniqueOrThrow({
					where: { id: imported.companyId ?? "missing" },
				})
			).poolGroupId,
		).toBe("first");
		await expect(
			importWriter.write(
				"owner",
				"pool-import-invalid",
				"pool-row-invalid",
				"owned-lease",
			),
		).rejects.toThrow("客户负责人不属于所选公海组");
		expect(
			await db.company.count({ where: { name: "Owned import invalid" } }),
		).toBe(0);
		expect(
			(
				await db.customerImportRow.findUniqueOrThrow({
					where: { id: "pool-row-invalid" },
				})
			).status,
		).toBe("PENDING");
		expect(
			customerImportHash({
				csv: "Name\nOwned",
				mapping: [{ field: "name", column: 0 }],
				poolGroupId: "first",
			}),
		).not.toBe(
			customerImportHash({
				csv: "Name\nOwned",
				mapping: [{ field: "name", column: 0 }],
				poolGroupId: "second",
			}),
		);
		await db.customerPoolGroup.update({
			where: { id: "second" },
			data: { version: 2 },
		});
		await expect(
			importWriter.write(
				"owner",
				"pool-import-invalid",
				"pool-row-invalid",
				"owned-lease",
			),
		).rejects.toThrow("公海组配置已变化");
		await db.customerPoolGroup.update({
			where: { id: "second" },
			data: { version: 1 },
		});
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { version: 2 },
		});
		await expect(
			importWriter.write(
				"owner",
				"pool-import-invalid",
				"pool-row-invalid",
				"owned-lease",
			),
		).rejects.toThrow("公海组归属快照已失效");
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { version: 1 },
		});
		await db.customerFollower.deleteMany({
			where: { companyId: imported.companyId ?? "missing" },
		});
		await db.company.delete({ where: { id: imported.companyId ?? "missing" } });
		await db.customerImportJob.deleteMany({
			where: { id: { in: ["pool-import-valid", "pool-import-invalid"] } },
		});
		const directory = new CompanyDirectoryService(db, {
			companyCreated: async () => {},
		} as never);
		const foreignDirectory = await db.company.create({
			data: {
				name: "Other group directory",
				customerType: "CUSTOMER",
				domain: "owned-pool-directory.test",
				ownerId: "other",
				poolGroupId: "second",
			},
		});
		const inferred = await db.$transaction((tx) =>
			directory.companyForEmailInTransaction(
				tx,
				"person@owned-pool-directory.test",
				{ ownerId: "owner", automated: true },
			),
		);
		expect(
			(
				await db.company.findUniqueOrThrow({
					where: { id: inferred.companyId ?? "missing" },
				})
			).poolGroupId,
		).toBe("first");
		expect(inferred.companyId).not.toBe(foreignDirectory.id);
		const repeatedDirectory = await db.$transaction((tx) =>
			directory.companyForEmailInTransaction(
				tx,
				"another@owned-pool-directory.test",
				{ ownerId: "owner", automated: true },
			),
		);
		expect(repeatedDirectory.companyId).toBe(inferred.companyId);
		expect(repeatedDirectory.createdDomain).toBeNull();
		const otherContact = await db.contact.create({
			data: {
				firstName: "Other",
				email: "same@owned-pool-directory.test",
				companyId: foreignDirectory.id,
				ownerId: "other",
			},
		});
		const ownContact = await db.contact.create({
			data: {
				firstName: "Own",
				email: "same@owned-pool-directory.test",
				companyId: inferred.companyId,
				ownerId: "owner",
			},
		});
		const google = new GoogleMatchService(
			db,
			directory,
			{
				contactCreated: async () => {},
				companyCreated: async () => {},
			} as never,
			{ record: async () => {} } as never,
		);
		const googleContext = {
			ourAddresses: new Set<string>(),
			ourDomains: new Set<string>(),
			suppressedDomains: new Set<string>(),
			suppressedEmails: new Set<string>(),
		};
		const matched = await google.resolve(
			{
				ownerId: "owner",
				source: "EMAIL",
				allowCreate: false,
				participants: [
					{ email: "same@owned-pool-directory.test", name: "Same" },
				],
			},
			googleContext,
		);
		expect(matched.companyId).toBe(inferred.companyId);
		expect(matched.contactId).toBe(ownContact.id);
		const calendarAt = new Date();
		const calendarInput = {
			where: {
				iCalUid_originalStartTime: {
					iCalUid: "owned-group-calendar",
					originalStartTime: calendarAt,
				},
			},
			create: {
				iCalUid: "owned-group-calendar",
				originalStartTime: calendarAt,
				startsAt: calendarAt,
				endsAt: new Date(calendarAt.getTime() + 60000),
				status: "confirmed",
				syncedByUserId: "owner",
				title: "Owned original calendar",
				companyId: inferred.companyId,
				contactId: ownContact.id,
			},
			update: { title: "Owned stale calendar" },
		};
		const calendarMatch = {
			companyId: inferred.companyId,
			contactId: ownContact.id,
		};
		const calendarRecord = await persistMatchedCalendarEvent(
			db,
			"owner",
			calendarMatch,
			calendarInput,
		);
		expect(calendarRecord).not.toBeNull();
		if (!calendarRecord) throw Error("Calendar fixture required");
		const calendarStamp = new ActivityStampService(db);
		await db.calendarEvent.update({
			where: { id: calendarRecord.id },
			data: { title: "Fresh calendar projection" },
		});
		expect(
			await projectMatchedCalendarEvent(
				db,
				calendarStamp,
				calendarRecord.id,
				"owner",
			),
		).toBe(true);
		expect(
			(
				await db.activity.findUniqueOrThrow({
					where: { calendarEventId: calendarRecord.id },
				})
			).subject,
		).toBe("Fresh calendar projection");
		await db.calendarEvent.update({
			where: { id: calendarRecord.id },
			data: { title: "Owned original calendar" },
		});
		expect(
			(
				await db.activity.findUniqueOrThrow({
					where: { calendarEventId: calendarRecord.id },
				})
			).companyId,
		).toBe(inferred.companyId);
		await db.company.update({
			where: { id: inferred.companyId ?? "missing" },
			data: { poolGroupId: "second" },
		});
		expect(
			await projectMatchedCalendarEvent(
				db,
				calendarStamp,
				calendarRecord.id,
				"owner",
			),
		).toBe(false);
		expect(
			await persistMatchedCalendarEvent(
				db,
				"owner",
				calendarMatch,
				calendarInput,
			),
		).toBeNull();
		expect(
			(
				await db.calendarEvent.findUniqueOrThrow({
					where: { id: calendarRecord.id },
				})
			).title,
		).toBe("Owned original calendar");
		await db.company.update({
			where: { id: inferred.companyId ?? "missing" },
			data: { poolGroupId: "first" },
		});
		await db.contact.update({
			where: { id: ownContact.id },
			data: { companyId: foreignDirectory.id },
		});
		expect(
			await projectMatchedCalendarEvent(
				db,
				calendarStamp,
				calendarRecord.id,
				"owner",
			),
		).toBe(false);
		expect(
			await persistMatchedCalendarEvent(
				db,
				"owner",
				calendarMatch,
				calendarInput,
			),
		).toBeNull();
		expect(
			(
				await db.calendarEvent.findUniqueOrThrow({
					where: { id: calendarRecord.id },
				})
			).title,
		).toBe("Owned original calendar");
		await db.contact.update({
			where: { id: ownContact.id },
			data: { companyId: inferred.companyId },
		});
		await db.calendarEventSync.deleteMany({
			where: { eventId: calendarRecord.id },
		});
		expect(
			await projectMatchedCalendarEvent(
				db,
				calendarStamp,
				calendarRecord.id,
				"owner",
			),
		).toBe(false);
		await db.activity.deleteMany({
			where: { calendarEventId: calendarRecord.id },
		});
		await db.calendarEvent.delete({ where: { id: calendarRecord.id } });
		const outbound = new ConversationService(db, google, {
			touch: async () => {},
		} as never);
		const recordedOutbound = await outbound.recordOutbound(
			{
				messageId: "owned-group-outbound",
				fromEmail: "owner@owned.test",
				to: [{ email: "same@owned-pool-directory.test" }],
				cc: [],
				bcc: [],
				subject: "Owned group recording",
				body: "Owned local recording only",
				sentAt: new Date(),
			},
			"owner",
		);
		const outboundThread = await db.emailThread.findUniqueOrThrow({
			where: { id: recordedOutbound.threadId },
		});
		expect(outboundThread.companyId).toBe(inferred.companyId);
		expect(outboundThread.contactId).toBe(ownContact.id);
		const outboundInput = {
			messageId: "owned-group-outbound-atomic",
			fromEmail: "owner@owned.test",
			to: [{ email: "same@owned-pool-directory.test" }],
			cc: [],
			bcc: [],
			subject: "Atomic outbound",
			body: "Local persistence only",
			sentAt: new Date(),
			threadId: outboundThread.id,
		};
		const stampBeforeFailure = await db.contact.findUniqueOrThrow({
			where: { id: ownContact.id },
			select: { lastActivityAt: true },
		});
		class FailingStamp extends ActivityStampService {
			override async touch(...args: Parameters<ActivityStampService["touch"]>) {
				await super.touch(...args);
				throw new Error("Owned stamp failure");
			}
		}
		const failingOutbound = new ConversationService(
			db,
			google,
			new FailingStamp(db),
		);
		await expect(
			failingOutbound.recordOutbound(outboundInput, "owner"),
		).rejects.toThrow("Owned stamp failure");
		expect(
			await db.emailMessage.count({ where: { threadId: outboundThread.id } }),
		).toBe(1);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: outboundThread.id },
				})
			).messageCount,
		).toBe(1);
		expect(
			(
				await db.activity.findUniqueOrThrow({
					where: { emailThreadId: outboundThread.id },
				})
			).subject,
		).toBe("Owned group recording");
		expect(
			(
				await db.contact.findUniqueOrThrow({
					where: { id: ownContact.id },
					select: { lastActivityAt: true },
				})
			).lastActivityAt,
		).toEqual(stampBeforeFailure.lastActivityAt);
		const atomicOutbound = new ConversationService(db, google, calendarStamp);
		const identicalRecords = await Promise.all([
			atomicOutbound.recordOutbound(outboundInput, "owner"),
			atomicOutbound.recordOutbound(outboundInput, "owner"),
		]);
		expect(identicalRecords[0]?.id).toBe(identicalRecords[1]?.id);
		expect(
			await db.emailMessage.count({ where: { threadId: outboundThread.id } }),
		).toBe(2);
		await Promise.all([
			atomicOutbound.recordOutbound(
				{ ...outboundInput, messageId: "owned-group-outbound-a" },
				"owner",
			),
			atomicOutbound.recordOutbound(
				{ ...outboundInput, messageId: "owned-group-outbound-b" },
				"owner",
			),
		]);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: outboundThread.id },
				})
			).messageCount,
		).toBe(4);
		expect(
			await db.activity.count({ where: { emailThreadId: outboundThread.id } }),
		).toBe(1);
		await expect(
			failingOutbound.recordOutbound(
				{
					...outboundInput,
					threadId: null,
					messageId: "owned-outbound-new-rollback",
				},
				"owner",
			),
		).rejects.toThrow("Owned stamp failure");
		expect(
			await db.emailThread.count({
				where: { rootMessageId: "owned-outbound-new-rollback" },
			}),
		).toBe(0);
		expect(
			await db.emailMessage.count({
				where: { rfcMessageId: "owned-outbound-new-rollback" },
			}),
		).toBe(0);
		let changedOutboundGroup = false;
		class MovingStamp extends ActivityStampService {
			override async touch(...args: Parameters<ActivityStampService["touch"]>) {
				if (!changedOutboundGroup) {
					changedOutboundGroup = true;
					await db.company.update({
						where: { id: inferred.companyId ?? "missing" },
						data: { poolGroupId: "second" },
					});
				}
				await super.touch(...args);
			}
		}
		const movingOutbound = new ConversationService(
			db,
			google,
			new MovingStamp(db),
		);
		const movedOutbound = await movingOutbound.recordOutbound(
			{
				...outboundInput,
				threadId: null,
				messageId: "owned-outbound-group-move",
				sentAt: new Date(outboundInput.sentAt.getTime() + 60000),
			},
			"owner",
		);
		expect(changedOutboundGroup).toBe(true);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: movedOutbound.threadId },
				})
			).companyId,
		).toBeNull();
		expect(
			(
				await db.activity.findUniqueOrThrow({
					where: { emailThreadId: movedOutbound.threadId },
				})
			).companyId,
		).toBeNull();
		await db.activity.deleteMany({
			where: { emailThreadId: movedOutbound.threadId },
		});
		await db.emailMessage.deleteMany({
			where: { threadId: movedOutbound.threadId },
		});
		await db.emailThread.delete({ where: { id: movedOutbound.threadId } });
		await db.company.update({
			where: { id: inferred.companyId ?? "missing" },
			data: { poolGroupId: "first" },
		});
		await db.activity.deleteMany({
			where: { emailThreadId: outboundThread.id },
		});
		await db.emailMessage.deleteMany({
			where: { threadId: outboundThread.id },
		});
		await db.emailThread.delete({ where: { id: outboundThread.id } });
		let contactNotifications = 0;
		const contacts = new ContactsService(
			db,
			directory,
			{
				contactCreated: async () => {
					contactNotifications++;
				},
			} as never,
			{} as never,
			{ touch: async () => {} } as never,
		);
		const invalidContactCompany = await db.company.create({
			data: {
				name: "Owned invalid contact scope",
				ownerId: "owner",
				poolGroupId: "second",
			},
		});
		await expect(
			contacts.create(
				{
					firstName: "Owned invalid name only",
					companyId: invalidContactCompany.id,
				},
				"owner",
			),
		).rejects.toThrow();
		expect(
			await db.contact.count({
				where: { companyId: invalidContactCompany.id },
			}),
		).toBe(0);
		expect(contactNotifications).toBe(0);
		const invalidContact = await db.contact.create({
			data: {
				firstName: "Owned original name",
				ownerId: "owner",
				companyId: invalidContactCompany.id,
			},
		});
		await expect(
			contacts.update(
				invalidContact.id,
				{ firstName: "Owned overwritten name" },
				"owner",
			),
		).rejects.toThrow();
		expect(
			(await db.contact.findUniqueOrThrow({ where: { id: invalidContact.id } }))
				.firstName,
		).toBe("Owned original name");
		expect(
			await db.customerHistoryEvent.count({
				where: { companyId: invalidContactCompany.id },
			}),
		).toBe(0);
		const validNameContact = await contacts.create(
			{ firstName: "Owned valid name only", companyId: inferred.companyId },
			"owner",
		);
		expect(
			(
				await db.contact.findUniqueOrThrow({
					where: { id: validNameContact.id },
				})
			).companyId,
		).toBe(inferred.companyId);
		expect(contactNotifications).toBe(1);
		await db.customerHistoryEvent.deleteMany({
			where: { contactId: validNameContact.id },
		});
		await db.contact.delete({ where: { id: validNameContact.id } });
		await db.contact.delete({ where: { id: invalidContact.id } });
		await db.company.delete({ where: { id: invalidContactCompany.id } });
		const intakeThread = await db.emailThread.create({
			data: {
				rootMessageId: "owned-pool-mail",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messages: {
					create: {
						rfcMessageId: "owned-pool-mail-message",
						syncedByUserId: "owner",
						direction: "INBOUND",
						fromEmail: "same@owned-pool-directory.test",
						recipients: [],
						sentAt: new Date(),
					},
				},
			},
		});
		const mailIntake = new MailLeadIntakeService(
			db,
			{} as never,
			{
				contactCreated: async () => {},
				companyCreated: async () => {},
			} as never,
			{ touch: async () => {} } as never,
		);
		const mailMatched = await mailIntake.createCustomerFromThreadManual(
			intakeThread.id,
			{
				threadId: intakeThread.id,
				companyName: "Owned mail",
				email: "same@owned-pool-directory.test",
				firstName: "Same",
				leadSource: null,
			},
			"owner",
		);
		expect(mailMatched.status).toBe("matched");
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: intakeThread.id },
				})
			).companyId,
		).toBe(inferred.companyId);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: intakeThread.id },
				})
			).contactId,
		).toBe(ownContact.id);
		await db.activity.deleteMany({ where: { emailThreadId: intakeThread.id } });
		await db.emailThread.update({
			where: { id: intakeThread.id },
			data: { companyId: null, contactId: null },
		});
		for (const email of [
			"same@owned-pool-directory.test",
			"new@owned-api-stale-mail.test",
		]) {
			let transactions = 0;
			let postCommitCalls = 0;
			const racingDb = new Proxy(db, {
				get(target, key) {
					if (key === "$transaction")
						return async (...args: unknown[]) => {
							transactions++;
							if (transactions === 2)
								await db.emailThread.update({
									where: { id: intakeThread.id },
									data: { companyId: foreignDirectory.id },
								});
							return Reflect.apply(target.$transaction, target, args);
						};
					return Reflect.get(target, key);
				},
			});
			const staleIntake = new MailLeadIntakeService(
				racingDb,
				{} as never,
				{
					contactCreated: async () => {
						postCommitCalls++;
					},
					companyCreated: async () => {
						postCommitCalls++;
					},
				} as never,
				{
					touch: async () => {
						postCommitCalls++;
					},
				} as never,
			);
			await expect(
				staleIntake.createCustomerFromThreadManual(
					intakeThread.id,
					{
						threadId: intakeThread.id,
						companyName: "Owned API stale mail",
						email,
						firstName: "Stale",
						leadSource: null,
					},
					"owner",
				),
			).rejects.toThrow("邮件状态已更新");
			expect(
				(
					await db.emailThread.findUniqueOrThrow({
						where: { id: intakeThread.id },
					})
				).companyId,
			).toBe(foreignDirectory.id);
			expect(
				await db.activity.count({ where: { emailThreadId: intakeThread.id } }),
			).toBe(0);
			expect(
				await db.company.count({ where: { name: "Owned API stale mail" } }),
			).toBe(0);
			expect(
				await db.contact.count({
					where: { email: "new@owned-api-stale-mail.test" },
				}),
			).toBe(0);
			expect(postCommitCalls).toBe(0);
			await db.emailThread.update({
				where: { id: intakeThread.id },
				data: { companyId: null, contactId: null },
			});
		}
		const agentMail = await fileMailThread(
			{
				threadId: intakeThread.id,
				category: "INQUIRY",
				evidence: "Owned group matching test",
				newCustomer: {
					name: "Owned mail",
					email: "same@owned-pool-directory.test",
					domain: "owned-pool-directory.test",
				},
			},
			"owner",
			true,
			db,
		);
		expect(agentMail.filed).toBe(true);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: intakeThread.id },
				})
			).companyId,
		).toBe(inferred.companyId);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: intakeThread.id },
				})
			).contactId,
		).toBe(ownContact.id);
		await db.activity.deleteMany({ where: { emailThreadId: intakeThread.id } });
		const explicitFiled = await fileMailThread(
			{
				threadId: intakeThread.id,
				category: "INQUIRY",
				evidence: "Owned explicit test",
				companyId: inferred.companyId,
				contactId: ownContact.id,
			},
			"owner",
			false,
			db,
		);
		expect(explicitFiled.filed).toBe(true);
		await db.activity.deleteMany({ where: { emailThreadId: intakeThread.id } });
		const conflictingFiling = await fileMailThread(
			{
				threadId: intakeThread.id,
				category: "INQUIRY",
				evidence: "Owned conflicting test",
				companyId: inferred.companyId,
				contactId: ownContact.id,
			},
			"owner",
			false,
			db,
			false,
			async () => {
				await db.emailThread.update({
					where: { id: intakeThread.id },
					data: { contactId: null },
				});
			},
		);
		expect(conflictingFiling.filed).toBe(false);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: intakeThread.id },
				})
			).contactId,
		).toBeNull();
		expect(
			await db.activity.count({ where: { emailThreadId: intakeThread.id } }),
		).toBe(0);
		await db.emailThread.update({
			where: { id: intakeThread.id },
			data: { companyId: null },
		});
		const staleCreation = await fileMailThread(
			{
				threadId: intakeThread.id,
				category: "INQUIRY",
				evidence: "Owned stale creation",
				newCustomer: {
					name: "Owned stale mail creation",
					email: "person@owned-stale-mail.test",
					domain: "owned-stale-mail.test",
				},
			},
			"owner",
			true,
			db,
			false,
			async () => {
				await db.emailThread.update({
					where: { id: intakeThread.id },
					data: { companyId: foreignDirectory.id },
				});
			},
		);
		expect(staleCreation.filed).toBe(false);
		expect(
			await db.company.count({ where: { name: "Owned stale mail creation" } }),
		).toBe(0);
		expect(
			await db.contact.count({
				where: { email: "person@owned-stale-mail.test" },
			}),
		).toBe(0);
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: intakeThread.id },
				})
			).companyId,
		).toBe(foreignDirectory.id);
		await db.emailMessage.deleteMany({ where: { threadId: intakeThread.id } });
		await db.emailThread.delete({ where: { id: intakeThread.id } });
		const noGroupMatch = await google.resolve(
			{
				ownerId: "no-group",
				source: "EMAIL",
				allowCreate: false,
				participants: [
					{ email: "same@owned-pool-directory.test", name: "Same" },
				],
			},
			googleContext,
		);
		expect(noGroupMatch.companyId).toBeNull();
		await db.contact.delete({ where: { id: ownContact.id } });
		const domainMatched = await google.resolve(
			{
				ownerId: "owner",
				source: "EMAIL",
				allowCreate: false,
				participants: [
					{ email: "same@owned-pool-directory.test", name: "Same" },
				],
			},
			googleContext,
		);
		expect(domainMatched.companyId).toBe(inferred.companyId);
		expect(domainMatched.contactId).toBeNull();
		const createdMatch = await google.resolve(
			{
				ownerId: "owner",
				source: "EMAIL",
				allowCreate: true,
				participants: [
					{ email: "same@owned-pool-directory.test", name: "Same" },
				],
			},
			googleContext,
		);
		expect(createdMatch.companyId).toBe(inferred.companyId);
		expect(createdMatch.contactId).not.toBeNull();
		expect(createdMatch.contactId).not.toBe(otherContact.id);
		await db.contact.delete({
			where: { id: createdMatch.contactId ?? "missing" },
		});
		await db.contact.delete({ where: { id: otherContact.id } });
		await db.customerPoolGroupMember.create({
			data: { groupId: "second", userId: "owner", addedById: "owner" },
		});
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).toBe("second");
		const manualFirst = await companies.create(
			companyCreateInput.parse({
				name: "Owned manual first preference",
				ownerId: "owner",
				poolGroupId: "first",
			}),
			"owner",
		);
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).toBe("first");
		const selectionCount = await db.accessAudit.count({
			where: {
				actorId: "owner",
				action: "customer_pool_group.manual_selection",
			},
		});
		await db.customerDuplicateSettings.create({
			data: {
				scenario: "CUSTOMER",
				emailMode: "FULL",
				updatedById: "owner",
				rules: {
					...defaultCustomerDuplicatePolicy("CUSTOMER").rules,
					name: "BLOCK",
				},
			},
		});
		await expect(
			companies.create(
				companyCreateInput.parse({
					name: foreignDirectory.name,
					customerType: "CUSTOMER",
					ownerId: "owner",
					poolGroupId: "second",
				}),
				"owner",
			),
		).rejects.toThrow();
		expect(
			await db.accessAudit.count({
				where: {
					actorId: "owner",
					action: "customer_pool_group.manual_selection",
				},
			}),
		).toBe(selectionCount);
		expect(
			await db.company.count({
				where: { name: foreignDirectory.name, poolGroupId: "second" },
			}),
		).toBe(1);
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).toBe("first");
		await db.customerDuplicateSettings.delete({
			where: { scenario: "CUSTOMER" },
		});
		const preferenceThread = await db.emailThread.create({
			data: {
				rootMessageId: "owned-preference-race",
				firstMessageAt: new Date(),
				lastMessageAt: new Date(),
				messages: {
					create: {
						rfcMessageId: "owned-preference-race-message",
						syncedByUserId: "owner",
						direction: "INBOUND",
						fromEmail: "preference@owned-pool-directory.test",
						recipients: [],
						sentAt: new Date(),
					},
				},
			},
		});
		let preferenceTransactions = 0;
		let manualSecondId = "";
		let preferenceCallbacks = 0;
		const preferenceDb = new Proxy(db, {
			get(target, key) {
				if (key === "$transaction")
					return async (...args: unknown[]) => {
						preferenceTransactions++;
						if (preferenceTransactions === 2) {
							const chosen = await companies.create(
								companyCreateInput.parse({
									name: "Owned manual second selection",
									ownerId: "owner",
									poolGroupId: "second",
								}),
								"owner",
							);
							manualSecondId = chosen.id;
						}
						return Reflect.apply(target.$transaction, target, args);
					};
				return Reflect.get(target, key);
			},
		});
		const preferenceIntake = new MailLeadIntakeService(
			preferenceDb,
			{} as never,
			{
				contactCreated: async () => {
					preferenceCallbacks++;
				},
				companyCreated: async () => {
					preferenceCallbacks++;
				},
			} as never,
			{
				touch: async () => {
					preferenceCallbacks++;
				},
			} as never,
		);
		await expect(
			preferenceIntake.createCustomerFromThreadManual(
				preferenceThread.id,
				{
					threadId: preferenceThread.id,
					companyName: "Owned preference race",
					email: "preference@owned-pool-directory.test",
					firstName: "Preference",
					leadSource: null,
				},
				"owner",
			),
		).rejects.toThrow("客户归属已变化");
		expect(
			(
				await db.emailThread.findUniqueOrThrow({
					where: { id: preferenceThread.id },
				})
			).companyId,
		).toBeNull();
		expect(
			await db.contact.count({
				where: { email: "preference@owned-pool-directory.test" },
			}),
		).toBe(0);
		expect(
			await db.activity.count({
				where: { emailThreadId: preferenceThread.id },
			}),
		).toBe(0);
		expect(preferenceCallbacks).toBe(0);
		await db.emailMessage.deleteMany({
			where: { threadId: preferenceThread.id },
		});
		await db.emailThread.delete({ where: { id: preferenceThread.id } });
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).toBe("second");
		const automatedSecond = await db.$transaction((tx) =>
			directory.companyForEmailInTransaction(
				tx,
				"person@ambiguous-pool-directory.test",
				{ ownerId: "owner", automated: true },
			),
		);
		expect(
			(
				await db.company.findUniqueOrThrow({
					where: { id: automatedSecond.companyId ?? "missing" },
				})
			).poolGroupId,
		).toBe("second");
		expect(
			await db.company.count({
				where: { domain: "ambiguous-pool-directory.test" },
			}),
		).toBe(1);
		await db.customerPoolGroupMember.delete({
			where: { groupId_userId: { groupId: "second", userId: "owner" } },
		});
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).toBe("first");
		await db.customerFollower.deleteMany({
			where: { companyId: manualSecondId },
		});
		await db.company.delete({ where: { id: manualSecondId } });
		await db.company.delete({ where: { id: manualFirst.id } });
		await db.company.delete({
			where: { id: automatedSecond.companyId ?? "missing" },
		});
		await db.customerFollower.deleteMany({
			where: { companyId: inferred.companyId ?? "missing" },
		});
		await db.company.delete({ where: { id: inferred.companyId ?? "missing" } });
		await db.company.delete({ where: { id: foreignDirectory.id } });
		if (!createCompanyTool.execute) throw Error("Agent creation tool required");
		const toolContext = {
			session: {
				auth: { current: { principalType: "user", principalId: "owner" } },
			},
		} as never;
		const agentCreated = await createCompanyTool.execute(
			{
				name: "Owned grouped agent",
				customerType: "LEAD",
				poolGroupId: "first",
			},
			toolContext,
		);
		assertSingleToolResult(agentCreated);
		if (!agentCreated.created) throw Error("Expected grouped Agent creation");
		await db.company.update({
			where: { id: agentCreated.companyId },
			data: { customerType: "CUSTOMER" },
		});
		const following = new CustomerFollowingMembersService(db);
		await expect(
			following.share("owner", {
				companyId: agentCreated.companyId,
				version: 0,
				targetUserId: "other",
				requestId: crypto.randomUUID(),
				sharing: { orders: false, mail: false, calendar: false },
			}),
		).rejects.toThrow("客户跟进人不属于当前公海组");
		expect(
			await db.customerFollower.count({
				where: { companyId: agentCreated.companyId, userId: "other" },
			}),
		).toBe(0);
		await db.$transaction((tx) =>
			applyCustomerRecycleTransition(
				tx,
				{
					companyId: agentCreated.companyId,
					actorId: "owner",
					operation: "RECYCLE",
					expectedVersion: 1,
					requestId: crypto.randomUUID(),
				},
				async () => {},
			),
		);
		await db.customerPoolGroupMember.delete({
			where: { groupId_userId: { groupId: "first", userId: "owner" } },
		});
		await expect(
			db.$transaction((tx) =>
				applyCustomerRecycleTransition(
					tx,
					{
						companyId: agentCreated.companyId,
						actorId: "owner",
						operation: "RESTORE",
						expectedVersion: 2,
						requestId: crypto.randomUUID(),
					},
					async () => {},
				),
			),
		).rejects.toThrow("客户跟进人不属于当前公海组");
		expect(
			await db.customerRecycleEntry.count({
				where: { companyId: agentCreated.companyId },
			}),
		).toBe(1);
		expect(
			(
				await db.customerRecycleState.findUniqueOrThrow({
					where: { companyId: agentCreated.companyId },
				})
			).version,
		).toBe(2);
		await db.customerPoolGroupMember.create({
			data: { groupId: "first", userId: "owner", addedById: "owner" },
		});
		await db.$transaction((tx) =>
			applyCustomerRecycleTransition(
				tx,
				{
					companyId: agentCreated.companyId,
					actorId: "owner",
					operation: "RESTORE",
					expectedVersion: 2,
					requestId: crypto.randomUUID(),
				},
				async () => {},
			),
		);
		expect(
			await db.customerRecycleEntry.count({
				where: { companyId: agentCreated.companyId },
			}),
		).toBe(0);
		await db.$transaction((tx) =>
			assertStoredCustomerPoolOwnership(tx, agentCreated.companyId),
		);
		await db.customerPoolGroupMember.delete({
			where: { groupId_userId: { groupId: "first", userId: "owner" } },
		});
		await expect(
			db.$transaction((tx) =>
				assertStoredCustomerPoolOwnership(tx, agentCreated.companyId),
			),
		).rejects.toThrow("客户跟进人不属于当前公海组");
		await expect(
			db.$transaction((tx) =>
				assertStoredCustomerDuplicateAllowed(tx, agentCreated.companyId),
			),
		).rejects.toThrow("客户跟进人不属于当前公海组");
		await db.customerPoolGroupMember.create({
			data: { groupId: "first", userId: "owner", addedById: "owner" },
		});
		expect(
			(
				await db.company.findUniqueOrThrow({
					where: { id: agentCreated.companyId },
				})
			).poolGroupId,
		).toBe("first");
		expect(
			await db.customerFollower.count({
				where: { companyId: agentCreated.companyId, userId: "owner" },
			}),
		).toBe(1);
		const rejectedAgent = await createCompanyTool.execute(
			{
				name: "Rejected grouped agent",
				customerType: "LEAD",
				poolGroupId: "second",
			},
			toolContext,
		);
		assertSingleToolResult(rejectedAgent);
		expect(rejectedAgent.created).toBe(false);
		expect(
			await db.company.count({ where: { name: "Rejected grouped agent" } }),
		).toBe(0);
		await db.customerFollower.deleteMany({
			where: { companyId: agentCreated.companyId },
		});
		await db.company.delete({ where: { id: agentCreated.companyId } });
		await db.customerPoolSettings.create({
			data: {
				id: WORKSPACE_ID,
				cooldownEnabled: false,
				showHistoricalDealsAfterClaim: false,
				showContactsInPool: true,
				releaseReasonRequired: false,
				hideDisabledWhitelistMembers: true,
				timezone: "Asia/Shanghai",
			},
		});
		const transitions = new CustomerPoolTransitionsService(db);
		for (const [suffix, groupId] of [
			["valid", "first"],
			["invalid", "second"],
		] as const) {
			await db.company.create({
				data: {
					id: `claim-${suffix}`,
					name: `Owned claim ${suffix}`,
					poolState: "PUBLIC",
					poolEnteredAt: new Date(),
					ownerId: null,
					poolGroupId: groupId,
				},
			});
		}
		await transitions.claim("owner", {
			companyId: "claim-valid",
			version: 1,
			requestId: crypto.randomUUID(),
		});
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: "claim-valid" } }))
				.ownerId,
		).toBe("owner");
		await expect(
			transitions.claim("owner", {
				companyId: "claim-invalid",
				version: 1,
				requestId: crypto.randomUUID(),
			}),
		).rejects.toThrow("客户跟进人不属于当前公海组");
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: "claim-invalid" } }))
				.poolState,
		).toBe("PUBLIC");
		expect(
			await db.customerFollower.count({
				where: { companyId: "claim-invalid" },
			}),
		).toBe(0);
		expect(
			await db.customerPoolEvent.count({
				where: { companyId: "claim-invalid" },
			}),
		).toBe(0);
		await db.customerPoolEvent.deleteMany({
			where: { companyId: { in: ["claim-valid", "claim-invalid"] } },
		});
		await db.customerFollower.deleteMany({
			where: { companyId: { in: ["claim-valid", "claim-invalid"] } },
		});
		await db.company.deleteMany({
			where: { id: { in: ["claim-valid", "claim-invalid"] } },
		});
		await db.customerPoolSettings.delete({ where: { id: WORKSPACE_ID } });
		const policy = defaultCustomerDuplicatePolicy("CUSTOMER");
		await db.customerDuplicateSettings.create({
			data: {
				scenario: "CUSTOMER",
				emailMode: "FULL",
				version: 1,
				rules: Object.fromEntries(
					customerDuplicateFields.map((field) => [field, "BLOCK"]),
				),
				updatedById: "owner",
			},
		});
		const fields = {
			customerNumber: "same-number",
			name: "Collision",
			shortName: "same-short",
			website: "https://same.test",
			domain: "same.test",
			fax: "same-fax",
			email: "same@same.test",
			phone: "same-phone",
			address: "same-address",
		};
		const second = await db.company.create({
			data: {
				...fields,
				ownerId: "other",
				customerType: "CUSTOMER",
				poolGroupId: "second",
				contacts: {
					create: {
						firstName: "Collision contact",
						email: "contact@same.test",
						phone: "same-contact-phone",
						ownerId: "other",
					},
				},
			},
		});
		const values = {
			customerNumber: [fields.customerNumber],
			name: [fields.name],
			shortName: [fields.shortName],
			website: [fields.website],
			fax: [fields.fax],
			email: [fields.email],
			phone: [fields.phone],
			address: [fields.address],
			contactPhone: ["same-contact-phone"],
		};
		const check = (input: Parameters<typeof checkCustomerDuplicates>[1]) =>
			db.$transaction((tx) => checkCustomerDuplicates(tx, input), {
				isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
			});
		expect(
			(await check({ scenario: "CUSTOMER", values, poolGroupId: "first" }))
				.status,
		).toBe("CLEAR");
		const blocked = await check({
			scenario: "CUSTOMER",
			values,
			poolGroupId: "second",
		});
		expect(blocked.status).toBe("BLOCKED");
		expect([...blocked.blocked].sort()).toEqual(
			[...customerDuplicateFields].sort(),
		);
		await expect(
			check({ scenario: "CUSTOMER", values }),
		).rejects.toBeInstanceOf(CustomerDuplicateScopeError);
		await expect(
			check({ scenario: "CUSTOMER", values, poolGroupId: "missing" }),
		).rejects.toBeInstanceOf(CustomerDuplicateScopeError);
		await expect(
			check({
				scenario: "CUSTOMER",
				values,
				poolGroupId: "first",
				excludeCompanyId: second.id,
			}),
		).rejects.toBeInstanceOf(CustomerDuplicateScopeError);
		const first = await db.company.create({
			data: {
				...fields,
				ownerId: "owner",
				customerType: "CUSTOMER",
				poolGroupId: "first",
				contacts: {
					create: {
						firstName: "Collision contact",
						email: "contact@same.test",
						phone: "same-contact-phone",
						ownerId: "owner",
					},
				},
			},
			include: { contacts: true },
		});
		expect(
			(
				await db.$transaction((tx) =>
					assertStoredCustomerDuplicateAllowed(tx, first.id),
				)
			).status,
		).toBe("CLEAR");
		const contact = first.contacts[0];
		if (!contact) throw Error("Owned stored contact required");
		expect(
			(
				await db.$transaction((tx) =>
					assertStoredContactDuplicateAllowed(tx, contact.id),
				)
			)?.status,
		).toBe("CLEAR");
		const unassigned = await db.company.create({
			data: { name: "Unassigned", ownerId: "owner", customerType: "CUSTOMER" },
		});
		await expect(
			db.$transaction((tx) =>
				assertStoredCustomerDuplicateAllowed(tx, unassigned.id),
			),
		).rejects.toBeInstanceOf(CustomerDuplicateScopeError);
		await db.customerDuplicateSettings.update({
			where: { scenario: "CUSTOMER" },
			data: { rules: { ...policy.rules, name: "WARN" }, version: 2 },
		});
		const warning = await check({
			scenario: "CUSTOMER",
			values: { name: [fields.name] },
			poolGroupId: "first",
		});
		expect(warning.status).toBe("CONFIRMATION_REQUIRED");
		if (!warning.confirmation) throw Error("Owned scope confirmation required");
		expect(
			(
				await check({
					scenario: "CUSTOMER",
					values: { name: [fields.name] },
					poolGroupId: "first",
					confirmation: warning.confirmation,
				})
			).status,
		).toBe("CONFIRMED");
		expect(
			(
				await check({
					scenario: "CUSTOMER",
					values: { name: [fields.name] },
					poolGroupId: "second",
					confirmation: warning.confirmation,
				})
			).status,
		).toBe("CONFIRMATION_REQUIRED");
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { version: { increment: 1 } },
		});
		expect(
			(
				await check({
					scenario: "CUSTOMER",
					values: { name: [fields.name] },
					poolGroupId: "first",
					confirmation: warning.confirmation,
				})
			).status,
		).toBe("CONFIRMATION_REQUIRED");
		const search = new CustomerDuplicateSearchService(accessDatabase(db));
		const access = new AccessService(db);
		const ownerContext = await access.requestContext(
			"owner",
			"companies.duplicateSearch",
			false,
		);
		if (!ownerContext) throw Error("Owned search context required");
		expect(
			(
				await withAccess(ownerContext, () =>
					search.search("owner", { field: "NAME", query: "Collision" }),
				)
			).rows.map((row) => row.id),
		).toEqual([first.id]);
		expect(
			(
				await search.search("other", { field: "NAME", query: "Collision" })
			).rows.map((row) => row.id),
		).toEqual([second.id]);
		expect(
			(await search.search("no-group", { field: "NAME", query: "Collision" }))
				.total,
		).toBe(0);
		expect(
			(
				await search.search("owner", {
					field: "EMAIL",
					query: "contact@same.test",
				})
			).rows.map((row) => row.id),
		).toEqual([first.id]);
		await db.customerPoolGroupMember.delete({
			where: { groupId_userId: { groupId: "first", userId: "owner" } },
		});
		expect(
			(
				await withAccess(ownerContext, () =>
					search.search("owner", { field: "NAME", query: "Collision" }),
				)
			).total,
		).toBe(0);
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { activeDuplicateScope: "COMPANY", version: { increment: 1 } },
		});
		expect(
			(
				await check({
					scenario: "CUSTOMER",
					values: { name: [fields.name] },
					confirmation: warning.confirmation,
				})
			).status,
		).toBe("CONFIRMATION_REQUIRED");
		expect(
			(await search.search("no-group", { field: "NAME", query: "Collision" }))
				.total,
		).toBe(2);
		await db.customerDuplicateSettings.update({
			where: { scenario: "CUSTOMER" },
			data: { rules: { ...policy.rules, name: "BLOCK" }, version: 3 },
		});
		expect(
			(
				await check({
					scenario: "CUSTOMER",
					values: { name: [fields.name] },
					poolGroupId: "missing",
				})
			).status,
		).toBe("BLOCKED");
		const gate = () => {
			let release = () => {};
			const promise = new Promise<void>((resolve) => {
				release = resolve;
			});
			return { promise, release: () => release() };
		};
		const waitForBlocked = async (pid: number) => {
			for (let attempt = 0; attempt < 100; attempt++) {
				const rows = await db.$queryRaw<
					{ waiting: boolean }[]
				>`SELECT EXISTS(SELECT 1 FROM pg_locks WHERE pid = ${pid} AND locktype = 'advisory' AND NOT granted) AS waiting`;
				if (rows[0]?.waiting) return true;
				await new Promise((resolve) => setTimeout(resolve, 10));
			}
			return false;
		};
		const startingVersion = (
			await db.customerPoolOrganizationSettings.findUniqueOrThrow({
				where: { id: WORKSPACE_ID },
			})
		).version;
		const writerReady = gate();
		const writerRelease = gate();
		const managerReady = gate();
		let managerPid = 0;
		const writer = db.$transaction(
			async (tx) => {
				const scope = await readCustomerDuplicateScope(tx);
				writerReady.release();
				await writerRelease.promise;
				return scope.version;
			},
			{ timeout: 10000 },
		);
		await writerReady.promise;
		const manager = db.$transaction(
			async (tx) => {
				const rows = await tx.$queryRaw<
					{ pid: number }[]
				>`SELECT pg_backend_pid() AS pid`;
				managerPid = rows[0]?.pid ?? 0;
				managerReady.release();
				await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"customer-pool-organizations"}))`;
				await tx.customerPoolOrganizationSettings.update({
					where: { id: WORKSPACE_ID },
					data: { version: { increment: 1 } },
				});
			},
			{ timeout: 10000 },
		);
		try {
			await managerReady.promise;
			expect(await waitForBlocked(managerPid)).toBe(true);
			expect(
				(
					await db.customerPoolOrganizationSettings.findUniqueOrThrow({
						where: { id: WORKSPACE_ID },
					})
				).version,
			).toBe(startingVersion);
		} finally {
			writerRelease.release();
		}
		expect(await writer).toBe(startingVersion);
		await manager;
		expect(
			(
				await db.customerPoolOrganizationSettings.findUniqueOrThrow({
					where: { id: WORKSPACE_ID },
				})
			).version,
		).toBe(startingVersion + 1);
		const configurationReady = gate();
		const configurationRelease = gate();
		const readerReady = gate();
		let readerPid = 0;
		const configuration = db.$transaction(
			async (tx) => {
				await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"customer-pool-organizations"}))`;
				await tx.customerPoolOrganizationSettings.update({
					where: { id: WORKSPACE_ID },
					data: { version: { increment: 1 } },
				});
				configurationReady.release();
				await configurationRelease.promise;
			},
			{ timeout: 10000 },
		);
		await configurationReady.promise;
		const reader = db.$transaction(
			async (tx) => {
				const rows = await tx.$queryRaw<
					{ pid: number }[]
				>`SELECT pg_backend_pid() AS pid`;
				readerPid = rows[0]?.pid ?? 0;
				readerReady.release();
				return readCustomerDuplicateScope(tx);
			},
			{ timeout: 10000 },
		);
		try {
			await readerReady.promise;
			expect(await waitForBlocked(readerPid)).toBe(true);
		} finally {
			configurationRelease.release();
		}
		await configuration;
		expect((await reader).version).toBe(startingVersion + 2);
		await db.user.create({
			data: {
				id: "fallback-owner",
				name: "Fallback owner",
				email: "fallback@owned.test",
			},
		});
		await db.member.create({
			data: {
				id: "fallback-owner",
				userId: "fallback-owner",
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolAssignment(tx, {
					ownerId: "fallback-owner",
				}),
			),
		).toEqual({ ownerId: null, poolState: "PUBLIC", poolGroupId: "first" });
		await expect(
			db.$transaction((tx) =>
				resolveNewCustomerPoolGroup(tx, { ownerId: "fallback-owner" }),
			),
		).rejects.toThrow("配置公海组");
		const fallback = await db.$transaction((tx) =>
			directory.companyForEmailInTransaction(
				tx,
				"person@owned-public-fallback.test",
				{ ownerId: "fallback-owner", automated: true },
			),
		);
		if (!fallback.companyId) throw Error("Public fallback company required");
		const fallbackCompany = await db.company.findUniqueOrThrow({
			where: { id: fallback.companyId },
			include: { followingMembers: true },
		});
		expect(fallbackCompany.ownerId).toBeNull();
		expect(fallbackCompany.poolState).toBe("PUBLIC");
		expect(fallbackCompany.poolGroupId).toBe("first");
		expect(fallbackCompany.poolEnteredAt).not.toBeNull();
		expect(fallbackCompany.followingMembers).toHaveLength(0);
		await db.$transaction((tx) =>
			assertStoredCustomerPoolOwnership(tx, fallbackCompany.id),
		);
		expect(
			(
				await db.$transaction((tx) =>
					directory.companyForEmailInTransaction(
						tx,
						"person@owned-public-fallback.test",
						{ ownerId: "fallback-owner", automated: true },
					),
				)
			).companyId,
		).toBe(fallbackCompany.id);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: "fallback-owner",
					action: "customer_pool_group.automatic_fallback",
				},
			}),
		).toBe(1);
		await db.user.update({
			where: { id: "fallback-owner" },
			data: { disabledAt: new Date() },
		});
		await expect(
			db.$transaction((tx) =>
				directory.companyForEmailInTransaction(
					tx,
					"person@owned-disabled-fallback.test",
					{ ownerId: "fallback-owner", automated: true },
				),
			),
		).rejects.toThrow("负责人已失效");
		expect(
			await db.company.count({
				where: { domain: "owned-disabled-fallback.test" },
			}),
		).toBe(0);
		await db.user.update({
			where: { id: "fallback-owner" },
			data: { disabledAt: null },
		});
		await db.customerPoolOrganizationSettings.update({
			where: { id: WORKSPACE_ID },
			data: { activeDuplicateScope: "POOL_GROUP", version: { increment: 1 } },
		});
		expect(
			await db.$transaction((tx) =>
				customerAutomaticMatchingScope(tx, "fallback-owner"),
			),
		).toEqual({
			poolGroupId: "first",
			poolState: "PUBLIC",
			recycleEntry: { is: null },
		});
		const existingPublicMatch = await google.resolve(
			{
				ownerId: "fallback-owner",
				allowCreate: true,
				source: "EMAIL",
				participants: [
					{ email: "person@owned-public-fallback.test", name: "Public person" },
				],
			},
			googleContext,
		);
		expect(existingPublicMatch.companyId).toBe(fallbackCompany.id);
		expect(existingPublicMatch.contactId).not.toBeNull();
		expect(
			(
				await db.contact.findUniqueOrThrow({
					where: { id: existingPublicMatch.contactId ?? "missing" },
				})
			).ownerId,
		).toBeNull();
		const createdPublicMatch = await google.resolve(
			{
				ownerId: "fallback-owner",
				allowCreate: true,
				source: "CALENDAR",
				participants: [
					{
						email: "person@owned-google-public-fallback.test",
						name: "Created public person",
					},
				],
			},
			googleContext,
		);
		expect(createdPublicMatch.companyId).not.toBeNull();
		expect(createdPublicMatch.contactId).not.toBeNull();
		const publicGoogleCompany = await db.company.findUniqueOrThrow({
			where: { id: createdPublicMatch.companyId ?? "missing" },
		});
		expect(publicGoogleCompany.poolState).toBe("PUBLIC");
		expect(publicGoogleCompany.ownerId).toBeNull();
		expect(publicGoogleCompany.poolGroupId).toBe("first");
		expect(
			(
				await db.contact.findUniqueOrThrow({
					where: { id: createdPublicMatch.contactId ?? "missing" },
				})
			).ownerId,
		).toBeNull();
		await db.customerPoolGroupMember.create({
			data: { groupId: "second", userId: "fallback-owner", addedById: "owner" },
		});
		const movedPublicMatch = await google.resolve(
			{
				ownerId: "fallback-owner",
				allowCreate: false,
				source: "EMAIL",
				participants: [
					{
						email: "person@owned-google-public-fallback.test",
						name: "Created public person",
					},
				],
			},
			googleContext,
		);
		expect(movedPublicMatch.companyId).toBeNull();
		expect(movedPublicMatch.contactId).toBeNull();
		await db.accessRole.update({
			where: { id: "no-group" },
			data: {
				version: { increment: 1 },
				grants: [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "contact", action: "read", scope: "all" },
					{ resource: "company", action: "create", scope: "own" },
					{ resource: "contact", action: "create", scope: "own" },
				],
			},
		});
		for (const kind of ["api", "agent"]) {
			const domain = `owned-${kind}-public-mail.test`;
			const email = `person@${domain}`;
			const thread = await db.emailThread.create({
				data: {
					rootMessageId: `owned-public-${kind}`,
					firstMessageAt: new Date(),
					lastMessageAt: new Date(),
					messages: {
						create: {
							rfcMessageId: `owned-public-${kind}-message`,
							syncedByUserId: "no-group",
							direction: "INBOUND",
							fromEmail: email,
							recipients: [],
							sentAt: new Date(),
							body: "Owned public intake",
						},
					},
				},
			});
			const automaticIntake = new MailLeadIntakeService(
				db,
				{
					extract: async () => ({
						name: `Owned ${kind} public mail`,
						domain,
						email,
						personName: "Public person",
						phone: null,
						leadSource: null,
						productInterest: null,
					}),
				} as never,
				{
					contactCreated: async () => {},
					companyCreated: async () => {},
				} as never,
				{ touch: async () => {} } as never,
			);
			const agentInput = {
				threadId: thread.id,
				category: "INQUIRY" as const,
				evidence: "Owned automatic fallback",
				newCustomer: { name: `Owned ${kind} public mail`, domain, email },
			};
			const authorize = async (tx: Prisma.TransactionClient) => {
				await new AccessService(tx as never).assert(
					"no-group",
					"company",
					"create",
				);
				await new AccessService(tx as never).assert(
					"no-group",
					"contact",
					"create",
				);
			};
			if (kind === "api")
				expect(
					(
						await automaticIntake.createCustomerFromThread(
							thread.id,
							"no-group",
						)
					).status,
				).toBe("created");
			else
				expect(
					(
						await fileMailThread(
							agentInput,
							"no-group",
							true,
							db,
							true,
							authorize,
						)
					).filed,
				).toBe(true);
			const linked = await db.emailThread.findUniqueOrThrow({
				where: { id: thread.id },
			});
			const company = await db.company.findUniqueOrThrow({
				where: { id: linked.companyId ?? "missing" },
				include: { followingMembers: true },
			});
			expect(company.ownerId).toBeNull();
			expect(company.poolState).toBe("PUBLIC");
			expect(company.poolGroupId).toBe("first");
			expect(company.poolEnteredAt).not.toBeNull();
			expect(company.followingMembers).toHaveLength(0);
			expect(
				(
					await db.contact.findUniqueOrThrow({
						where: { id: linked.contactId ?? "missing" },
					})
				).ownerId,
			).toBeNull();
			expect(
				await db.accessAudit.count({
					where: {
						targetId: company.id,
						action: "customer_pool_group.automatic_fallback",
					},
				}),
			).toBe(1);
			if (kind === "api")
				expect(
					(
						await automaticIntake.createCustomerFromThread(
							thread.id,
							"no-group",
						)
					).status,
				).toBe("already-linked");
			else
				expect(
					(
						await fileMailThread(
							agentInput,
							"no-group",
							true,
							db,
							true,
							authorize,
						)
					).filed,
				).toBe(true);
			expect(await db.company.count({ where: { domain } })).toBe(1);
			expect(await db.contact.count({ where: { companyId: company.id } })).toBe(
				1,
			);
			if (kind === "agent") {
				const movedCompany = await db.company.create({
					data: {
						name: "Owned replay contact destination",
						poolState: "PUBLIC",
						poolGroupId: "first",
						poolEnteredAt: new Date(),
					},
				});
				await db.contact.update({
					where: { id: linked.contactId ?? "missing" },
					data: { companyId: movedCompany.id },
				});
				const replayResult = await fileMailThread(
					agentInput,
					"no-group",
					true,
					db,
					true,
					authorize,
				);
				expect(replayResult.filed).toBe(false);
				expect(
					(
						await db.contact.findUniqueOrThrow({
							where: { id: linked.contactId ?? "missing" },
						})
					).companyId,
				).toBe(movedCompany.id);
				expect(await db.company.count({ where: { domain } })).toBe(1);
				await db.contact.update({
					where: { id: linked.contactId ?? "missing" },
					data: { companyId: company.id },
				});
				await db.company.update({
					where: { id: company.id },
					data: { poolGroupId: "second" },
				});
				const movedReplay = await fileMailThread(
					agentInput,
					"no-group",
					true,
					db,
					true,
					authorize,
				);
				expect(movedReplay.filed).toBe(false);
				expect(await db.company.count({ where: { domain } })).toBe(1);
				const unchanged = await db.emailThread.findUniqueOrThrow({
					where: { id: thread.id },
				});
				expect(unchanged.companyId).toBe(company.id);
				expect(unchanged.contactId).toBe(linked.contactId);
				await db.company.update({
					where: { id: company.id },
					data: { poolGroupId: "first" },
				});
			}
			const manualDomain = `owned-${kind}-manual-no-group.test`;
			const manualEmail = `person@${manualDomain}`;
			const manualThread = await db.emailThread.create({
				data: {
					rootMessageId: `owned-manual-${kind}`,
					firstMessageAt: new Date(),
					lastMessageAt: new Date(),
					messages: {
						create: {
							rfcMessageId: `owned-manual-${kind}-message`,
							syncedByUserId: "no-group",
							direction: "INBOUND",
							fromEmail: manualEmail,
							recipients: [],
							sentAt: new Date(),
						},
					},
				},
			});
			const manualAgentInput = {
				...agentInput,
				threadId: manualThread.id,
				newCustomer: {
					name: "Owned manual no group",
					domain: manualDomain,
					email: manualEmail,
				},
			};
			if (kind === "api")
				await expect(
					automaticIntake.createCustomerFromThreadManual(
						manualThread.id,
						{
							threadId: manualThread.id,
							companyName: "Owned manual no group",
							domain: manualDomain,
							email: manualEmail,
							firstName: "Manual",
							leadSource: null,
						},
						"no-group",
					),
				).rejects.toThrow();
			else
				expect(
					(
						await fileMailThread(
							manualAgentInput,
							"no-group",
							true,
							db,
							false,
							authorize,
						)
					).filed,
				).toBe(false);
			expect(await db.company.count({ where: { domain: manualDomain } })).toBe(
				0,
			);
			expect(await db.contact.count({ where: { email: manualEmail } })).toBe(0);
			await db.accessRole.update({
				where: { id: "no-group" },
				data: {
					version: { increment: 1 },
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "contact", action: "read", scope: "all" },
					],
				},
			});
			if (kind === "api")
				await expect(
					automaticIntake.createCustomerFromThread(manualThread.id, "no-group"),
				).rejects.toThrow();
			else
				await expect(
					fileMailThread(
						manualAgentInput,
						"no-group",
						true,
						db,
						true,
						authorize,
					),
				).rejects.toThrow();
			expect(
				(
					await db.emailThread.findUniqueOrThrow({
						where: { id: manualThread.id },
					})
				).companyId,
			).toBeNull();
			await db.accessRole.update({
				where: { id: "no-group" },
				data: {
					version: { increment: 1 },
					grants: [
						{ resource: "company", action: "read", scope: "all" },
						{ resource: "contact", action: "read", scope: "all" },
						{ resource: "company", action: "create", scope: "own" },
						{ resource: "contact", action: "create", scope: "own" },
					],
				},
			});
		}
		for (const mode of ["same", "moved", "disabled", "foreign"]) {
			const hidden = mode === "moved" || mode === "disabled";
			await db.company.update({
				where: { id: publicGoogleCompany.id },
				data: { poolGroupId: "first" },
			});
			const email = `${mode}-race@owned-google-public-fallback.test`;
			if (mode === "foreign") {
				const foreignWinner = await db.company.create({
					data: {
						name: "Owned foreign conflict winner",
						poolEnteredAt: new Date(),
						poolState: "PUBLIC",
						poolGroupId: "second",
						ownerId: null,
					},
				});
				await db.contact.create({
					data: {
						firstName: "Other group",
						email,
						companyId: foreignWinner.id,
						ownerId: null,
					},
				});
			}
			let injected = false;
			let winnerId = "";
			const racingDb = db.$extends({
				query: {
					contact: {
						async findMany({ args, query }) {
							const condition = args.where?.email;
							if (
								!injected &&
								typeof condition === "object" &&
								condition?.equals === email
							) {
								injected = true;
								const winner = await db.contact.create({
									data: {
										firstName: "Concurrent winner",
										email,
										companyId: publicGoogleCompany.id,
										ownerId: null,
									},
								});
								winnerId = winner.id;
								if (mode === "disabled")
									await db.user.update({
										where: { id: "no-group" },
										data: { disabledAt: new Date() },
									});
								if (mode === "moved")
									await db.company.update({
										where: { id: publicGoogleCompany.id },
										data: { poolGroupId: "second" },
									});
								throw new Prisma.PrismaClientKnownRequestError(
									"Owned unique conflict injection",
									{ code: "P2002", clientVersion: "test" },
								);
							}
							return query(args);
						},
					},
				},
			});
			const racingGoogle = new GoogleMatchService(
				racingDb as never,
				directory,
				{
					contactCreated: async () => {},
					companyCreated: async () => {},
				} as never,
				{ record: async () => {} } as never,
			);
			const recovered = await racingGoogle.resolve(
				{
					ownerId: "no-group",
					allowCreate: true,
					source: "EMAIL",
					participants: [{ email, name: "Concurrent winner" }],
				},
				googleContext,
			);
			expect(injected).toBe(true);
			expect(recovered.companyId).toBe(hidden ? null : publicGoogleCompany.id);
			expect(recovered.contactId).toBe(hidden ? null : winnerId);
			expect(await db.contact.count({ where: { email } })).toBe(
				mode === "foreign" ? 2 : 1,
			);
			if (mode === "disabled")
				await db.user.update({
					where: { id: "no-group" },
					data: { disabledAt: null },
				});
		}
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolAssignment(tx, {
					ownerId: "fallback-owner",
				}),
			),
		).toEqual({
			ownerId: "fallback-owner",
			poolState: "PRIVATE",
			poolGroupId: "second",
		});
		await db.customerPoolGroupMember.upsert({
			where: { groupId_userId: { groupId: "first", userId: "owner" } },
			update: {},
			create: { groupId: "first", userId: "owner", addedById: "owner" },
		});
		const currentOwnerAssignment = await db.$transaction((tx) =>
			resolveAutomaticCustomerPoolAssignment(tx, { ownerId: "owner" }),
		);
		for (const kind of ["api", "agent"]) {
			const email = `person@owned-${kind}-contact-snapshot.test`;
			const firstCompany = await db.company.create({
				data: {
					name: `Owned ${kind} snapshot first`,
					domain: `owned-${kind}-contact-snapshot.test`,
					ownerId: "owner",
					poolGroupId: currentOwnerAssignment.poolGroupId,
				},
			});
			const secondCompany = await db.company.create({
				data: {
					name: `Owned ${kind} snapshot second`,
					ownerId: "owner",
					poolGroupId: currentOwnerAssignment.poolGroupId,
				},
			});
			const contact = await db.contact.create({
				data: {
					firstName: "Owned snapshot",
					email,
					companyId: firstCompany.id,
					ownerId: "owner",
				},
			});
			const thread = await db.emailThread.create({
				data: {
					rootMessageId: `owned-${kind}-contact-snapshot`,
					firstMessageAt: new Date(),
					lastMessageAt: new Date(),
					messages: {
						create: {
							rfcMessageId: `owned-${kind}-contact-snapshot-message`,
							syncedByUserId: "owner",
							direction: "INBOUND",
							fromEmail: email,
							recipients: [],
							sentAt: new Date(),
						},
					},
				},
			});
			let moved = false;
			const movingClient = db.$extends({
				query: {
					contact: {
						async findMany({ args, query }) {
							const result = await query(args);
							const condition = args.where?.email;
							if (
								!moved &&
								(condition === email ||
									(typeof condition === "object" &&
										condition?.equals === email))
							) {
								moved = true;
								await db.contact.update({
									where: { id: contact.id },
									data: { companyId: secondCompany.id },
								});
							}
							return result;
						},
					},
				},
			});
			if (kind === "api") {
				const intake = new MailLeadIntakeService(
					movingClient as never,
					{} as never,
					{
						contactCreated: async () => {},
						companyCreated: async () => {},
					} as never,
					{ touch: async () => {} } as never,
				);
				await expect(
					intake.createCustomerFromThreadManual(
						thread.id,
						{
							threadId: thread.id,
							companyName: "Owned snapshot",
							email,
							domain: `owned-${kind}-contact-snapshot.test`,
							firstName: "Snapshot",
							leadSource: null,
						},
						"owner",
					),
				).rejects.toThrow("联系人归属");
			} else {
				const result = await fileMailThread(
					{
						threadId: thread.id,
						category: "INQUIRY",
						evidence: "Owned contact snapshot",
						newCustomer: {
							name: "Owned snapshot",
							email,
							domain: `owned-${kind}-contact-snapshot.test`,
						},
					},
					"owner",
					true,
					movingClient as never,
					true,
				);
				expect(result.filed).toBe(false);
				if (!result.filed) expect(result.reason).toContain("联系人归属");
			}
			expect(moved).toBe(true);
			expect(
				(await db.contact.findUniqueOrThrow({ where: { id: contact.id } }))
					.companyId,
			).toBe(secondCompany.id);
			expect(
				(await db.emailThread.findUniqueOrThrow({ where: { id: thread.id } }))
					.companyId,
			).toBeNull();
			expect(
				await db.activity.count({ where: { emailThreadId: thread.id } }),
			).toBe(0);
			expect(await db.contact.count({ where: { email } })).toBe(1);
		}
		await db.customerCapacityLimit.upsert({
			where: { userId: "owner" },
			update: { quantity: 0 },
			create: { userId: "owner", quantity: 0 },
		});
		await db.customerCapacitySettings.upsert({
			where: { id: WORKSPACE_ID },
			update: {
				overflow: "ASSIGN_USER",
				fallbackUserId: "fallback-owner",
				version: { increment: 1 },
			},
			create: {
				id: WORKSPACE_ID,
				overflow: "ASSIGN_USER",
				fallbackUserId: "fallback-owner",
			},
		});
		for (const mode of [
			"reuse",
			"denied",
			"ambiguous",
			"new",
			"target-full",
			"public",
			"downgraded",
		]) {
			const domain = `owned-capacity-${mode}.test`;
			const email = `person@${domain}`;
			await db.customerCapacitySettings.update({
				where: { id: WORKSPACE_ID },
				data: {
					fallbackUserId: mode === "public" ? "no-group" : "fallback-owner",
					version: { increment: 1 },
				},
			});
			await db.customerCapacityLimit.upsert({
				where: { userId: "fallback-owner" },
				update: { quantity: mode === "target-full" ? 0 : null },
				create: {
					userId: "fallback-owner",
					quantity: mode === "target-full" ? 0 : null,
				},
			});
			let targetId: string | undefined;
			let contactId: string | undefined;
			if (["reuse", "denied", "ambiguous", "downgraded"].includes(mode)) {
				const company = await db.company.create({
					data: {
						name: `Owned capacity ${mode}`,
						domain,
						ownerId: "fallback-owner",
						poolGroupId: "second",
						followingMembers: { create: { userId: "fallback-owner" } },
					},
				});
				targetId = company.id;
				contactId = (
					await db.contact.create({
						data: {
							firstName: "Owned capacity",
							email,
							companyId: company.id,
							ownerId: "fallback-owner",
						},
					})
				).id;
				if (mode === "ambiguous")
					await db.company.create({
						data: {
							name: "Owned capacity ambiguous second",
							domain,
							ownerId: "fallback-owner",
							poolGroupId: "second",
						},
					});
			}
			const thread = await db.emailThread.create({
				data: {
					rootMessageId: `owned-capacity-${mode}`,
					firstMessageAt: new Date(),
					lastMessageAt: new Date(),
					messages: {
						create: {
							rfcMessageId: `owned-capacity-${mode}-message`,
							syncedByUserId: "owner",
							direction: "INBOUND",
							fromEmail: email,
							recipients: [],
							sentAt: new Date(),
						},
					},
				},
			});
			const authorizations: Array<{ companyId?: string; contactId?: string }> =
				[];
			let downgraded = false;
			const currentClient = db.$extends({
				query: {
					contact: {
						async findMany({ args, query }) {
							const result = await query(args);
							if (
								mode === "downgraded" &&
								!downgraded &&
								args.where?.email === email
							) {
								downgraded = true;
								await db.member.update({
									where: { id: "owner" },
									data: { role: "member" },
								});
							}
							return result;
						},
					},
				},
			});
			const operation = fileMailThread(
				{
					threadId: thread.id,
					category: "INQUIRY",
					evidence: "Owned capacity final matching",
					newCustomer: { name: `Owned capacity ${mode}`, domain, email },
				},
				"owner",
				true,
				currentClient as never,
				true,
				async (_tx, target) => {
					authorizations.push(target);
					if (mode === "denied" && target.companyId)
						throw Error("Owned final authorization denied");
				},
			);
			if (mode === "denied")
				await expect(operation).rejects.toThrow(
					"Owned final authorization denied",
				);
			else {
				const result = await operation;
				expect(result.filed).toBe(!["ambiguous", "downgraded"].includes(mode));
				if (result.filed) expect(result.created).toBe(mode !== "reuse");
			}
			const linked = await db.emailThread.findUniqueOrThrow({
				where: { id: thread.id },
			});
			if (["denied", "ambiguous", "downgraded"].includes(mode)) {
				expect(linked.companyId).toBeNull();
				expect(linked.contactId).toBeNull();
				expect(
					await db.activity.count({ where: { emailThreadId: thread.id } }),
				).toBe(0);
				expect(await db.company.count({ where: { domain } })).toBe(
					mode === "ambiguous"
						? 2
						: ["denied", "downgraded"].includes(mode)
							? 1
							: 0,
				);
			} else if (mode === "reuse") {
				expect(linked.companyId).toBe(targetId ?? null);
				expect(linked.contactId).toBe(contactId ?? null);
				expect(
					authorizations.some(
						(target) =>
							target.companyId === targetId && target.contactId === contactId,
					),
				).toBe(true);
				expect(await db.company.count({ where: { domain } })).toBe(1);
				expect(await db.contact.count({ where: { email } })).toBe(1);
			} else {
				const company = await db.company.findUniqueOrThrow({
					where: { id: linked.companyId ?? "missing" },
					include: { followingMembers: true },
				});
				expect(company.ownerId).toBe(
					mode === "public" ? null : "fallback-owner",
				);
				expect(company.poolGroupId).toBe(
					mode === "public" ? "first" : "second",
				);
				expect(company.poolState).toBe(
					mode === "public" ? "PUBLIC" : "PRIVATE",
				);
				expect(company.followingMembers).toHaveLength(
					mode === "public" ? 0 : 1,
				);
				expect(
					(
						await db.contact.findUniqueOrThrow({
							where: { id: linked.contactId ?? "missing" },
						})
					).ownerId,
				).toBe(company.ownerId);
				expect(
					await db.accessAudit.count({
						where: {
							targetId: company.id,
							action: "customer.capacity.automatic_create",
						},
					}),
				).toBe(1);
			}
			if (mode === "downgraded") {
				expect(downgraded).toBe(true);
				await db.member.update({
					where: { id: "owner" },
					data: { role: "owner" },
				});
			}
		}
		await db.customerPoolGroupMember.upsert({
			where: { groupId_userId: { groupId: "second", userId: "owner" } },
			create: { groupId: "second", userId: "owner", addedById: "owner" },
			update: {},
		});
		const editable = await db.company.create({
			data: {
				name: "Owned direct pool edit",
				ownerId: "owner",
				poolGroupId: "first",
				followingMembers: { create: { userId: "owner" } },
			},
		});
		expect(
			(await companies.poolGroupOptions(editable.id, "owner")).groups
				.map((group) => group.id)
				.sort(),
		).toEqual(["first", "second"]);
		await companies.update(editable.id, { poolGroupId: "second" }, "owner");
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: editable.id } }))
				.poolGroupId,
		).toBe("second");
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: editable.id } }))
				.poolVersion,
		).toBe(editable.poolVersion + 1);
		expect(
			await db.$transaction((tx) =>
				resolveAutomaticCustomerPoolGroup(tx, { ownerId: "owner" }),
			),
		).toBe("second");
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer_pool_group.customer_edit",
					targetId: editable.id,
				},
			}),
		).toBe(1);
		await db.customerFollower.create({
			data: { companyId: editable.id, userId: "other" },
		});
		await db.customerPoolGroupMember.deleteMany({
			where: { groupId: "first", userId: "other" },
		});
		expect(
			(await companies.poolGroupOptions(editable.id, "owner")).groups.map(
				(group) => group.id,
			),
		).toEqual(["second"]);
		await expect(
			companies.update(editable.id, { poolGroupId: "first" }, "owner"),
		).rejects.toThrow("全部跟进人");
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: editable.id } }))
				.poolGroupId,
		).toBe("second");
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer_pool_group.customer_edit",
					targetId: editable.id,
				},
			}),
		).toBe(1);
		await expect(
			companies.poolGroupOptions(editable.id, "no-group"),
		).rejects.toThrow();
		await expect(
			companies.update(editable.id, { poolGroupId: "first" }, "no-group"),
		).rejects.toThrow();
		const conflictSource = await db.company.create({
			data: {
				name: "Owned pool move duplicate",
				customerType: "CUSTOMER",
				ownerId: "owner",
				poolGroupId: "first",
				followingMembers: { create: { userId: "owner" } },
			},
		});
		const conflictTarget = await db.company.create({
			data: {
				name: conflictSource.name,
				customerType: "CUSTOMER",
				ownerId: "owner",
				poolGroupId: "second",
				followingMembers: { create: { userId: "owner" } },
			},
		});
		await expect(
			companies.update(conflictSource.id, { poolGroupId: "second" }, "owner"),
		).rejects.toThrow();
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: conflictSource.id } }))
				.poolGroupId,
		).toBe("first");
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer_pool_group.customer_edit",
					targetId: conflictSource.id,
				},
			}),
		).toBe(0);
		await db.company.update({
			where: { id: conflictTarget.id },
			data: { name: "Owned distinct pool move target" },
		});
		await db.customerDuplicateSettings.update({
			where: { scenario: "CUSTOMER" },
			data: {
				rules: {
					...defaultCustomerDuplicatePolicy("CUSTOMER").rules,
					name: "BLOCK",
					email: "BLOCK",
				},
				version: { increment: 1 },
			},
		});
		await db.contact.createMany({
			data: [
				{
					firstName: "Source",
					companyId: conflictSource.id,
					ownerId: "owner",
					email: "owned-pool-move-contact@example.test",
				},
				{
					firstName: "Target",
					companyId: conflictTarget.id,
					ownerId: "owner",
					email: "owned-pool-move-contact@example.test",
				},
			],
		});
		await expect(
			companies.update(conflictSource.id, { poolGroupId: "second" }, "owner"),
		).rejects.toThrow();
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: conflictSource.id } }))
				.poolGroupId,
		).toBe("first");
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer_pool_group.customer_edit",
					targetId: conflictSource.id,
				},
			}),
		).toBe(0);
		const bulk = new CustomerBulkFieldsService(db, new AccessService(db));
		const cleanBulk = await db.company.create({
			data: {
				name: "Owned bulk clean source",
				customerType: "CUSTOMER",
				ownerId: "owner",
				poolGroupId: "first",
				followingMembers: { create: { userId: "owner" } },
			},
		});
		const bulkIds = [cleanBulk.id, conflictSource.id];
		expect(
			(await bulk.poolGroupOptions("owner", { companyIds: bulkIds })).groups
				.map((group) => group.id)
				.sort(),
		).toEqual(["first", "second"]);
		await expect(
			bulk.apply("owner", {
				companyIds: bulkIds,
				field: "poolGroupId",
				value: "second",
			}),
		).rejects.toThrow();
		expect(
			await db.company.count({
				where: { id: { in: bulkIds }, poolGroupId: "first" },
			}),
		).toBe(2);
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer_pool_group.customer_edit",
					targetId: { in: bulkIds },
				},
			}),
		).toBe(0);
		await db.customerDuplicateSettings.update({
			where: { scenario: "CUSTOMER" },
			data: {
				rules: {
					...defaultCustomerDuplicatePolicy("CUSTOMER").rules,
					name: "WARN",
					email: "IGNORE",
				},
				version: { increment: 1 },
			},
		});
		await db.company.createMany({
			data: [
				{
					name: cleanBulk.name,
					customerType: "CUSTOMER",
					ownerId: "owner",
					poolGroupId: "second",
				},
				{
					name: conflictSource.name,
					customerType: "CUSTOMER",
					ownerId: "owner",
					poolGroupId: "second",
				},
			],
		});
		let bulkRequest: Extract<
			z.infer<typeof customerBulkFieldInput>,
			{ field: "poolGroupId" }
		> = {
			companyIds: bulkIds,
			field: "poolGroupId",
			value: "second",
			confirmations: [],
		};
		let warnings = 0;
		let completed = false;
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				const result = await bulk.apply("owner", bulkRequest);
				expect(result.updated).toBe(2);
				completed = true;
				break;
			} catch (error) {
				if (!(error instanceof ConflictException)) throw error;
				const response = error.getResponse();
				if (
					typeof response !== "object" ||
					!("duplicate" in response) ||
					!("duplicateTargetId" in response) ||
					typeof response.duplicateTargetId !== "string"
				)
					throw error;
				const decision = customerDuplicateRejection.parse(response.duplicate);
				if (decision.status !== "CONFIRMATION_REQUIRED") throw error;
				expect(bulkIds.includes(response.duplicateTargetId)).toBe(true);
				expect(
					await db.company.count({
						where: { id: { in: bulkIds }, poolGroupId: "first" },
					}),
				).toBe(2);
				bulkRequest = {
					...bulkRequest,
					confirmations: [
						...(bulkRequest.confirmations ?? []),
						{
							companyId: response.duplicateTargetId,
							confirmation: decision.confirmation,
						},
					],
				};
				warnings++;
			}
		}
		expect(completed).toBe(true);
		expect(warnings).toBe(2);
		expect(
			await db.company.count({
				where: { id: { in: bulkIds }, poolGroupId: "second" },
			}),
		).toBe(2);
		expect(
			await db.accessAudit.count({
				where: {
					action: "customer_pool_group.customer_edit",
					targetId: { in: bulkIds },
				},
			}),
		).toBe(2);
		await expect(
			bulk.apply("no-group", {
				companyIds: bulkIds,
				field: "poolGroupId",
				value: "first",
			}),
		).rejects.toThrow();
		await expect(
			bulk.poolGroupOptions("no-group", { companyIds: bulkIds }),
		).rejects.toThrow();
	} finally {
		await db.$disconnect();
	}
}, 30_000);
