import { ActivityType, type Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";

export function customerPoolRecordedCommunicationWhere(
	since: Date,
	until: Date,
): Prisma.CompanyWhereInput {
	if (
		!Number.isFinite(since.getTime()) ||
		!Number.isFinite(until.getTime()) ||
		since > until
	)
		throw new BadRequestException("联系记录查询时间范围无效");
	const range = { gte: since, lte: until };
	return {
		OR: [
			{
				activities: {
					some: {
						emailThreadId: null,
						type: {
							in: [ActivityType.CALL, ActivityType.EMAIL, ActivityType.MEETING],
						},
						OR: [{ occurredAt: range }, { occurredAt: null, createdAt: range }],
					},
				},
			},
			{
				emailThreads: { some: { messages: { some: { sentAt: range } } } },
			},
		],
	};
}
