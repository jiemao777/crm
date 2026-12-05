import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { type Db, db, Prisma } from "@crm/db";
import { CustomerScheduleEditorPreferencesService } from "../../src/companies/customer-schedule-editor-preferences.service";
import { CustomerScheduleNoticesService } from "../../src/companies/customer-schedule-notices.service";
import { CustomerScheduleReminderGenerationService } from "../../src/companies/customer-schedule-reminder-generation.service";
import { CustomerSchedulesService } from "../../src/companies/customer-schedules.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./owned-mail-database";

export async function verifyCustomerScheduleReminderGeneration(actor: string) {
	const database = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const role = await db.accessRole.findUniqueOrThrow({
		where: { id: actor },
		select: { grants: true },
	});
	const id = randomUUID();
	const documentId = randomUUID();
	const createRequestIds = [randomUUID(), randomUUID(), randomUUID()] as const;
	const from = new Date("2030-01-01T09:44:00Z");
	const now = new Date("2030-01-01T09:46:00Z");
	const generation = new CustomerScheduleReminderGenerationService(db);
	const feed = new CustomerScheduleNoticesService(db);
	try {
		await db.customerSchedule.create({
			data: {
				id,
				companyId: actor,
				createdById: actor,
				requestId: randomUUID(),
				inputHash: "reminder-generation",
				title: "Scheduled reminder",
				startsAt: new Date("2030-01-01T10:00:00Z"),
				endsAt: new Date("2030-01-01T11:00:00Z"),
				isAllDay: false,
				timezone: "UTC",
				reminders: [{ kind: "BEFORE_START", minutes: 15 }],
				createdAt: from,
				updatedAt: from,
				participants: { create: { userId: actor } },
			},
		});
		const auditFailureDb = new Proxy(db, {
			get(target, key) {
				if (key !== "$transaction") return Reflect.get(target, key);
				return (
					callback: (tx: unknown) => Promise<unknown>,
					options: Parameters<Db["$transaction"]>[1],
				) =>
					target.$transaction(
						async (tx) =>
							callback(
								new Proxy(tx, {
									get(transaction, property) {
										if (property !== "accessAudit")
											return Reflect.get(transaction, property);
										return new Proxy(transaction.accessAudit, {
											get(audit, operation) {
												if (operation !== "create")
													return Reflect.get(audit, operation);
												return async () => {
													throw new Error("Injected reminder audit failure");
												};
											},
										});
									},
								}),
							),
						options,
					);
			},
		});
		const editor = new CustomerScheduleEditorPreferencesService(db);
		expect(await editor.preferences(actor)).toEqual({
			defaultFullEditor: false,
			version: null,
		});
		await expect(
			new CustomerScheduleEditorPreferencesService(auditFailureDb).save(actor, {
				defaultFullEditor: true,
				version: null,
			}),
		).rejects.toThrow("Injected reminder audit failure");
		expect(await editor.preferences(actor)).toEqual({
			defaultFullEditor: false,
			version: null,
		});
		expect(
			await editor.save(actor, { defaultFullEditor: true, version: null }),
		).toEqual({ defaultFullEditor: true, version: 1 });
		expect(
			await editor.save(actor, { defaultFullEditor: true, version: 1 }),
		).toEqual({ defaultFullEditor: true, version: 1 });
		await expect(
			editor.save(actor, { defaultFullEditor: false, version: null }),
		).rejects.toThrow("已变化");
		expect(
			await editor.save(actor, { defaultFullEditor: false, version: 1 }),
		).toEqual({ defaultFullEditor: false, version: 2 });
		expect(await feed.preferences(actor)).toEqual({
			desktopEnabled: false,
			version: null,
		});
		await expect(
			new CustomerScheduleNoticesService(auditFailureDb).savePreferences(
				actor,
				{ desktopEnabled: true, version: null },
			),
		).rejects.toThrow("Injected reminder audit failure");
		expect(await feed.preferences(actor)).toEqual({
			desktopEnabled: false,
			version: null,
		});
		expect(
			await feed.savePreferences(actor, {
				desktopEnabled: true,
				version: null,
			}),
		).toEqual({ desktopEnabled: true, version: 1 });
		await expect(
			feed.savePreferences(actor, { desktopEnabled: false, version: null }),
		).rejects.toThrow("已变化");
		expect(
			await feed.savePreferences(actor, { desktopEnabled: true, version: 1 }),
		).toEqual({ desktopEnabled: true, version: 1 });
		expect(
			await feed.savePreferences(actor, { desktopEnabled: false, version: 1 }),
		).toEqual({ desktopEnabled: false, version: 2 });
		await expect(
			new CustomerScheduleReminderGenerationService(auditFailureDb).generate(
				id,
				now,
			),
		).rejects.toThrow("Injected reminder audit failure");
		expect(
			await db.customerScheduleReminderNotice.count({
				where: { scheduleId: id },
			}),
		).toBe(0);
		const rolledBack = await db.customerSchedule.findUniqueOrThrow({
			where: { id },
		});
		expect(rolledBack.remindersCheckedAt).toBeNull();
		expect(rolledBack.updatedAt).toEqual(from);
		expect(
			await db.accessAudit.count({
				where: {
					targetId: id,
					action: "customer_schedule.reminders_generated",
				},
			}),
		).toBe(0);
		const recoveredGeneration = new CustomerScheduleReminderGenerationService(
			db,
		);
		const results = await Promise.all([
			recoveredGeneration.generate(id, now),
			generation.generate(id, now),
		]);
		expect(results.reduce((total, result) => total + result.created, 0)).toBe(
			1,
		);
		expect(
			await db.customerScheduleReminderNotice.count({
				where: { scheduleId: id },
			}),
		).toBe(1);
		expect((await generation.generate(id, now)).created).toBe(0);
		const persisted = await db.customerSchedule.findUniqueOrThrow({
			where: { id },
		});
		expect(persisted.remindersCheckedAt).toEqual(now);
		expect(persisted.updatedAt).toEqual(from);
		expect(
			await db.accessAudit.count({
				where: {
					targetId: id,
					action: "customer_schedule.reminders_generated",
				},
			}),
		).toBe(1);
		const notices = await feed.list(actor, { pageSize: 1 }, now);
		expect(notices.rows).toHaveLength(1);
		expect(notices.rows[0]?.scheduleId).toBe(id);
		const noticeId = notices.rows[0]?.id;
		if (!noticeId) throw new Error("Generated notice missing");
		const createdAt = new Date("2030-01-01T09:45:30Z");
		await db.customerScheduleReminderNotice.update({
			where: { id: noticeId },
			data: { createdAt },
		});
		const desktopWindow = {
			startedAt: "2030-01-01T09:45:00.000Z",
			after: "2030-01-01T09:45:00.000Z",
		};
		expect((await feed.desktop(actor, desktopWindow, now)).page).toBeNull();
		await feed.savePreferences(actor, { desktopEnabled: true, version: 2 });
		expect((await feed.desktop(actor, {}, now)).page?.items).toEqual([]);
		expect((await feed.desktop(actor, desktopWindow, now)).page?.items).toEqual(
			[{ id: noticeId }],
		);
		expect(
			(
				await feed.desktop(
					actor,
					{
						...desktopWindow,
						after: createdAt.toISOString(),
						afterId: noticeId,
					},
					now,
				)
			).page?.items,
		).toEqual([]);
		await expect(
			feed.desktop(
				actor,
				{ startedAt: now.toISOString(), after: "2030-01-02T00:00:00.000Z" },
				now,
			),
		).rejects.toThrow("无效");
		const acknowledgedWindow = { ...desktopWindow, acknowledgedDelivery: true };
		const advancedPage = await feed.desktop(
			actor,
			{ ...acknowledgedWindow, after: now.toISOString() },
			now,
		);
		expect(advancedPage.page?.nextAfter).toBe(desktopWindow.startedAt);
		const delayedId = randomUUID();
		let inserted = () => {};
		let releaseCommit = () => {};
		const insertReady = new Promise<void>((resolve) => {
			inserted = resolve;
		});
		const commitReady = new Promise<void>((resolve) => {
			releaseCommit = resolve;
		});
		const delayedCommit = db.$transaction(async (tx) => {
			await tx.customerScheduleReminderNotice.create({
				data: {
					id: delayedId,
					scheduleId: id,
					scheduleVersion: 1,
					recipientId: actor,
					occurrenceStartsAt: new Date("2030-01-01T10:05:00Z"),
					reminderAt: createdAt,
					createdAt: new Date("2030-01-01T09:45:20Z"),
				},
			});
			inserted();
			await commitReady;
		});
		try {
			await Promise.race([
				insertReady,
				delayedCommit.then(() => {
					throw new Error("Delayed insert committed before release");
				}),
			]);
			const beforeCommit = await feed.desktop(
				actor,
				{ ...acknowledgedWindow, after: now.toISOString() },
				now,
			);
			expect(beforeCommit.page?.items).toEqual([]);
			releaseCommit();
			await delayedCommit;
			const afterCommit = await feed.desktop(
				actor,
				{ ...acknowledgedWindow, after: beforeCommit.page?.nextAfter },
				now,
			);
			expect(
				afterCommit.page?.items.some((item) => item.id === delayedId),
			).toBe(true);
		} finally {
			releaseCommit();
			await delayedCommit;
			await db.customerScheduleReminderNotice.deleteMany({
				where: { id: delayedId },
			});
		}
		expect(
			(
				await feed.desktop(
					actor,
					{ ...acknowledgedWindow, after: advancedPage.page?.nextAfter },
					now,
				)
			).page?.items,
		).toEqual([{ id: noticeId }]);
		await expect(
			new CustomerScheduleNoticesService(auditFailureDb).acknowledgeDesktop(
				actor,
				{ ids: [noticeId] },
				now,
			),
		).rejects.toThrow("Injected reminder audit failure");
		expect(
			(
				await db.customerScheduleReminderNotice.findUniqueOrThrow({
					where: { id: noticeId },
				})
			).desktopDeliveredAt,
		).toBeNull();
		expect(
			await feed.acknowledgeDesktop(actor, { ids: [noticeId] }, now),
		).toEqual({ acknowledged: 1 });
		expect(
			await feed.acknowledgeDesktop(actor, { ids: [noticeId] }, now),
		).toEqual({ acknowledged: 0 });
		expect(
			(await feed.desktop(actor, acknowledgedWindow, now)).page?.items,
		).toEqual([]);
		expect(
			(await feed.list(actor, {}, now)).rows.some((row) => row.id === noticeId),
		).toBe(true);
		await db.customerScheduleReminderNotice.update({
			where: { id: noticeId },
			data: { desktopDeliveredAt: null },
		});
		const bulkIds = Array.from(
			{ length: 205 },
			(_, index) => `desktop-${id}-${String(index).padStart(3, "0")}`,
		);
		await db.customerScheduleReminderNotice.createMany({
			data: bulkIds.map((bulkId, index) => ({
				id: bulkId,
				scheduleId: id,
				scheduleVersion: 1,
				recipientId: actor,
				occurrenceStartsAt: new Date(
					new Date("2030-01-01T10:00:00Z").getTime() + (index + 1) * 60000,
				),
				reminderAt: createdAt,
				createdAt,
			})),
		});
		const firstDesktopPage = await feed.desktop(actor, desktopWindow, now);
		expect(firstDesktopPage.page?.items).toHaveLength(200);
		expect(firstDesktopPage.page?.hasMore).toBe(true);
		if (!firstDesktopPage.page?.nextAfterId)
			throw new Error("Desktop page cursor missing");
		const secondDesktopPage = await feed.desktop(
			actor,
			{
				startedAt: desktopWindow.startedAt,
				after: firstDesktopPage.page.nextAfter,
				afterId: firstDesktopPage.page.nextAfterId,
			},
			now,
		);
		expect(secondDesktopPage.page?.items).toHaveLength(6);
		expect(secondDesktopPage.page?.hasMore).toBe(false);
		const deliveredIds = [
			...firstDesktopPage.page.items,
			...(secondDesktopPage.page?.items ?? []),
		].map((row) => row.id);
		expect(new Set(deliveredIds).size).toBe(206);
		expect(new Set(deliveredIds)).toEqual(new Set([noticeId, ...bulkIds]));
		await db.customerScheduleReminderNotice.updateMany({
			where: { id: { in: bulkIds } },
			data: { readAt: now },
		});
		const read = await feed.markRead(actor, { id: noticeId }, now);
		expect(await feed.markRead(actor, { id: noticeId }, now)).toEqual(read);
		expect((await feed.list(actor, {}, now)).rows).toEqual([]);
		expect((await feed.desktop(actor, desktopWindow, now)).page?.items).toEqual(
			[],
		);
		await db.customerScheduleReminderNotice.update({
			where: { id: noticeId },
			data: { readAt: null },
		});
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "create", scope: "own" },
					{ resource: "followup", action: "update", scope: "own" },
					{ resource: "followup", action: "delete", scope: "own" },
				],
			},
		});
		const service = new CustomerSchedulesService(db);
		await db.customerDocument.create({
			data: {
				id: documentId,
				companyId: actor,
				name: "schedule-attachment.txt",
				contentType: "text/plain",
				byteSize: 4n,
				sha256: "a".repeat(64),
				storageKey: `schedule-test/${documentId}`,
				uploadedById: actor,
				status: "READY",
			},
		});
		await db.customerScheduleAttachment.create({
			data: { scheduleId: id, documentId, companyId: actor },
		});
		const edit = {
			companyId: actor,
			scheduleId: id,
			version: 1,
			title: "Changed reminder schedule",
			description: null,
			startsAt: "2030-01-01T10:00:00.000Z",
			endsAt: "2030-01-01T11:00:00.000Z",
			isAllDay: false,
			timezone: "UTC",
			participantIds: [actor],
		};
		const {
			scheduleId: unusedScheduleId,
			version: unusedVersion,
			...createFields
		} = edit;
		void unusedScheduleId;
		void unusedVersion;
		const createInput = {
			...createFields,
			requestId: createRequestIds[0],
			documentIds: [documentId],
		};
		const createdAttachmentSchedule = await service.create(actor, createInput);
		expect(await service.create(actor, createInput)).toEqual(
			createdAttachmentSchedule,
		);
		expect(
			await db.customerSchedule.count({
				where: { createdById: actor, requestId: createInput.requestId },
			}),
		).toBe(1);
		expect(
			await db.customerScheduleAttachment.count({
				where: { scheduleId: createdAttachmentSchedule.id, documentId },
			}),
		).toBe(1);
		await expect(
			service.create(actor, { ...createInput, documentIds: [] }),
		).rejects.toThrow("内容不同");
		const emptyCreate = { ...createFields, requestId: createRequestIds[1] };
		expect(
			await service.create(actor, { ...emptyCreate, documentIds: [] }),
		).toEqual(await service.create(actor, emptyCreate));
		await expect(
			new CustomerSchedulesService(auditFailureDb).create(actor, {
				...createInput,
				requestId: createRequestIds[2],
			}),
		).rejects.toThrow("Injected reminder audit failure");
		expect(
			await db.customerSchedule.count({
				where: { createdById: actor, requestId: createRequestIds[2] },
			}),
		).toBe(0);
		const attachmentAuditCount = await db.accessAudit.count({
			where: { targetId: id },
		});
		await expect(
			new CustomerSchedulesService(auditFailureDb).update(actor, {
				...edit,
				documentIds: [],
			}),
		).rejects.toThrow("Injected reminder audit failure");
		expect(
			await db.customerScheduleAttachment.count({ where: { scheduleId: id } }),
		).toBe(1);
		expect(
			(await db.customerSchedule.findUniqueOrThrow({ where: { id } })).version,
		).toBe(1);
		expect(await db.accessAudit.count({ where: { targetId: id } })).toBe(
			attachmentAuditCount,
		);
		await expect(
			db.$transaction(async (tx) => {
				await tx.customerScheduleAttachment.deleteMany({
					where: { scheduleId: id },
				});
				await tx.customerScheduleAttachment.create({
					data: { scheduleId: id, documentId, companyId: randomUUID() },
				});
			}),
		).rejects.toThrow("ForeignKeyConstraintViolation");
		await expect(
			db.$transaction(async (tx) => {
				await tx.customerScheduleAttachment.deleteMany({
					where: { scheduleId: id },
				});
				await tx.customerDocument.update({
					where: { id: documentId },
					data: { companyId: null },
				});
				await tx.customerScheduleAttachment.create({
					data: { scheduleId: id, documentId, companyId: actor },
				});
			}),
		).rejects.toThrow("ForeignKeyConstraintViolation");
		expect(
			(
				await db.customerDocument.findUniqueOrThrow({
					where: { id: documentId },
				})
			).companyId,
		).toBe(actor);
		expect(
			await db.customerScheduleAttachment.count({ where: { scheduleId: id } }),
		).toBe(1);
		for (const status of ["PENDING", "DELETING"] as const) {
			await db.customerDocument.update({
				where: { id: documentId },
				data: { status },
			});
			await expect(
				service.update(actor, { ...edit, documentIds: [documentId] }),
			).rejects.toThrow("附件不存在");
			expect(
				(await service.detail(actor, { companyId: actor, scheduleId: id }))
					.attachments,
			).toEqual([]);
			expect(
				(await db.customerSchedule.findUniqueOrThrow({ where: { id } }))
					.version,
			).toBe(1);
		}
		await db.customerDocument.update({
			where: { id: documentId },
			data: { status: "DELETED", deletedAt: new Date() },
		});
		await expect(
			service.update(actor, { ...edit, documentIds: [documentId] }),
		).rejects.toThrow("附件不存在");
		await db.customerDocument.update({
			where: { id: documentId },
			data: { status: "READY", deletedAt: null },
		});
		await service.update(actor, edit);
		expect(
			(await service.detail(actor, { companyId: actor, scheduleId: id }))
				.attachments,
		).toEqual([
			{
				id: documentId,
				name: "schedule-attachment.txt",
				contentType: "text/plain",
				byteSize: "4",
				version: 1,
			},
		]);
		await expect(
			service.update(actor, {
				...edit,
				version: 2,
				documentIds: [randomUUID()],
			}),
		).rejects.toThrow("附件不存在");
		expect(
			await db.customerScheduleAttachment.count({ where: { scheduleId: id } }),
		).toBe(1);
		expect((await feed.desktop(actor, desktopWindow, now)).page?.items).toEqual(
			[],
		);
		expect((await feed.list(actor, {}, now)).rows).toEqual([]);
		await expect(feed.markRead(actor, { id: noticeId }, now)).rejects.toThrow(
			"已失效",
		);
		expect(
			(
				await db.customerScheduleReminderNotice.findFirstOrThrow({
					where: { scheduleId: id },
				})
			).canceledAt,
		).not.toBeNull();
		expect(
			(await db.customerSchedule.findUniqueOrThrow({ where: { id } }))
				.remindersCheckedAt,
		).toBeNull();
		await db.customerSchedule.update({
			where: { id },
			data: { remindersCheckedAt: from },
		});
		expect((await generation.generate(id, now)).created).toBe(1);
		await service.update(actor, { ...edit, version: 2, documentIds: [] });
		expect(
			(await service.detail(actor, { companyId: actor, scheduleId: id }))
				.attachments,
		).toEqual([]);
		await service.cancel(actor, {
			companyId: actor,
			scheduleId: id,
			version: 3,
		});
		expect(
			await db.customerScheduleReminderNotice.count({
				where: { scheduleId: id, canceledAt: null },
			}),
		).toBe(0);
		expect(
			(await generation.generate(id, new Date("2030-01-02T09:46:00Z"))).created,
		).toBe(0);
		await db.customerSchedule.update({
			where: { id },
			data: { canceledAt: null, remindersCheckedAt: from },
		});
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		const editorAuditCount = await db.accessAudit.count({
			where: {
				actorId: actor,
				action: "customer_schedule.editor_preferences_saved",
			},
		});
		await expect(editor.preferences(actor)).rejects.toThrow();
		await expect(
			editor.save(actor, { defaultFullEditor: true, version: 2 }),
		).rejects.toThrow();
		expect(
			(
				await db.customerScheduleEditorPreference.findUniqueOrThrow({
					where: { userId: actor },
				})
			).version,
		).toBe(2);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					action: "customer_schedule.editor_preferences_saved",
				},
			}),
		).toBe(editorAuditCount);
		await expect(feed.preferences(actor)).rejects.toThrow();
		await expect(feed.desktop(actor, desktopWindow, now)).rejects.toThrow();
		await expect(
			feed.savePreferences(actor, { desktopEnabled: true, version: 2 }),
		).rejects.toThrow();
		await expect(feed.list(actor, {}, now)).rejects.toThrow();
		expect((await generation.generate(id, now)).created).toBe(0);
		expect(
			await db.customerScheduleReminderNotice.count({
				where: { scheduleId: id, canceledAt: null },
			}),
		).toBe(0);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants ?? Prisma.JsonNull },
		});
		const old = new Date("2029-12-29T09:44:00Z");
		await db.customerSchedule.update({
			where: { id },
			data: {
				remindersCheckedAt: old,
				recurrence: { unit: "DAY", interval: 1, until: null },
			},
		});
		const restart = new CustomerScheduleReminderGenerationService(db);
		expect((await restart.generate(id, now)).checkedAt).toEqual(
			new Date("2029-12-30T09:44:00Z"),
		);
		expect((await restart.generate(id, now)).checkedAt).toEqual(
			new Date("2029-12-31T09:44:00Z"),
		);
	} finally {
		await db.accessAudit.deleteMany({
			where: {
				actorId: actor,
				action: "customer_schedule.desktop_delivery_acknowledged",
			},
		});
		await db.customerScheduleEditorPreference.deleteMany({
			where: { userId: actor },
		});
		await db.accessAudit.deleteMany({
			where: {
				actorId: actor,
				action: "customer_schedule.editor_preferences_saved",
			},
		});
		const createdSchedules = await db.customerSchedule.findMany({
			where: { createdById: actor, requestId: { in: [...createRequestIds] } },
			select: { id: true },
		});
		await db.customerSchedule.deleteMany({
			where: { id: { in: createdSchedules.map((row) => row.id) } },
		});
		await db.accessAudit.deleteMany({
			where: { targetId: { in: createdSchedules.map((row) => row.id) } },
		});
		await db.customerDocument.deleteMany({ where: { id: documentId } });
		await db.customerScheduleNotificationPreference.deleteMany({
			where: { userId: actor },
		});
		await db.accessAudit.deleteMany({
			where: {
				actorId: actor,
				action: "customer_schedule.notification_preferences_saved",
			},
		});
		await db.customerSchedule.deleteMany({ where: { id } });
		await db.accessAudit.deleteMany({ where: { targetId: id } });
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants ?? Prisma.JsonNull },
		});
	}
	expect(
		await db.customerScheduleReminderNotice.count({
			where: { scheduleId: id },
		}),
	).toBe(0);
}
