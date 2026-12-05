import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { type Db, db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { HttpException } from "@nestjs/common";
import { AccessService } from "../../src/access/access.service";
import { CustomerSchedulesService } from "../../src/companies/customer-schedules.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./owned-mail-database";

async function expectScheduleHttpError(
	operation: Promise<unknown>,
	status: number,
) {
	const error = await operation.then(
		() => null,
		(reason: unknown) => reason,
	);
	if (!(error instanceof HttpException))
		throw error ?? new Error("Expected schedule HTTP error");
	expect(error.getStatus()).toBe(status);
}

export async function verifyCustomerSchedulesPersistence(actor: string) {
	const database = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const prefix = randomUUID();
	const now = Date.now();
	const ids = [
		"ongoing",
		"future",
		"foreign",
		"cancelled",
		"past",
		"unlinked",
	].map((value) => `${prefix}-${value}`);
	const service = new CustomerSchedulesService(db);
	const nativeIds = [`${prefix}-native`, `${prefix}-invalid`];
	const createRequestId = randomUUID();
	const foreignUserId = `${actor}-schedule-owner`;
	const foreignScheduleId = `${prefix}-foreign-native`;
	const shareId = `${prefix}-calendar-share`;
	const participantId = `${actor}-schedule-participant`;
	nativeIds.push(foreignScheduleId);
	const role = await db.accessRole.findUniqueOrThrow({
		where: { id: actor },
		select: { grants: true },
	});
	try {
		const native = await db.customerSchedule.create({
			data: {
				id: nativeIds[0],
				companyId: actor,
				createdById: actor,
				requestId: prefix,
				inputHash: "fixture",
				title: "Native customer schedule",
				startsAt: new Date("2030-01-01T00:00:00Z"),
				endsAt: new Date("2030-01-02T00:00:00Z"),
				timezone: "Asia/Shanghai",
				participants: { create: { userId: actor } },
			},
			include: { participants: true },
		});
		expect(native.version).toBe(1);
		expect(native.isAllDay).toBe(true);
		expect(native.participants.map((row) => row.userId)).toEqual([actor]);
		const creation = {
			companyId: actor,
			requestId: createRequestId,
			title: "Create native schedule",
			description: null,
			startsAt: "2030-01-03T00:00:00.000Z",
			endsAt: "2030-01-04T00:00:00.000Z",
			isAllDay: true,
			timezone: "Asia/Shanghai",
			participantIds: [actor],
		};
		await expectScheduleHttpError(service.create(actor, creation), 403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "create", scope: "own" },
				],
			},
		});
		const created = await service.create(actor, creation);
		nativeIds.push(created.id);
		expect(await service.create(actor, { ...creation, reminders: [] })).toEqual(
			created,
		);
		const detail = await service.detail(actor, {
			companyId: actor,
			scheduleId: created.id,
		});
		expect(detail.title).toBe(creation.title);
		expect(detail.timezone).toBe("Asia/Shanghai");
		expect(detail.recurrence).toBeNull();
		expect(detail.nextOccurrence?.startsAt).toBe(creation.startsAt);
		const recurrence = {
			unit: "WEEK",
			interval: 2,
			until: null,
		} satisfies NonNullable<typeof detail.recurrence>;
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { recurrence },
		});
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: created.id,
				})
			).recurrence,
		).toEqual(recurrence);
		await db.customerSchedule.update({
			where: { id: created.id },
			data: {
				startsAt: new Date("2020-01-03T00:00:00Z"),
				endsAt: new Date("2020-01-04T00:00:00Z"),
			},
		});
		const pastFirstDetail = await service.detail(actor, {
			companyId: actor,
			scheduleId: created.id,
		});
		expect(pastFirstDetail.nextOccurrence?.index).toBeGreaterThan(0);
		const pastFirstList = await service.list(actor, {
			companyId: actor,
			cursor: null,
			pageSize: 10,
		});
		expect(
			pastFirstList.rows.find((row) => row.id === created.id)?.startsAt,
		).toBe(pastFirstDetail.nextOccurrence?.startsAt);
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { recurrence: { ...recurrence, until: "2020-01-03" } },
		});
		const expiredList = await service.list(actor, {
			companyId: actor,
			cursor: null,
			pageSize: 10,
		});
		expect(expiredList.rows.some((row) => row.id === created.id)).toBe(false);
		expect(expiredList.total).toBe(pastFirstList.total - 1);
		const scanIds = Array.from(
			{ length: 101 },
			(_, index) => `${actor}-scan-${String(index).padStart(3, "0")}`,
		);
		nativeIds.push(...scanIds);
		await db.customerSchedule.createMany({
			data: scanIds.map((id, index) => ({
				id,
				companyId: actor,
				createdById: actor,
				requestId: randomUUID(),
				inputHash: "scan-fixture",
				title: id,
				startsAt: new Date(
					index === 100 ? "2020-01-01T00:00:00Z" : "2035-01-01T00:00:00Z",
				),
				endsAt: new Date(
					index === 100 ? "2020-01-02T00:00:00Z" : "2035-01-02T00:00:00Z",
				),
				timezone: "UTC",
				...(index === 100
					? { recurrence: { unit: "DAY", interval: 1, until: null } }
					: {}),
			})),
		});
		const scannedList = await service.list(actor, {
			companyId: actor,
			cursor: null,
			pageSize: 1,
		});
		expect(scannedList.rows[0]?.id).toBe(scanIds[100]);
		expect(scannedList.total).toBe(expiredList.total + 101);
		await db.customerSchedule.deleteMany({ where: { id: { in: scanIds } } });
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { recurrence },
		});
		expect(
			new Date(pastFirstDetail.nextOccurrence?.endsAt ?? 0).getTime(),
		).toBeGreaterThan(Date.now());
		await db.customerSchedule.update({
			where: { id: created.id },
			data: {
				startsAt: new Date(creation.startsAt),
				endsAt: new Date(creation.endsAt),
			},
		});
		const occurrenceInput = {
			companyId: actor,
			scheduleId: created.id,
			from: "2030-01-01T00:00:00Z",
			to: "2030-02-01T00:00:00Z",
			pageSize: 2,
			cursor: null,
		};
		const firstOccurrences = await service.occurrences(actor, occurrenceInput);
		expect(firstOccurrences.items.map((row) => row.startsAt)).toEqual([
			"2030-01-03T00:00:00.000Z",
			"2030-01-17T00:00:00.000Z",
		]);
		expect(firstOccurrences.nextCursor).toBe(1);
		const nextOccurrences = await service.occurrences(actor, {
			...occurrenceInput,
			cursor: firstOccurrences.nextCursor,
			expectedVersion: firstOccurrences.version,
		});
		expect(nextOccurrences.items.map((row) => row.index)).toEqual([2]);
		expect(nextOccurrences.nextCursor).toBeNull();
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { version: { increment: 1 } },
		});
		await expectScheduleHttpError(
			service.occurrences(actor, {
				...occurrenceInput,
				cursor: firstOccurrences.nextCursor,
				expectedVersion: firstOccurrences.version,
			}),
			409,
		);
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { version: created.version },
		});
		await expectScheduleHttpError(
			service.occurrences(actor, { ...occurrenceInput, companyId: "missing" }),
			404,
		);
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { recurrence: Prisma.DbNull },
		});
		expect(
			(await service.occurrences(actor, occurrenceInput)).items.map(
				(row) => row.index,
			),
		).toEqual([0]);
		expect(detail.canCancel).toBe(false);
		expect(detail.canEdit).toBe(false);
		expect(detail.participants.map((row) => row.id)).toEqual([actor]);
		expect(detail).not.toHaveProperty("inputHash");
		await expectScheduleHttpError(
			service.detail(actor, { companyId: "missing", scheduleId: created.id }),
			404,
		);
		expect(await service.create(actor, creation)).toEqual(created);
		const recurringCreation = {
			...creation,
			requestId: randomUUID(),
			recurrence,
		};
		const recurringCreated = await service.create(actor, recurringCreation);
		nativeIds.push(recurringCreated.id);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: recurringCreated.id,
				})
			).recurrence,
		).toEqual(recurrence);
		expect(await service.create(actor, recurringCreation)).toEqual(
			recurringCreated,
		);
		await expectScheduleHttpError(
			service.create(actor, {
				...recurringCreation,
				recurrence: { ...recurrence, interval: 3 },
			}),
			409,
		);
		await db.customerSchedule.delete({ where: { id: recurringCreated.id } });
		const failedRequestId = randomUUID();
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
													throw new Error("Injected schedule audit failure");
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
		await expect(
			new CustomerSchedulesService(auditFailureDb).create(actor, {
				...creation,
				requestId: failedRequestId,
			}),
		).rejects.toThrow("Injected schedule audit failure");
		expect(
			await db.customerSchedule.count({
				where: { createdById: actor, requestId: failedRequestId },
			}),
		).toBe(0);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					action: "customer_schedule.create",
					targetId: created.id,
				},
			}),
		).toBe(1);
		expect(
			await db.customerSchedule.count({
				where: { createdById: actor, requestId: createRequestId },
			}),
		).toBe(1);
		await expectScheduleHttpError(
			service.create(actor, { ...creation, title: "Changed request" }),
			409,
		);
		await expectScheduleHttpError(
			service.create(actor, {
				...creation,
				requestId: randomUUID(),
				participantIds: [actor, `${actor}-other`],
			}),
			403,
		);
		await expect(
			service.create(actor, {
				...creation,
				requestId: randomUUID(),
				timezone: "Invalid/timezone",
			}),
		).rejects.toThrow();
		const policy = await new AccessService(db).requestContext(
			actor,
			"companies.createSchedule",
			true,
		);
		expect(policy?.resource).toBe("followup");
		expect(policy?.action).toBe("create");
		await expectScheduleHttpError(
			service.participantOptions(actor, {
				companyId: actor,
				search: "",
				cursor: null,
			}),
			403,
		);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "create", scope: "own" },
					{ resource: "followup", action: "assign", scope: "all" },
				],
			},
		});
		const options = await service.participantOptions(actor, {
			companyId: actor,
			search: actor,
			cursor: null,
		});
		expect(options.rows.some((row) => row.id === actor)).toBe(true);
		await db.user.create({
			data: {
				id: participantId,
				name: participantId,
				email: `${participantId}@example.invalid`,
			},
		});
		await db.member.create({
			data: {
				id: participantId,
				userId: participantId,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessRole.create({
			data: {
				id: participantId,
				name: participantId,
				grants: [{ resource: "company", action: "read", scope: "own" }],
			},
		});
		await db.accessMember.create({
			data: { userId: participantId, roleIds: [participantId] },
		});
		const participantOptions = () =>
			service.participantOptions(actor, {
				companyId: actor,
				search: participantId,
				cursor: null,
			});
		expect((await participantOptions()).rows).toEqual([]);
		await expectScheduleHttpError(
			service.create(actor, {
				...creation,
				requestId: randomUUID(),
				participantIds: [actor, participantId],
			}),
			404,
		);
		await db.accessRole.update({
			where: { id: participantId },
			data: { grants: [{ resource: "company", action: "read", scope: "all" }] },
		});
		expect((await participantOptions()).rows.map((row) => row.id)).toEqual([
			participantId,
		]);
		const assigned = await service.create(actor, {
			...creation,
			requestId: randomUUID(),
			participantIds: [actor, participantId],
		});
		nativeIds.push(assigned.id);
		expect(
			await db.customerScheduleParticipant.count({
				where: { scheduleId: assigned.id },
			}),
		).toBe(2);
		const { requestId: assignedReceipt, ...assignedFields } = creation;
		void assignedReceipt;
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "update", scope: "own" },
				],
			},
		});
		const removal = {
			...assignedFields,
			scheduleId: assigned.id,
			version: assigned.version,
			participantIds: [actor],
		};
		await expectScheduleHttpError(service.update(actor, removal), 403);
		expect(
			await db.customerScheduleParticipant.count({
				where: { scheduleId: assigned.id },
			}),
		).toBe(2);
		const retained = await service.update(actor, {
			...removal,
			title: "Edit with existing participants",
			participantIds: [actor, participantId],
		});
		expect(retained.version).toBe(2);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "update", scope: "own" },
					{ resource: "followup", action: "assign", scope: "all" },
				],
			},
		});
		expect((await participantOptions()).rows.map((row) => row.id)).toEqual([
			participantId,
		]);
		const removed = await service.update(actor, {
			...removal,
			version: retained.version,
		});
		expect(removed.version).toBe(3);
		expect(
			await db.customerScheduleParticipant.count({
				where: { scheduleId: assigned.id },
			}),
		).toBe(1);
		const addition = {
			...removal,
			version: removed.version,
			participantIds: [actor, participantId],
		};
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "update", scope: "own" },
				],
			},
		});
		await expectScheduleHttpError(service.update(actor, addition), 403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "update", scope: "own" },
					{ resource: "followup", action: "assign", scope: "all" },
				],
			},
		});
		await db.user.update({
			where: { id: participantId },
			data: { disabledAt: new Date() },
		});
		await expectScheduleHttpError(service.update(actor, addition), 403);
		await db.user.update({
			where: { id: participantId },
			data: { disabledAt: null },
		});
		const added = await service.update(actor, addition);
		expect(added.version).toBe(4);
		await db.accessRole.update({
			where: { id: participantId },
			data: { grants: [] },
		});
		await expectScheduleHttpError(
			service.update(actor, {
				...addition,
				version: added.version,
				title: "Cannot retain revoked participant",
			}),
			403,
		);
		const rejectedState = await db.customerSchedule.findUniqueOrThrow({
			where: { id: assigned.id },
			select: {
				title: true,
				version: true,
				participants: { select: { userId: true } },
			},
		});
		expect(rejectedState.title).toBe(addition.title);
		expect(rejectedState.version).toBe(added.version);
		expect(rejectedState.participants).toHaveLength(2);
		await db.accessRole.update({
			where: { id: participantId },
			data: { grants: [{ resource: "company", action: "read", scope: "all" }] },
		});
		await db.customerSchedule.delete({ where: { id: assigned.id } });
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "create", scope: "own" },
					{ resource: "followup", action: "assign", scope: "all" },
				],
			},
		});
		await db.user.update({
			where: { id: participantId },
			data: { disabledAt: new Date() },
		});
		expect((await participantOptions()).rows).toEqual([]);
		await expectScheduleHttpError(
			service.create(actor, {
				...creation,
				requestId: randomUUID(),
				participantIds: [actor, participantId],
			}),
			403,
		);
		await db.user.update({
			where: { id: participantId },
			data: { disabledAt: null },
		});
		await db.accessRole.update({
			where: { id: participantId },
			data: { grants: [] },
		});
		expect((await participantOptions()).rows).toEqual([]);
		await expectScheduleHttpError(
			service.create(actor, {
				...creation,
				requestId: randomUUID(),
				participantIds: [actor, participantId],
			}),
			403,
		);
		await expectScheduleHttpError(
			service.participantOptions(actor, {
				companyId: "missing",
				search: "",
				cursor: null,
			}),
			404,
		);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants === null ? Prisma.JsonNull : role.grants },
		});
		await db.calendarEvent.createMany({
			data: ids.map((id, index) => ({
				id,
				iCalUid: id,
				originalStartTime: new Date(now),
				companyId: index === 5 ? null : actor,
				title: id,
				startsAt: new Date(
					now + (index === 0 || index === 4 ? -3600000 : 3600000),
				),
				endsAt: new Date(now + (index === 4 ? -60000 : 7200000)),
				status:
					index === 3 ? "cancelled" : index === 1 ? "tentative" : "confirmed",
				syncedByUserId: index === 2 ? `${actor}-other` : actor,
			})),
		});
		const first = await service.list(actor, {
			companyId: actor,
			cursor: null,
			pageSize: 1,
		});
		expect(first.total).toBe(4);
		expect(first.rows.map((row) => row.id)).toEqual([`${prefix}-ongoing`]);
		const second = await service.list(actor, {
			companyId: actor,
			cursor: first.nextCursor,
			pageSize: 1,
		});
		expect(second.rows.map((row) => row.id)).toEqual([`${prefix}-future`]);
		await db.calendarEventSync.create({
			data: { eventId: `${prefix}-foreign`, userId: actor },
		});
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 5,
				})
			).total,
		).toBe(5);
		await db.calendarEventSync.deleteMany({
			where: { eventId: `${prefix}-foreign`, userId: actor },
		});
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 5,
				})
			).total,
		).toBe(4);
		await db.customerSchedule.update({
			where: { id: native.id },
			data: {
				isAllDay: false,
				startsAt: new Date(now + 3600000),
				endsAt: new Date(now + 7200000),
			},
		});
		let cursor: Awaited<
			ReturnType<CustomerSchedulesService["list"]>
		>["nextCursor"] = null;
		const traversed: string[] = [];
		for (let page = 0; page < 10; page++) {
			const batch = await service.list(actor, {
				companyId: actor,
				cursor,
				pageSize: 1,
			});
			traversed.push(...batch.rows.map((row) => `${row.source}:${row.id}`));
			cursor = batch.nextCursor;
			if (!cursor) break;
		}
		expect(traversed).toEqual([
			`SYNCED:${prefix}-ongoing`,
			`NATIVE:${native.id}`,
			`SYNCED:${prefix}-future`,
			`NATIVE:${created.id}`,
		]);
		await db.user.create({
			data: {
				id: foreignUserId,
				name: "Other schedule owner",
				email: `${foreignUserId}@example.invalid`,
			},
		});
		await db.customerSchedule.create({
			data: {
				id: foreignScheduleId,
				companyId: actor,
				createdById: foreignUserId,
				requestId: randomUUID(),
				inputHash: "fixture",
				title: "Private foreign native schedule",
				startsAt: new Date("2030-01-05T00:00:00Z"),
				endsAt: new Date("2030-01-06T00:00:00Z"),
				timezone: "UTC",
			},
		});
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 10,
				})
			).total,
		).toBe(4);
		await db.customerScheduleParticipant.create({
			data: { scheduleId: foreignScheduleId, userId: actor },
		});
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: foreignScheduleId,
				})
			).id,
		).toBe(foreignScheduleId);
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 10,
				})
			).total,
		).toBe(5);
		await db.customerScheduleParticipant.deleteMany({
			where: { scheduleId: foreignScheduleId, userId: actor },
		});
		await expectScheduleHttpError(
			service.detail(actor, {
				companyId: actor,
				scheduleId: foreignScheduleId,
			}),
			404,
		);
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 10,
				})
			).total,
		).toBe(4);
		await db.customerResourceShare.create({
			data: {
				id: shareId,
				companyId: actor,
				recipientId: actor,
				grantedById: actor,
				kind: "CALENDAR",
			},
		});
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 10,
				})
			).total,
		).toBe(6);
		await db.customerResourceShare.delete({ where: { id: shareId } });
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 10,
				})
			).total,
		).toBe(4);
		const cancellation = {
			companyId: actor,
			scheduleId: created.id,
			version: created.version,
		};
		const { requestId: ignoredRequestId, ...editableFields } = creation;
		void ignoredRequestId;
		const edit = {
			...editableFields,
			scheduleId: created.id,
			version: created.version,
			title: "Edited native schedule",
		};
		await expectScheduleHttpError(service.update(actor, edit), 403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "update", scope: "own" },
				],
			},
		});
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: created.id,
				})
			).canEdit,
		).toBe(true);
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { recurrence: { unit: "DAY", interval: 1, until: "2030-01-04" } },
		});
		await expectScheduleHttpError(
			service.update(actor, {
				...edit,
				startsAt: "2030-01-05T00:00:00Z",
				endsAt: "2030-01-06T00:00:00Z",
			}),
			400,
		);
		const unchangedRecurring = await service.detail(actor, {
			companyId: actor,
			scheduleId: created.id,
		});
		expect(unchangedRecurring.startsAt).toBe(creation.startsAt);
		expect(unchangedRecurring.version).toBe(created.version);
		expect(unchangedRecurring.recurrence?.until).toBe("2030-01-04");
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { recurrence: Prisma.DbNull },
		});
		await expectScheduleHttpError(
			service.update(actor, { ...edit, version: 99 }),
			409,
		);
		const ruleFixture = await db.customerSchedule.create({
			data: {
				companyId: actor,
				createdById: actor,
				requestId: randomUUID(),
				inputHash: "rule-update-fixture",
				title: creation.title,
				startsAt: new Date(creation.startsAt),
				endsAt: new Date(creation.endsAt),
				timezone: creation.timezone,
				recurrence: { unit: "DAY", interval: 1, until: null },
				participants: { create: { userId: actor } },
			},
		});
		nativeIds.push(ruleFixture.id);
		const ruleEdit = {
			...edit,
			scheduleId: ruleFixture.id,
			version: 1,
			recurrence,
			reminders: [{ kind: "ALL_DAY" as const, daysBefore: 1, time: "09:00" }],
		};
		await expect(
			new CustomerSchedulesService(auditFailureDb).update(actor, ruleEdit),
		).rejects.toThrow("Injected schedule audit failure");
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: ruleFixture.id,
				})
			).recurrence?.unit,
		).toBe("DAY");
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: ruleFixture.id,
				})
			).reminders,
		).toEqual([]);
		const ruleUpdated = await service.update(actor, ruleEdit);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: ruleFixture.id,
				})
			).recurrence,
		).toEqual(recurrence);
		const ruleRetained = await service.update(actor, {
			...edit,
			scheduleId: ruleFixture.id,
			version: ruleUpdated.version,
			title: "Retain existing rule",
		});
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: ruleFixture.id,
				})
			).reminders,
		).toEqual(ruleEdit.reminders);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: ruleFixture.id,
				})
			).recurrence,
		).toEqual(recurrence);
		const recurrenceRemoval = {
			...edit,
			scheduleId: ruleFixture.id,
			version: ruleRetained.version,
			recurrence: null,
			reminders: [],
		};
		const ruleRemoved = await service.update(actor, recurrenceRemoval);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: ruleFixture.id,
				})
			).recurrence,
		).toBeNull();
		expect(await service.update(actor, recurrenceRemoval)).toEqual(ruleRemoved);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: ruleFixture.id,
				})
			).reminders,
		).toEqual([]);
		await db.customerSchedule.delete({ where: { id: ruleFixture.id } });
		await expect(
			new CustomerSchedulesService(auditFailureDb).update(actor, edit),
		).rejects.toThrow("Injected schedule audit failure");
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: created.id,
				})
			).title,
		).toBe(creation.title);
		const updated = await service.update(actor, edit);
		expect(updated.version).toBe(created.version + 1);
		expect(await service.update(actor, edit)).toEqual(updated);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					action: "customer_schedule.update",
					targetId: created.id,
				},
			}),
		).toBe(1);
		await expectScheduleHttpError(
			service.update(actor, { ...edit, title: "Another stale edit" }),
			409,
		);
		created.version = updated.version;
		cancellation.version = updated.version;
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants === null ? Prisma.JsonNull : role.grants },
		});
		await expectScheduleHttpError(service.cancel(actor, cancellation), 403);
		await db.accessRole.update({
			where: { id: actor },
			data: {
				grants: [
					{ resource: "company", action: "read", scope: "own" },
					{ resource: "followup", action: "delete", scope: "own" },
				],
			},
		});
		await expectScheduleHttpError(
			service.cancel(actor, { ...cancellation, version: 20 }),
			409,
		);
		await expectScheduleHttpError(
			service.cancel(actor, { ...cancellation, scheduleId: foreignScheduleId }),
			404,
		);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: created.id,
				})
			).canCancel,
		).toBe(true);
		await expect(
			new CustomerSchedulesService(auditFailureDb).cancel(actor, cancellation),
		).rejects.toThrow("Injected schedule audit failure");
		const preserved = await db.customerSchedule.findUniqueOrThrow({
			where: { id: created.id },
			select: { version: true, canceledAt: true },
		});
		expect(preserved).toEqual({ version: created.version, canceledAt: null });
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					action: "customer_schedule.cancel",
					targetId: created.id,
				},
			}),
		).toBe(0);
		await db.customerSchedule.update({
			where: { id: created.id },
			data: { recurrence },
		});
		const canceled = await service.cancel(actor, cancellation);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: created.id,
				})
			).nextOccurrence,
		).toBeNull();
		const cancellationAudit = await db.accessAudit.findFirstOrThrow({
			where: {
				actorId: actor,
				action: "customer_schedule.cancel",
				targetId: created.id,
			},
		});
		expect(cancellationAudit.before).toMatchObject({ recurrence });
		expect(cancellationAudit.after).toMatchObject({ cancelScope: "SERIES" });
		expect((await service.occurrences(actor, occurrenceInput)).items).toEqual(
			[],
		);
		await expectScheduleHttpError(
			service.occurrences(actor, {
				...occurrenceInput,
				cursor: 0,
				expectedVersion: canceled.version - 1,
			}),
			409,
		);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: created.id,
				})
			).canCancel,
		).toBe(false);
		expect(canceled.version).toBe(created.version + 1);
		expect(await service.cancel(actor, cancellation)).toEqual(canceled);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					action: "customer_schedule.cancel",
					targetId: created.id,
				},
			}),
		).toBe(1);
		expect(
			(
				await service.detail(actor, {
					companyId: actor,
					scheduleId: created.id,
				})
			).canceledAt,
		).toBe(canceled.canceledAt);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants === null ? Prisma.JsonNull : role.grants },
		});
		await expectScheduleHttpError(service.cancel(actor, cancellation), 403);
		expect(
			(
				await service.list(actor, {
					companyId: actor,
					cursor: null,
					pageSize: 10,
				})
			).total,
		).toBe(3);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		await expectScheduleHttpError(
			service.occurrences(actor, {
				...occurrenceInput,
				cursor: 0,
				expectedVersion: canceled.version,
			}),
			403,
		);
		await expect(
			service.list(actor, { companyId: actor, cursor: null, pageSize: 5 }),
		).rejects.toThrow();
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants === null ? Prisma.JsonNull : role.grants },
		});
		await expect(
			service.list(actor, {
				companyId: `${actor}-missing`,
				cursor: null,
				pageSize: 5,
			}),
		).rejects.toThrow();
	} finally {
		await db.customerResourceShare.deleteMany({ where: { id: shareId } });
		await db.customerSchedule.deleteMany({
			where: {
				OR: [
					{ id: { in: nativeIds } },
					{ createdById: actor, requestId: createRequestId },
				],
			},
		});
		await db.user.deleteMany({ where: { id: foreignUserId } });
		await db.accessMember.deleteMany({ where: { userId: participantId } });
		await db.member.deleteMany({ where: { id: participantId } });
		await db.user.deleteMany({ where: { id: participantId } });
		await db.accessRole.deleteMany({ where: { id: participantId } });
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: role.grants === null ? Prisma.JsonNull : role.grants },
		});
		await db.calendarEventSync.deleteMany({ where: { eventId: { in: ids } } });
		await db.calendarEvent.deleteMany({ where: { id: { in: ids } } });
	}
	expect(await db.calendarEvent.count({ where: { id: { in: ids } } })).toBe(0);
	expect(await db.user.count({ where: { id: participantId } })).toBe(0);
	expect(await db.member.count({ where: { id: participantId } })).toBe(0);
	expect(
		await db.accessMember.count({ where: { userId: participantId } }),
	).toBe(0);
	expect(await db.accessRole.count({ where: { id: participantId } })).toBe(0);
	expect(
		await db.customerScheduleParticipant.count({
			where: { scheduleId: { in: nativeIds } },
		}),
	).toBe(0);
	expect(
		await db.customerSchedule.count({ where: { id: { in: nativeIds } } }),
	).toBe(0);
}
