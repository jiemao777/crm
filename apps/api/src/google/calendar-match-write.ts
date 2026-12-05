import { ActivityType, type Db, Prisma } from "@crm/db";
import { recordActionAllowed } from "@crm/db/access-runtime";
import {
	CustomerDuplicateScopeError,
	customerAutomaticMatchingScope,
} from "@crm/db/customer-duplicate-check";
import { requireWorkspaceRole } from "../crm/access";
import type { ActivityStampService } from "../crm/activity-stamp.service";
import { uniqueIdentityIndex } from "./unique-identity-index";

export async function persistMatchedCalendarAttendees(
	db: Db,
	userId: string,
	eventId: string,
	attendees: readonly {
		email: string;
		name: string | null;
		responseStatus: string | null;
		isOrganizer: boolean;
	}[],
	options: { replaceMissing?: boolean } = {},
) {
	return db
		.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const scope = await customerAutomaticMatchingScope(tx, userId);
				await tx.$queryRaw`SELECT id FROM "calendarEvent" WHERE id=${eventId} FOR UPDATE`;
				const event = await tx.calendarEvent.findFirst({
					where: { id: eventId, syncs: { some: { userId } } },
					select: { companyId: true, status: true },
				});
				if (!event || event.status === "cancelled") return false;
				if (Object.keys(scope).length && !event.companyId) return false;
				if (
					event.companyId &&
					!(await tx.company.findFirst({
						where: { AND: [{ id: event.companyId }, scope] },
						select: { id: true },
					}))
				)
					return false;
				const contacts = await tx.contact.findMany({
					where: {
						email: {
							in: attendees.map((row) => row.email),
							mode: "insensitive",
						},
						...(Object.keys(scope).length ? { company: { is: scope } } : {}),
					},
					select: { id: true, email: true },
				});
				const readable = [];
				for (const contact of contacts) {
					if (
						await recordActionAllowed(
							tx as Db,
							userId,
							"contact",
							contact.id,
							"read",
						)
					)
						readable.push(contact);
				}
				const index = uniqueIdentityIndex(
					readable,
					(contact) => contact.email,
				).unique;
				for (const attendee of attendees) {
					const data = {
						...attendee,
						contactId: index.get(attendee.email)?.id ?? null,
					};
					await tx.calendarAttendee.upsert({
						where: { eventId_email: { eventId, email: attendee.email } },
						create: { eventId, ...data },
						update: data,
					});
				}
				if (options.replaceMissing) {
					await tx.calendarAttendee.deleteMany({
						where: {
							eventId,
							email: { notIn: attendees.map((row) => row.email) },
						},
					});
				}
				return true;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		)
		.catch((error: unknown) => {
			if (error instanceof CustomerDuplicateScopeError) return false;
			throw error;
		});
}

export async function projectMatchedCalendarEvent(
	db: Db,
	stamp: Pick<ActivityStampService, "touch">,
	calendarEventId: string,
	userId: string,
) {
	return db
		.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const scope = await customerAutomaticMatchingScope(tx, userId);
				const event = await tx.calendarEvent.findFirst({
					where: { id: calendarEventId, syncs: { some: { userId } } },
				});
				if (!event || event.status === "cancelled") return false;
				if (Object.keys(scope).length && !event.companyId) return false;
				if (
					event.companyId &&
					!(await tx.company.findFirst({
						where: { AND: [{ id: event.companyId }, scope] },
						select: { id: true },
					}))
				)
					return false;
				if (
					event.contactId &&
					!(await tx.contact.findFirst({
						where: { id: event.contactId, companyId: event.companyId },
						select: { id: true },
					}))
				)
					return false;
				const data = {
					subject: event.title,
					body: event.location ? `Location: ${event.location}` : null,
					occurredAt: event.startsAt,
					companyId: event.companyId,
					contactId: event.contactId,
				};
				const activity = await tx.activity.upsert({
					where: { calendarEventId },
					create: {
						...data,
						type: ActivityType.MEETING,
						createdById: userId,
						calendarEventId,
						meta: { synced: true, source: "calendar" },
					},
					update: data,
					select: { createdAt: true },
				});
				await stamp.touch(
					{ companyId: event.companyId, contactId: event.contactId },
					activity.createdAt,
					tx,
				);
				return true;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		)
		.catch((error: unknown) => {
			if (error instanceof CustomerDuplicateScopeError) return false;
			throw error;
		});
}

export async function persistMatchedCalendarEvent(
	db: Db,
	userId: string,
	match: { companyId: string | null; contactId: string | null },
	input: Prisma.CalendarEventUpsertArgs,
) {
	return db
		.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const scope = await customerAutomaticMatchingScope(tx, userId);
				if (Object.keys(scope).length && !match.companyId) return null;
				if (
					match.companyId &&
					!(await tx.company.findFirst({
						where: { AND: [{ id: match.companyId }, scope] },
						select: { id: true },
					}))
				)
					return null;
				if (
					match.contactId &&
					!(await tx.contact.findFirst({
						where: { id: match.contactId, companyId: match.companyId },
						select: { id: true },
					}))
				)
					return null;
				const record = await tx.calendarEvent.upsert({
					...input,
					select: { id: true },
				});
				await tx.calendarEventSync.createMany({
					data: { eventId: record.id, userId },
					skipDuplicates: true,
				});
				return record;
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		)
		.catch((error: unknown) => {
			if (error instanceof CustomerDuplicateScopeError) return null;
			throw error;
		});
}
