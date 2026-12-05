import { type Db, Prisma } from "@crm/db";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { Temporal } from "@js-temporal/polyfill";
import { ConflictException, Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { customerScheduleOccurrencePage } from "../companies/customer-schedule-occurrence-page";
import { customerScheduleRecurrence } from "../companies/customer-schedule-recurrence.contracts";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type {
	workbenchAgendaInput,
	workbenchReminderSettingsInput,
} from "./dashboard.contracts";

@Injectable()
export class WorkbenchSchedulesService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async preferences(userId: string) {
		await requireWorkspaceRole(this.db, userId);
		return (
			(await this.db.workbenchReminderPreference.findUnique({
				where: { userId },
				select: { hidden: true, version: true },
			})) ?? { hidden: [], version: 0 }
		);
	}

	async savePreferences(
		userId: string,
		input: z.infer<typeof workbenchReminderSettingsInput>,
	) {
		await requireWorkspaceRole(this.db, userId);
		const { hidden, version } = input;
		const changes =
			version === 0
				? await this.db.workbenchReminderPreference.createMany({
						data: [{ userId, hidden }],
						skipDuplicates: true,
					})
				: await this.db.workbenchReminderPreference.updateMany({
						where: { userId, version },
						data: { hidden, version: { increment: 1 } },
					});
		if (!changes.count)
			throw new ConflictException("显示设置已更新，请重新打开设置。");
		return { hidden, version: version + 1 };
	}

	async agenda(userId: string, input: z.infer<typeof workbenchAgendaInput>) {
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "company", "read");
		const localMidnight = (day: string) =>
			new Date(
				Temporal.PlainDate.from(day).toZonedDateTime(input.timeZone)
					.epochMilliseconds,
			);
		const local = {
			from: localMidnight(input.from),
			to: localMidnight(input.to),
		};
		const utc = { from: new Date(input.from), to: new Date(input.to) };
		const overlap = (range: typeof utc) => ({
			startsAt: { lt: range.to },
			OR: [
				{ endsAt: { gt: range.from } },
				{ recurrence: { not: Prisma.DbNull } },
			],
		});
		const records = await this.db.customerSchedule.findMany({
			where: {
				canceledAt: null,
				AND: [
					{
						OR: [
							{ createdById: userId },
							{ participants: { some: { userId } } },
						],
					},
					{
						OR: [
							{ companyId: null },
							{
								company: {
									is: {
										poolState: "PRIVATE",
										AND: [
											activeCustomerScope(),
											await access.scope(userId, "company", "read"),
										],
									},
								},
							},
						],
					},
					{
						OR: [
							{ isAllDay: true, ...overlap(utc) },
							{ isAllDay: false, ...overlap(local) },
						],
					},
				],
			},
			select: {
				id: true,
				title: true,
				description: true,
				startsAt: true,
				endsAt: true,
				isAllDay: true,
				timezone: true,
				completedAt: true,
				company: { select: { id: true, name: true } },
				participants: { select: { user: { select: { name: true } } } },
				recurrence: true,
				excludedOccurrences: true,
			},
		});
		return records
			.flatMap((row) => {
				const { recurrence, excludedOccurrences, participants, ...item } = row;
				const range = row.isAllDay ? utc : local;
				const times = recurrence
					? customerScheduleOccurrencePage(
							{
								...row,
								recurrence: customerScheduleRecurrence.parse(recurrence),
								excludedOccurrences,
							},
							{ ...range, limit: 100, includeOngoing: true },
						).items
					: [row];
				return times.map((time) => ({
					...item,
					participants: participants.map((p) => p.user.name),
					startsAt: time.startsAt.toISOString(),
					endsAt: time.endsAt.toISOString(),
				}));
			})
			.sort(
				(a, b) =>
					a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id),
			);
	}
}
