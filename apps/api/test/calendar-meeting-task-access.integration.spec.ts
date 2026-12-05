import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	assertAgentWrite,
	taskAccessAllowed,
} from "../../agent/agent/lib/access";
import { claimDue } from "../../agent/agent/lib/tasks";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { persistMatchedCalendarAttendees } from "../src/google/calendar-match-write";
import { CalendarSyncService } from "../src/google/calendar-sync.service";

const target = new URL(process.env.DATABASE_URL ?? "");
if (
	target.hostname !== "127.0.0.1" ||
	target.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(target.pathname)
)
	throw Error("Owned meeting task database required");

test("calendar meeting tasks retain actors and recheck current group and write rights", async () => {
	try {
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Owned meeting",
				slug: "owned-meeting",
				createdAt: new Date(),
			},
		});
		for (const id of ["owner", "writer", "outside", "reader"]) {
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
							{ resource: "contact", action: "read", scope: "all" },
							...(id !== "reader"
								? [{ resource: "contact", action: "update", scope: "all" }]
								: []),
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
			data: ["owner", "writer", "reader"]
				.map((userId) => ({ groupId: "first", userId, addedById: "owner" }))
				.concat([{ groupId: "second", userId: "outside", addedById: "owner" }]),
		});
		await db.customerPoolOrganizationSettings.create({
			data: {
				id: WORKSPACE_ID,
				enabled: true,
				activeDuplicateScope: "POOL_GROUP",
				defaultGroupId: "first",
				updatedById: "owner",
			},
		});
		for (const id of ["first", "second"])
			await db.company.create({
				data: { id, name: id, ownerId: "owner", poolGroupId: id },
			});
		await db.contact.create({
			data: {
				id: "meeting-contact",
				firstName: "Owned",
				email: "owned@example.test",
				companyId: "first",
				ownerId: "writer",
			},
		});
		const trigger = new AgentTriggerService(db);
		const when = new Date(Date.now() + 3600000);
		const event = await db.calendarEvent.create({
			data: {
				iCalUid: "owned-meeting@example.test",
				originalStartTime: when,
				startsAt: when,
				endsAt: new Date(when.getTime() + 3600000),
				status: "confirmed",
				companyId: "first",
			},
		});
		await db.calendarEventSync.create({
			data: { eventId: event.id, userId: "writer" },
		});
		for (const [id, email, companyId] of [
			["outside-same", "owned@example.test", "second"],
			["outside-only", "outside@example.test", "second"],
			["ambiguous-first", "ambiguous@example.test", "first"],
			["ambiguous-second", "ambiguous@example.test", "first"],
		])
			await db.contact.create({
				data: {
					id,
					firstName: "Owned fixture",
					email,
					companyId,
					ownerId: "owner",
				},
			});
		const attendeeInput = [
			"owned@example.test",
			"outside@example.test",
			"ambiguous@example.test",
		].map((email) => ({
			email,
			name: null,
			responseStatus: null,
			isOrganizer: false,
		}));
		expect(
			await persistMatchedCalendarAttendees(
				db,
				"writer",
				event.id,
				attendeeInput,
			),
		).toBe(true);
		const links = await db.calendarAttendee.findMany({
			where: { eventId: event.id },
			orderBy: { email: "asc" },
		});
		expect(
			links.find((row) => row.email === "owned@example.test")?.contactId,
		).toBe("meeting-contact");
		expect(
			links.find((row) => row.email === "outside@example.test")?.contactId,
		).toBeNull();
		expect(
			links.find((row) => row.email === "ambiguous@example.test")?.contactId,
		).toBeNull();
		await db.contact.update({
			where: { id: "outside-only" },
			data: { companyId: "first" },
		});
		expect(
			await persistMatchedCalendarAttendees(
				db,
				"writer",
				event.id,
				attendeeInput,
			),
		).toBe(true);
		expect(
			(
				await db.calendarAttendee.findUniqueOrThrow({
					where: {
						eventId_email: {
							eventId: event.id,
							email: "outside@example.test",
						},
					},
				})
			).contactId,
		).toBe("outside-only");
		await db.contact.update({
			where: { id: "outside-only" },
			data: { companyId: "second" },
		});
		expect(
			await persistMatchedCalendarAttendees(
				db,
				"writer",
				event.id,
				attendeeInput,
			),
		).toBe(true);
		expect(
			(
				await db.calendarAttendee.findUniqueOrThrow({
					where: {
						eventId_email: {
							eventId: event.id,
							email: "outside@example.test",
						},
					},
				})
			).contactId,
		).toBeNull();
		await db.accessRole.update({
			where: { id: "writer" },
			data: {
				grants: [{ resource: "contact", action: "update", scope: "all" }],
			},
		});
		expect(
			await persistMatchedCalendarAttendees(
				db,
				"writer",
				event.id,
				attendeeInput,
			),
		).toBe(true);
		expect(
			await db.calendarAttendee.count({
				where: { eventId: event.id, contactId: { not: null } },
			}),
		).toBe(0);
		await db.accessRole.update({
			where: { id: "writer" },
			data: {
				grants: [
					{ resource: "contact", action: "read", scope: "all" },
					{ resource: "contact", action: "update", scope: "all" },
				],
			},
		});
		expect(
			await persistMatchedCalendarAttendees(
				db,
				"writer",
				event.id,
				attendeeInput,
			),
		).toBe(true);
		expect(
			await persistMatchedCalendarAttendees(
				db,
				"owner",
				event.id,
				attendeeInput,
			),
		).toBe(false);
		await db.calendarEvent.update({
			where: { id: event.id },
			data: { companyId: "second" },
		});
		expect(
			await persistMatchedCalendarAttendees(db, "writer", event.id, [
				{
					email: "unwritten@example.test",
					name: null,
					responseStatus: null,
					isOrganizer: false,
				},
			]),
		).toBe(false);
		expect(
			await db.calendarAttendee.count({
				where: { eventId: event.id, email: "unwritten@example.test" },
			}),
		).toBe(0);
		await db.calendarEvent.update({
			where: { id: event.id },
			data: { companyId: "first" },
		});
		await db.calendarAttendee.update({
			where: {
				eventId_email: { eventId: event.id, email: "owned@example.test" },
			},
			data: {
				contactId: "meeting-contact",
			},
		});
		const calendar = new CalendarSyncService(
			db,
			{} as never,
			{} as never,
			{} as never,
			{} as never,
			{} as never,
			trigger,
		);
		const prepare = Reflect.get(
			CalendarSyncService.prototype,
			"prepareForMeeting",
		);
		const syncAttendees = Reflect.get(
			CalendarSyncService.prototype,
			"syncAttendees",
		);
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{
				attendeesOmitted: true,
				attendees: [
					{ email: "OWNED@example.test", displayName: "Partial attendee" },
				],
			},
			"writer",
		]);
		expect(
			await db.calendarAttendee.count({ where: { eventId: event.id } }),
		).toBe(3);
		expect(
			(
				await db.calendarAttendee.findUniqueOrThrow({
					where: {
						eventId_email: {
							eventId: event.id,
							email: "owned@example.test",
						},
					},
				})
			).name,
		).toBe("Partial attendee");
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{
				attendees: [
					{ email: "owned@example.test", asyncOperation: "inProgress" },
				],
			},
			"writer",
		]);
		expect(
			await db.calendarAttendee.count({ where: { eventId: event.id } }),
		).toBe(3);
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{
				attendees: [
					{ email: "owned@example.test", responseStatus: "accepted" },
				],
			},
			"writer",
		]);
		expect(
			await db.calendarAttendee.count({ where: { eventId: event.id } }),
		).toBe(1);
		expect(
			(
				await db.calendarAttendee.findUniqueOrThrow({
					where: {
						eventId_email: {
							eventId: event.id,
							email: "owned@example.test",
						},
					},
				})
			).responseStatus,
		).toBe("accepted");
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{ attendeesOmitted: true, attendees: [] },
			"writer",
		]);
		expect(
			await db.calendarAttendee.count({ where: { eventId: event.id } }),
		).toBe(1);
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{ attendees: [] },
			"writer",
		]);
		expect(
			await db.calendarAttendee.count({ where: { eventId: event.id } }),
		).toBe(0);
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{ attendees: [{ email: "owned@example.test" }] },
			"writer",
		]);
		expect(
			await db.calendarAttendee.count({ where: { eventId: event.id } }),
		).toBe(1);
		await Reflect.apply(prepare, calendar, [
			event.id,
			new Date(Date.now() - 3600000),
			"writer",
		]);
		expect(await db.agentTask.count({ where: { kind: "meeting-prep" } })).toBe(
			0,
		);
		await Reflect.apply(prepare, calendar, [event.id, when, "writer"]);
		const task = await db.agentTask.findFirstOrThrow({
			where: { kind: "meeting-prep", userId: "writer" },
		});
		expect(task.contactId).toBe("meeting-contact");
		expect(task.calendarEventId).toBe(event.id);
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(true);
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{ attendees: [] },
			"writer",
		]);
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		await expect(
			db.$transaction((tx) =>
				assertAgentWrite(
					{
						auth: {
							current: {
								principalType: "service",
								attributes: { taskId: task.id },
							},
						},
					},
					{ contactId: "meeting-contact" },
					tx,
				),
			),
		).rejects.toThrow("当前用户已失去此记录的操作权限");
		await Reflect.apply(syncAttendees, calendar, [
			event.id,
			{ attendees: [{ email: "owned@example.test" }] },
			"writer",
		]);
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(true);
		await db.calendarEvent.update({
			where: { id: event.id },
			data: { status: "cancelled" },
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		await db.calendarEvent.update({
			where: { id: event.id },
			data: {
				status: "confirmed",
				startsAt: new Date(Date.now() + 14 * 86400000),
			},
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		await db.calendarEvent.update({
			where: { id: event.id },
			data: { startsAt: new Date(Date.now() - 3600000) },
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		await db.calendarEvent.update({
			where: { id: event.id },
			data: { startsAt: when },
		});
		await db.calendarEventSync.delete({
			where: { eventId_userId: { eventId: event.id, userId: "writer" } },
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		await db.calendarEventSync.create({
			data: { eventId: event.id, userId: "writer" },
		});
		await trigger.meetingSoon("meeting-contact", when, "writer", event.id);
		expect(
			await db.agentTask.count({
				where: { kind: "meeting-prep", userId: "writer" },
			}),
		).toBe(1);
		const secondEvent = await db.calendarEvent.create({
			data: {
				iCalUid: "owned-second@example.test",
				originalStartTime: when,
				startsAt: when,
				endsAt: new Date(when.getTime() + 3600000),
				status: "confirmed",
				companyId: "first",
			},
		});
		await db.calendarEventSync.create({
			data: { eventId: secondEvent.id, userId: "writer" },
		});
		await db.calendarAttendee.create({
			data: {
				eventId: secondEvent.id,
				email: "owned@example.test",
				contactId: "meeting-contact",
			},
		});
		await trigger.meetingSoon(
			"meeting-contact",
			when,
			"writer",
			secondEvent.id,
		);
		const secondTask = await db.agentTask.findFirstOrThrow({
			where: { calendarEventId: secondEvent.id },
		});
		expect(
			await db.agentTask.count({
				where: { kind: "meeting-prep", userId: "writer" },
			}),
		).toBe(2);
		expect(await taskAccessAllowed({ id: secondTask.id, userId: null })).toBe(
			true,
		);
		await db.calendarEvent.delete({ where: { id: secondEvent.id } });
		expect(await taskAccessAllowed({ id: secondTask.id, userId: null })).toBe(
			false,
		);
		await db.calendarEventSync.createMany({
			data: ["owner", "outside", "reader"].map((userId) => ({
				eventId: event.id,
				userId,
			})),
		});
		await trigger.meetingSoon("meeting-contact", when, "owner", event.id);
		expect(await db.agentTask.count({ where: { kind: "meeting-prep" } })).toBe(
			3,
		);
		await trigger.meetingSoon("meeting-contact", when, "outside", event.id);
		await trigger.meetingSoon("meeting-contact", when, "reader", event.id);
		expect(
			await db.agentTask.count({
				where: { userId: { in: ["outside", "reader"] } },
			}),
		).toBe(0);
		await db.contact.update({
			where: { id: "meeting-contact" },
			data: { companyId: "second" },
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		await expect(
			db.$transaction((tx) =>
				assertAgentWrite(
					{
						auth: {
							current: {
								principalType: "service",
								attributes: { taskId: task.id },
							},
						},
					},
					{ contactId: "meeting-contact" },
					tx,
				),
			),
		).rejects.toThrow("当前用户已失去此记录的操作权限");
		await db.contact.update({
			where: { id: "meeting-contact" },
			data: { companyId: "first" },
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(true);
		await db.accessRole.update({
			where: { id: "writer" },
			data: { grants: [{ resource: "contact", action: "read", scope: "all" }] },
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		await db.accessRole.update({
			where: { id: "writer" },
			data: {
				grants: [{ resource: "contact", action: "update", scope: "all" }],
			},
		});
		await db.user.update({
			where: { id: "writer" },
			data: { disabledAt: new Date() },
		});
		expect(await taskAccessAllowed({ id: task.id, userId: null })).toBe(false);
		const legacy = await db.agentTask.create({
			data: {
				userId: "owner",
				kind: "meeting-prep",
				contactId: "meeting-contact",
				reason: "Owned legacy",
				dueAt: new Date(),
			},
		});
		expect(await taskAccessAllowed({ id: legacy.id, userId: null })).toBe(
			false,
		);
		const claimed = await claimDue(10, { only: ["meeting-prep"] });
		expect(claimed.map((row) => row.userId)).toEqual(["owner"]);
		for (const id of [task.id, legacy.id, secondTask.id]) {
			const cancelled = await db.agentTask.findUniqueOrThrow({ where: { id } });
			expect(cancelled.finishedAt).not.toBeNull();
			expect(cancelled.outcome).toBe("Cancelled: access was revoked.");
		}
	} finally {
		await db.$disconnect();
	}
}, 30000);
