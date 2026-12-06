import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { readableMailMessages } from "@crm/db/mail-access";
import { Injectable, NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { normaliseMessageId } from "../google/mime";
import { customerCommunicationReportInput } from "./customer-communication-analytics.contracts";

@Injectable()
export class CustomerCommunicationAnalyticsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async communication(
		userId: string,
		raw: z.input<typeof customerCommunicationReportInput>,
	) {
		const input = customerCommunicationReportInput.parse(raw);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				const effective = await access.assert(userId, "company", "read");
				const companyScope = await access.scope(userId, "company", "read");
				const customerWhere: Prisma.CompanyWhereInput = {
					...(input.scope === "CUSTOMER" ? { id: input.companyId } : {}),
					poolState: "PRIVATE",
					AND: [companyScope],
				};
				if (
					input.scope === "CUSTOMER" &&
					!(await tx.company.findFirst({
						where: customerWhere,
						select: { id: true },
					}))
				)
					throw new NotFoundException("客户不存在或没有读取权限");
				const context = await access.requestContext(
					userId,
					"companies.communicationAnalytics",
					false,
				);
				const denied = { id: { in: [] } };
				const activityScope = context
					? (context.scopes.Activity ?? denied)
					: {};
				const messageScope =
					effective.enabled && context
						? (context.scopes.EmailMessage ?? denied)
						: readableMailMessages(userId);
				const formatter = new Intl.DateTimeFormat("en", {
					timeZone: input.timezone,
					calendar: "gregory",
					numberingSystem: "latn",
					year: "numeric",
					month: "numeric",
					day: "numeric",
				});
				const bucket = (date: Date) => {
					const parts = formatter.formatToParts(date);
					const number = (type: string) =>
						Number(parts.find((part) => part.type === type)?.value);
					const calendar = new Date(0);
					calendar.setUTCFullYear(
						number("year"),
						number("month") - 1,
						number("day"),
					);
					if (input.period === "WEEK")
						calendar.setUTCDate(
							calendar.getUTCDate() -
								((calendar.getUTCDay() - input.weekStartsOn + 7) % 7),
						);
					else {
						calendar.setUTCDate(1);
						if (input.period === "QUARTER")
							calendar.setUTCMonth(Math.floor(calendar.getUTCMonth() / 3) * 3);
						if (input.period === "YEAR") calendar.setUTCMonth(0);
					}
					return `${String(calendar.getUTCFullYear()).padStart(4, "0")}-${String(calendar.getUTCMonth() + 1).padStart(2, "0")}-${String(calendar.getUTCDate()).padStart(2, "0")}`;
				};
				const counts = new Map<
					string,
					{ period: string; metric: string; count: bigint }
				>();
				const totals = new Map<string, bigint>();
				const authorCustomers = new Map<
					string | null,
					{ sent: Set<string | null>; followups: Set<string | null> }
				>();
				const authors = new Map<
					string,
					{
						actorId: string | null;
						actorName: string | null;
						metric: string;
						count: bigint;
					}
				>();
				const countAuthor = (
					metric: string,
					actor: { id: string; name: string } | null,
					companyId: string | null,
				) => {
					const key = JSON.stringify([actor?.id ?? null, metric]);
					const row = authors.get(key) ?? {
						actorId: actor?.id ?? null,
						actorName: actor?.name ?? null,
						metric,
						count: BigInt(0),
					};
					row.count += BigInt(1);
					authors.set(key, row);
					const customers = authorCustomers.get(row.actorId) ?? {
						sent: new Set<string | null>(),
						followups: new Set<string | null>(),
					};
					if (metric === "EMAIL_OUTBOUND") customers.sent.add(companyId);
					else customers.followups.add(companyId);
					authorCustomers.set(row.actorId, customers);
				};
				const count = (date: Date, metric: string) => {
					const period = bucket(date),
						key = JSON.stringify([period, metric]);
					const row = counts.get(key) ?? { period, metric, count: BigInt(0) };
					row.count += BigInt(1);
					counts.set(key, row);
					totals.set(metric, (totals.get(metric) ?? BigInt(0)) + BigInt(1));
				};
				const range = { gte: new Date(input.from), lt: new Date(input.until) };
				let activityCursor: string | undefined;
				for (;;) {
					const rows = await tx.activity.findMany({
						where: {
							company: { is: customerWhere },
							emailThreadId: null,
							type: { in: input.activityTypes },
							AND: [activityScope],
							OR: [
								{ occurredAt: range },
								{ occurredAt: null, createdAt: range },
							],
						},
						select: {
							id: true,
							type: true,
							occurredAt: true,
							createdAt: true,
							createdBy: { select: { id: true, name: true } },
							companyId: true,
						},
						orderBy: { id: "asc" },
						take: 1000,
						...(activityCursor
							? { cursor: { id: activityCursor }, skip: 1 }
							: {}),
					});
					for (const row of rows) {
						count(row.occurredAt ?? row.createdAt, `FOLLOWUP_${row.type}`);
						countAuthor(`FOLLOWUP_${row.type}`, row.createdBy, row.companyId);
					}
					if (rows.length < 1000) break;
					activityCursor = rows.at(-1)?.id;
				}
				let messageCursor: string | undefined;
				for (;;) {
					const rows = await tx.emailMessage.findMany({
						where: {
							thread: { is: { company: { is: customerWhere } } },
							sentAt: range,
							deletedAt: null,
							AND: [messageScope],
						},
						select: {
							id: true,
							direction: true,
							sentAt: true,
							rfcMessageId: true,
							threadId: true,
							thread: { select: { companyId: true } },
						},
						orderBy: { id: "asc" },
						take: 1000,
						...(messageCursor
							? { cursor: { id: messageCursor }, skip: 1 }
							: {}),
					});
					const outbound = rows.filter((row) => row.direction === "OUTBOUND");
					const attempts = outbound.length
						? await tx.emailSendAttempt.findMany({
								where: {
									outcome: "ACCEPTED",
									archivedAt: { not: null },
									messageId: {
										in: outbound.flatMap((row) => [
											row.rfcMessageId,
											`<${row.rfcMessageId}>`,
										]),
									},
									archivedThreadId: { in: outbound.map((row) => row.threadId) },
									AND: [
										effective.enabled && context
											? (context.scopes.EmailSendAttempt ?? denied)
											: { userId },
									],
								},
								select: {
									messageId: true,
									archivedThreadId: true,
									user: { select: { id: true, name: true } },
								},
							})
						: [];
					const senders = new Map(
						attempts.map((attempt) => [
							JSON.stringify([
								normaliseMessageId(attempt.messageId),
								attempt.archivedThreadId,
							]),
							attempt.user,
						]),
					);
					for (const row of rows) {
						count(row.sentAt, `EMAIL_${row.direction}`);
						if (row.direction === "OUTBOUND")
							countAuthor(
								"EMAIL_OUTBOUND",
								senders.get(
									JSON.stringify([
										normaliseMessageId(row.rfcMessageId),
										row.threadId,
									]),
								) ?? null,
								row.thread.companyId,
							);
					}
					if (rows.length < 1000) break;
					messageCursor = rows.at(-1)?.id;
				}
				return {
					...input,
					authorCustomerTotals: [...authorCustomers].map(
						([actorId, customers]) => ({
							actorId,
							sentEmailCustomers: String(customers.sent.size),
							followupCustomers: String(customers.followups.size),
						}),
					),
					authors: [...authors.values()]
						.sort(
							(a, b) =>
								(a.actorId ?? "").localeCompare(b.actorId ?? "") ||
								a.metric.localeCompare(b.metric),
						)
						.map((row) => ({ ...row, count: row.count.toString() })),
					availability: {
						followups:
							!effective.enabled ||
							!context ||
							grantScopes(context.grants, "followup", "read").length > 0,
						mail:
							!effective.enabled ||
							!context ||
							grantScopes(context.grants, "mail", "read").length > 0,
					},
					totals: [...totals]
						.sort(([a], [b]) => a.localeCompare(b))
						.map(([metric, count]) => ({ metric, count: count.toString() })),
					trend: [...counts.values()]
						.sort(
							(a, b) =>
								a.period.localeCompare(b.period) ||
								a.metric.localeCompare(b.metric),
						)
						.map((row) => ({ ...row, count: row.count.toString() })),
				};
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}
