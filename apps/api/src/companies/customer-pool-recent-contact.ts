import { ActivityType, type Prisma } from "@crm/db";
import {
	readableMailActivities,
	readableMailMessages,
} from "@crm/db/mail-access";

export function customerPoolRecentContactWhere(
	userId: string,
	activities: boolean,
	mail: boolean,
	now: Date,
): Prisma.CompanyWhereInput {
	const range = {
		gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
		lte: now,
	};
	const choices: Prisma.CompanyWhereInput[] = [];
	if (activities)
		choices.push({
			activities: {
				some: {
					emailThreadId: null,
					type: {
						in: [
							ActivityType.CALL,
							...(mail ? [ActivityType.EMAIL] : []),
							ActivityType.MEETING,
						],
					},
					AND: [
						readableMailActivities(userId),
						{
							OR: [
								{ contactId: null },
								{
									contact: {
										is: {
											OR: [
												{ companyId: null },
												{ company: { is: { poolState: "PUBLIC" } } },
											],
										},
									},
								},
							],
						},
						{
							OR: [
								{ dealId: null },
								{ deal: { is: { company: { is: { poolState: "PUBLIC" } } } } },
							],
						},
					],
					OR: [{ occurredAt: range }, { occurredAt: null, createdAt: range }],
				},
			},
		});
	if (mail)
		choices.push({
			emailThreads: {
				some: {
					messages: {
						some: {
							AND: [readableMailMessages(userId)],
							deletedAt: null,
							sentAt: range,
						},
					},
				},
			},
		});
	return choices.length
		? { poolState: "PUBLIC", OR: choices }
		: { id: { in: [] } };
}

export function customerPoolRecentInquiryWhere(
	userId: string,
	now: Date,
): Prisma.CompanyWhereInput {
	return {
		poolState: "PUBLIC",
		emailThreads: {
			some: {
				category: "INQUIRY",
				messages: {
					some: {
						direction: "INBOUND",
						deletedAt: null,
						AND: [readableMailMessages(userId)],
						sentAt: {
							gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
							lte: now,
						},
					},
				},
			},
		},
	};
}
