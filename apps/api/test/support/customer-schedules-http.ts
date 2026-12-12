import { expect } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import { z } from "zod";
import { CompaniesRouter } from "../../src/companies/companies.router";
import { CompaniesService } from "../../src/companies/companies.service";
import { CustomerAnalysisService } from "../../src/companies/customer-analysis.service";
import { CustomerBulkFieldsService } from "../../src/companies/customer-bulk-fields.service";
import { CustomerBulkFollowUpService } from "../../src/companies/customer-bulk-follow-up.service";
import { CustomerCommunicationAnalyticsService } from "../../src/companies/customer-communication-analytics.service";
import { CustomerDocumentsService } from "../../src/companies/customer-documents.service";
import { CustomerDuplicateSearchService } from "../../src/companies/customer-duplicate-search.service";
import { CustomerDuplicateSearchPreferencesService } from "../../src/companies/customer-duplicate-search-preferences.service";
import { CustomerExportService } from "../../src/companies/customer-export.service";
import { CustomerFollowingMembersService } from "../../src/companies/customer-following-members.service";
import { CustomerFollowsService } from "../../src/companies/customer-follows.service";
import { CustomerHistoryService } from "../../src/companies/customer-history.service";
import { CustomerListPreferencesService } from "../../src/companies/customer-list-preferences.service";
import { CustomerMonitorService } from "../../src/companies/customer-monitor.service";
import { CustomerPoolTransitionsService } from "../../src/companies/customer-pool-transitions.service";
import { CustomerSalesAnalyticsService } from "../../src/companies/customer-sales-analytics.service";
import { CustomerScheduleEditorPreferencesService } from "../../src/companies/customer-schedule-editor-preferences.service";
import { CustomerScheduleNoticesService } from "../../src/companies/customer-schedule-notices.service";
import { CustomerSchedulesService } from "../../src/companies/customer-schedules.service";
import { CustomerSegmentsService } from "../../src/companies/customer-segments.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./owned-mail-database";

export const customerScheduleHttpProviders = [
	CompaniesRouter,
	CustomerSchedulesService,
	CustomerScheduleNoticesService,
	CustomerScheduleEditorPreferencesService,
	...[
		CompaniesService,
		CustomerAnalysisService,
		CustomerFollowsService,
		CustomerFollowingMembersService,
		CustomerSegmentsService,
		CustomerMonitorService,
		CustomerExportService,
		CustomerBulkFieldsService,
		CustomerBulkFollowUpService,
		CustomerPoolTransitionsService,
		CustomerDocumentsService,
		CustomerDuplicateSearchPreferencesService,
		CustomerListPreferencesService,
		CustomerDuplicateSearchService,
		CustomerHistoryService,
		CustomerSalesAnalyticsService,
		CustomerCommunicationAnalyticsService,
	].map((provide) => ({ provide, useValue: {} })),
];

export async function verifyAuthenticatedCustomerSchedules(
	base: string,
	cookie: string,
	actor: string,
) {
	new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const original = await db.accessRole.findUniqueOrThrow({
		where: { id: actor },
		select: { grants: true },
	});
	const requestId = randomUUID();
	const scheduleIds: string[] = [];
	const noticeIds = [randomUUID(), randomUUID(), randomUUID()] as const;
	const rpc = async (
		name: string,
		input: unknown,
		mutation = false,
		authenticated = true,
	) => {
		const endpoint = `${base}/api/trpc/companies.${name}?batch=1`;
		const payload = JSON.stringify({ "0": input });
		const response = await fetch(
			mutation ? endpoint : `${endpoint}&input=${encodeURIComponent(payload)}`,
			{
				method: mutation ? "POST" : "GET",
				headers: {
					"content-type": "application/json",
					...(authenticated ? { cookie } : {}),
				},
				...(mutation ? { body: payload } : {}),
			},
		);
		const result = z
			.array(
				z
					.object({
						result: z
							.object({
								data: z
									.object({
										id: z.string().optional(),
										version: z.number().optional(),
										recurrence: z.unknown().optional(),
										reminders: z.unknown().optional(),
										items: z
											.array(z.object({ startsAt: z.string() }).loose())
											.optional(),
										nextCursor: z
											.union([z.number(), z.string()])
											.nullable()
											.optional(),
										rows: z
											.array(z.object({ id: z.string() }).loose())
											.optional(),
									})
									.loose(),
							})
							.optional(),
						error: z
							.object({ data: z.object({ code: z.string() }).loose() })
							.loose()
							.optional(),
					})
					.loose(),
			)
			.parse(await response.json());
		return {
			status: response.status,
			data: result[0]?.result?.data,
			error: result[0]?.error?.data?.code,
		};
	};
	const creation = {
		companyId: actor,
		requestId,
		title: "Authenticated recurring schedule",
		description: null,
		startsAt: "2030-01-01T00:00:00.000Z",
		endsAt: "2030-01-02T00:00:00.000Z",
		isAllDay: true,
		timezone: "Asia/Shanghai",
		participantIds: [actor],
		recurrence: { unit: "DAY", interval: 1, until: "2030-02-01" },
		reminders: [{ kind: "ALL_DAY", daysBefore: 1, time: "09:00" }],
	};
	try {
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
		expect((await rpc("createSchedule", creation, true, false)).status).toBe(
			401,
		);
		const created = await rpc("createSchedule", creation, true);
		expect(created.status).toBe(200);
		expect(typeof created.data?.id).toBe("string");
		if (!created.data?.id)
			throw new Error("Schedule HTTP creation did not return an id");
		scheduleIds.push(created.data.id);
		const target = { companyId: actor, scheduleId: created.data.id };
		const detail = await rpc("scheduleDetail", target);
		await db.customerScheduleReminderNotice.createMany({
			data: noticeIds.map((id, index) => ({
				id,
				scheduleId: target.scheduleId,
				scheduleVersion: index === 0 ? 2 : 1,
				recipientId: actor,
				occurrenceStartsAt: new Date(creation.startsAt),
				reminderAt: new Date(Date.now() - (3 - index) * 60000),
			})),
		});
		expect((await rpc("myScheduleReminders", {}, false, false)).status).toBe(
			401,
		);
		const firstNotice = await rpc("myScheduleReminders", { pageSize: 1 });
		expect(firstNotice.data?.rows?.map((row) => row.id)).toEqual([
			noticeIds[1],
		]);
		expect(firstNotice.data?.nextCursor).toBe(noticeIds[1]);
		expect(
			(
				await rpc("myScheduleReminders", {
					pageSize: 1,
					cursor: firstNotice.data?.nextCursor,
				})
			).data?.rows?.map((row) => row.id),
		).toEqual([noticeIds[2]]);
		expect(
			(await rpc("markScheduleReminderRead", { id: noticeIds[0] }, true))
				.status,
		).toBe(404);
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		const readNotice = await rpc(
			"markScheduleReminderRead",
			{ id: noticeIds[1] },
			true,
		);
		expect(readNotice.status).toBe(200);
		expect(
			(await rpc("markScheduleReminderRead", { id: noticeIds[1] }, true)).data,
		).toEqual(readNotice.data);
		expect(
			(await rpc("myScheduleReminders", {})).data?.rows?.map((row) => row.id),
		).toEqual([noticeIds[2]]);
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
		expect(detail.data?.recurrence).toEqual(creation.recurrence);
		expect(detail.data?.reminders).toEqual(creation.reminders);
		expect(
			(
				await rpc(
					"createSchedule",
					{
						...creation,
						reminders: [{ ...creation.reminders[0], daysBefore: 2 }],
					},
					true,
				)
			).status,
		).toBe(409);
		expect((await rpc("createSchedule", creation, true)).data).toEqual(
			created.data,
		);
		expect(
			(
				await rpc(
					"createSchedule",
					{ ...creation, recurrence: { ...creation.recurrence, interval: 2 } },
					true,
				)
			).status,
		).toBe(409);
		const window = {
			...target,
			from: creation.startsAt,
			to: "2030-02-02T00:00:00.000Z",
			pageSize: 2,
			expectedVersion: 1,
		};
		const page = await rpc("scheduleOccurrences", window);
		expect(page.status).toBe(200);
		expect(page.data?.items?.map((row) => row.startsAt)).toEqual([
			creation.startsAt,
			"2030-01-02T00:00:00.000Z",
		]);
		expect(page.data?.nextCursor).toBe(1);
		const {
			requestId: ignoredRequestId,
			reminders: ignoredReminders,
			...fields
		} = creation;
		const update = {
			...fields,
			...target,
			version: 1,
			recurrence: { unit: "WEEK", interval: 2, until: "2030-02-01" },
		};
		const saved = await rpc("updateSchedule", update, true);
		expect(saved.status).toBe(200);
		expect(saved.data?.version).toBe(2);
		expect((await rpc("scheduleDetail", target)).data?.recurrence).toEqual(
			update.recurrence,
		);
		expect((await rpc("scheduleDetail", target)).data?.reminders).toEqual(
			creation.reminders,
		);
		expect(
			(
				await rpc(
					"updateSchedule",
					{ ...update, version: 2, isAllDay: false },
					true,
				)
			).status,
		).toBe(400);
		expect(
			(
				await rpc("scheduleOccurrences", {
					...window,
					cursor: page.data?.nextCursor,
				})
			).status,
		).toBe(409);
		const updatedPage = await rpc("scheduleOccurrences", {
			...window,
			expectedVersion: 2,
		});
		expect(updatedPage.data?.items?.map((row) => row.startsAt)).toEqual([
			creation.startsAt,
			"2030-01-15T00:00:00.000Z",
		]);
		expect(
			(
				await rpc(
					"updateSchedule",
					{
						...update,
						version: 2,
						recurrence: { ...update.recurrence, interval: 0 },
					},
					true,
				)
			).status,
		).toBe(400);
		const removed = await rpc(
			"updateSchedule",
			{ ...update, version: 2, recurrence: null, reminders: [] },
			true,
		);
		expect(removed.data?.version).toBe(3);
		expect((await rpc("scheduleDetail", target)).data?.recurrence).toBeNull();
		expect((await rpc("scheduleDetail", target)).data?.reminders).toEqual([]);
		expect(
			(
				await rpc(
					"updateSchedule",
					{ ...update, version: 2, recurrence: null, reminders: [] },
					true,
				)
			).data,
		).toEqual(removed.data);
		expect(
			(await rpc("scheduleOccurrences", { ...window, expectedVersion: 3 })).data
				?.items,
		).toHaveLength(1);
		expect((await rpc("scheduleDetail", target, false, false)).status).toBe(
			401,
		);
		expect(
			(
				await rpc(
					"scheduleOccurrences",
					{ ...window, expectedVersion: 3 },
					false,
					false,
				)
			).status,
		).toBe(401);
		const restored = await rpc(
			"updateSchedule",
			{ ...update, version: 3 },
			true,
		);
		expect(restored.data?.version).toBe(4);
		const lifecycle = await rpc(
			"createSchedule",
			{ ...creation, requestId: randomUUID() },
			true,
		);
		if (!lifecycle.data?.id) throw Error("Owned lifecycle schedule missing");
		scheduleIds.push(lifecycle.data.id);
		const lifecycleTarget = { companyId: actor, scheduleId: lifecycle.data.id };
		const singleEdit = {
			...fields,
			...lifecycleTarget,
			version: 1,
			occurrenceIndex: 1,
			requestId: randomUUID(),
			recurrence: null,
			startsAt: "2030-01-03T00:00:00.000Z",
			endsAt: "2030-01-04T00:00:00.000Z",
		};
		const replacement = await rpc("updateSchedule", singleEdit, true);
		expect(replacement.status).toBe(200);
		if (!replacement.data?.id)
			throw Error("Owned replacement schedule missing");
		scheduleIds.push(replacement.data.id);
		expect((await rpc("updateSchedule", singleEdit, true)).data).toEqual(
			replacement.data,
		);
		expect(
			(
				await db.customerSchedule.findUniqueOrThrow({
					where: { id: lifecycleTarget.scheduleId },
				})
			).excludedOccurrences,
		).toEqual([1]);
		const replacementTarget = {
			companyId: actor,
			scheduleId: replacement.data.id,
			version: 1,
		};
		expect(
			(await rpc("completeSchedule", replacementTarget, true, false)).status,
		).toBe(401);
		const completedReplacement = await rpc(
			"completeSchedule",
			replacementTarget,
			true,
		);
		expect(completedReplacement.status).toBe(200);
		expect(completedReplacement.data?.version).toBe(2);
		expect(
			(await rpc("completeSchedule", replacementTarget, true)).data,
		).toEqual(completedReplacement.data);
		const completedSeries = await rpc(
			"completeSchedule",
			{ ...lifecycleTarget, version: 2 },
			true,
		);
		expect(completedSeries.status).toBe(200);
		expect(completedSeries.data?.version).toBe(3);
		expect(
			(
				await rpc("scheduleOccurrences", {
					...window,
					...lifecycleTarget,
					expectedVersion: 3,
				})
			).data?.items,
		).toEqual([]);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: actor,
					targetId: replacement.data.id,
					action: "customer_schedule.complete",
				},
			}),
		).toBe(1);
		const canceled = await rpc(
			"cancelSchedule",
			{ ...target, version: 4 },
			true,
		);
		expect(canceled.status).toBe(200);
		expect(canceled.data?.version).toBe(5);
		expect(
			(await rpc("scheduleOccurrences", { ...window, expectedVersion: 5 })).data
				?.items,
		).toEqual([]);
		expect(
			(await rpc("cancelSchedule", { ...target, version: 4 }, true)).data,
		).toEqual(canceled.data);
		const audit = await db.accessAudit.findFirstOrThrow({
			where: {
				actorId: actor,
				targetId: target.scheduleId,
				action: "customer_schedule.cancel",
			},
		});
		expect(audit.after).toMatchObject({ cancelScope: "SERIES" });
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: [{ resource: "company", action: "read", scope: "own" }] },
		});
		expect((await rpc("scheduleDetail", target)).status).toBe(200);
		expect(
			(await rpc("completeSchedule", replacementTarget, true)).status,
		).toBe(403);
		expect(
			(await rpc("cancelSchedule", { ...target, version: 5 }, true)).status,
		).toBe(403);
		expect(
			(await rpc("updateSchedule", { ...update, version: 3 }, true)).status,
		).toBe(403);
		expect(
			(
				await rpc(
					"createSchedule",
					{ ...creation, requestId: randomUUID() },
					true,
				)
			).status,
		).toBe(403);
		await db.accessRole.update({ where: { id: actor }, data: { grants: [] } });
		expect((await rpc("myScheduleReminders", {})).status).toBe(403);
		expect(
			(await rpc("markScheduleReminderRead", { id: noticeIds[2] }, true))
				.status,
		).toBe(403);
		expect((await rpc("scheduleDetail", target)).status).toBe(403);
		expect(
			(await rpc("scheduleOccurrences", { ...window, expectedVersion: 5 }))
				.status,
		).toBe(403);
		expect(
			(
				await db.customerSchedule.findUniqueOrThrow({
					where: { id: target.scheduleId },
				})
			).version,
		).toBe(5);
	} finally {
		await db.customerSchedule.deleteMany({
			where: { createdById: actor, id: { in: scheduleIds } },
		});
		await db.accessAudit.deleteMany({
			where: {
				actorId: actor,
				targetId: { in: [...scheduleIds, ...noticeIds] },
			},
		});
		await db.accessRole.update({
			where: { id: actor },
			data: { grants: original.grants ?? Prisma.JsonNull },
		});
	}
	expect(
		await db.customerSchedule.count({
			where: { createdById: actor, requestId },
		}),
	).toBe(0);
}
