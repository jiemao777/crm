import { ActivityType, type Prisma } from "@crm/db";
import {
	readableMailActivities,
	readableMailMessages,
} from "@crm/db/mail-access";
import { currentAccess } from "../access/access-context";

export function companyRecentContactWhere(
	userId: string | undefined,
	now: Date,
	days = 7,
): Prisma.CompanyWhereInput {
	const range = {
		gte: new Date(now.getTime() - days * 24 * 60 * 60 * 1000),
		lte: now,
	};
	const context = currentAccess();
	const missing =
		context && (context.resource || Object.keys(context.scopes).length)
			? { id: { in: [] } }
			: {};
	const activityScope = context?.scopes.Activity ?? missing;
	const threadScope = context?.scopes.EmailThread ?? missing;
	const messageScope = context?.scopes.EmailMessage ?? missing;
	return {
		OR: [
			{
				activities: {
					some: {
						emailThreadId: null,
						type: {
							in: [ActivityType.CALL, ActivityType.EMAIL, ActivityType.MEETING],
						},
						AND: [activityScope, readableMailActivities(userId)],
						OR: [{ occurredAt: range }, { occurredAt: null, createdAt: range }],
					},
				},
			},
			{
				emailThreads: {
					some: {
						AND: [threadScope],
						messages: {
							some: {
								AND: [messageScope, readableMailMessages(userId)],
								sentAt: range,
							},
						},
					},
				},
			},
		],
	};
}
