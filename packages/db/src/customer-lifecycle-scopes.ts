import type { Prisma } from "./generated/prisma/client";

export function activeCustomerScope(): Prisma.CompanyWhereInput {
	return { fumengLegacyId: null, recycleEntry: { is: null } };
}

export function activeCustomerContactScope(): Prisma.ContactWhereInput {
	return {
		OR: [{ company: { is: null } }, { company: { is: activeCustomerScope() } }],
	};
}

export function activeCustomerDealScope(): Prisma.DealWhereInput {
	return { company: { is: activeCustomerScope() } };
}

export function activeCustomerActivityScope(): Prisma.ActivityWhereInput {
	return {
		AND: [
			{
				OR: [
					{ company: { is: null } },
					{ company: { is: activeCustomerScope() } },
				],
			},
			{
				OR: [
					{ contact: { is: null } },
					{ contact: { is: activeCustomerContactScope() } },
				],
			},
			{
				OR: [
					{ deal: { is: null } },
					{ deal: { is: activeCustomerDealScope() } },
				],
			},
		],
	};
}

export function activeCustomerMailThreadScope(): Prisma.EmailThreadWhereInput {
	return {
		AND: [
			{
				OR: [
					{ company: { is: null } },
					{ company: { is: activeCustomerScope() } },
				],
			},
			{
				OR: [
					{ contact: { is: null } },
					{ contact: { is: activeCustomerContactScope() } },
				],
			},
			{
				OR: [
					{ deal: { is: null } },
					{ deal: { is: activeCustomerDealScope() } },
				],
			},
		],
	};
}

export function activeCustomerDocumentScope(): Prisma.CustomerDocumentWhereInput {
	return {
		OR: [{ company: { is: null } }, { company: { is: activeCustomerScope() } }],
	};
}

export function activeCustomerScheduleScope(): Prisma.CustomerScheduleWhereInput {
	return {
		OR: [{ companyId: null }, { company: { is: activeCustomerScope() } }],
	};
}

export function activeCustomerOrderScope(): Prisma.SalesOrderWhereInput {
	return { legacySource: null, company: { is: activeCustomerScope() } };
}

export function activeCustomerScheduleParticipantScope(): Prisma.CustomerScheduleParticipantWhereInput {
	return { schedule: { is: activeCustomerScheduleScope() } };
}

export function activeCustomerScheduleReminderScope(): Prisma.CustomerScheduleReminderNoticeWhereInput {
	return { schedule: { is: activeCustomerScheduleScope() } };
}

export function activeCustomerScheduleAttachmentScope(): Prisma.CustomerScheduleAttachmentWhereInput {
	return {
		schedule: { is: activeCustomerScheduleScope() },
		document: { is: activeCustomerDocumentScope() },
	};
}

export function activeCustomerScheduleOccurrenceEditScope(): Prisma.CustomerScheduleOccurrenceEditWhereInput {
	return {
		parent: { is: activeCustomerScheduleScope() },
		replacement: { is: activeCustomerScheduleScope() },
	};
}

export function activeCustomerOrderItemScope(): Prisma.SalesOrderItemWhereInput {
	return { order: { is: activeCustomerOrderScope() } };
}

export function activeCustomerPaymentScope(): Prisma.PaymentWhereInput {
	return { order: { is: activeCustomerOrderScope() } };
}

export function activeCustomerReadScopes(includeCustomerMail = false) {
	return {
		Company: activeCustomerScope(),
		Contact: activeCustomerContactScope(),
		Deal: activeCustomerDealScope(),
		Activity: activeCustomerActivityScope(),
		CustomerDocument: activeCustomerDocumentScope(),
		CustomerSchedule: activeCustomerScheduleScope(),
		CustomerScheduleParticipant: activeCustomerScheduleParticipantScope(),
		CustomerScheduleReminderNotice: activeCustomerScheduleReminderScope(),
		CustomerScheduleAttachment: activeCustomerScheduleAttachmentScope(),
		CustomerScheduleOccurrenceEdit: activeCustomerScheduleOccurrenceEditScope(),
		SalesOrder: activeCustomerOrderScope(),
		SalesOrderItem: activeCustomerOrderItemScope(),
		Payment: activeCustomerPaymentScope(),
		...(includeCustomerMail
			? { EmailThread: activeCustomerMailThreadScope() }
			: {}),
	};
}
