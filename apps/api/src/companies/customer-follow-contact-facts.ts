import { ActivityType, type Prisma } from "@crm/db";
import type { CustomerContactEvent } from "@crm/db/customer-follow-rules";
import { BadRequestException } from "@nestjs/common";

export function customerConfiguredContactFacts(
	events: readonly CustomerContactEvent[],
	since: Date,
	until: Date,
) {
	if (
		!Number.isFinite(since.getTime()) ||
		!Number.isFinite(until.getTime()) ||
		since > until
	)
		throw new BadRequestException("联系记录查询时间范围无效");
	const range = { gte: since, lte: until };
	const clauses: Prisma.CompanyWhereInput[] = [];
	const unsupported: CustomerContactEvent[] = [];
	for (const event of new Set(events)) {
		switch (event) {
			case "refer_follow_company":
				clauses.push({
					poolEvents: { some: { kind: "CLAIM", createdAt: range } },
				});
				break;
			case "refer_send_mail":
			case "refer_receive_mail": {
				const thread: Prisma.EmailThreadWhereInput = {
					messages: {
						some: {
							direction: event === "refer_send_mail" ? "OUTBOUND" : "INBOUND",
							sentAt: range,
						},
					},
				};
				clauses.push({
					OR: [
						{ emailThreads: { some: thread } },
						{ deals: { some: { emailThreads: { some: thread } } } },
					],
				});
				break;
			}
			case "refer_modified_data":
				clauses.push({
					historyEvents: { some: { kind: "COMPANY_EDIT", createdAt: range } },
				});
				break;
			case "refer_edm": {
				unsupported.push(event);
				const thread: Prisma.EmailThreadWhereInput = {
					drafts: {
						some: {
							sendJobs: { some: { bulkId: { not: null } } },
							sendAttempts: {
								some: { outcome: "ACCEPTED", finishedAt: range },
							},
						},
					},
				};
				clauses.push({
					OR: [
						{ emailThreads: { some: thread } },
						{ deals: { some: { emailThreads: { some: thread } } } },
					],
				});
				break;
			}
			case "refer_remark": {
				const activity: Prisma.ActivityWhereInput = {
					emailThreadId: null,
					calendarEventId: null,
					type: {
						in: [
							ActivityType.NOTE,
							ActivityType.CALL,
							ActivityType.EMAIL,
							ActivityType.MEETING,
						],
					},
					createdAt: range,
				};
				clauses.push({
					OR: [
						{ activities: { some: activity } },
						{ deals: { some: { activities: { some: activity } } } },
					],
				});
				break;
			}
			case "refer_modified_quotation":
				clauses.push({
					quotations: { some: { updatedAt: range } },
				});
				break;
			case "refer_modified_order":
				clauses.push({
					salesOrders: { some: { legacySource: null, updatedAt: range } },
				});
				break;
			case "refer_upload_company_file":
				clauses.push({
					documents: {
						some: {
							createdAt: range,
							status: { in: ["READY", "DELETING", "DELETED"] },
						},
					},
				});
				break;
			default:
				unsupported.push(event);
		}
	}
	return {
		where: clauses.length ? { OR: clauses } : { id: { in: [] } },
		unsupported,
	} satisfies {
		where: Prisma.CompanyWhereInput;
		unsupported: CustomerContactEvent[];
	};
}
