import { ActivityType, type Db, type Prisma } from "@crm/db";
import type { CustomerFollowUpEvent } from "@crm/db/customer-follow-rules";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { customerConfiguredFollowUpFacts } from "./customer-follow-up-facts";

export async function customerLatestFollowUpFact(
	db: Pick<Db, "company" | "emailMessage" | "activity">,
	companyId: string,
	scope: Prisma.CompanyWhereInput,
	events: readonly CustomerFollowUpEvent[],
	until: Date,
	visibility: {
		mail?: Prisma.EmailMessageWhereInput;
		activity?: Prisma.ActivityWhereInput;
	} = {},
) {
	const selection = new Set(events);
	const facts = customerConfiguredFollowUpFacts(events, until, until);
	if (facts.unsupported.length)
		throw new ConflictException(
			"跟进规则包含尚未接入的事件来源，无法计算最近跟进时间",
		);
	const company = await db.company.findFirst({
		where: { AND: [{ id: companyId }, scope] },
		select: { id: true },
	});
	if (!company) throw new NotFoundException("客户不存在或无读取权限");
	const [mail, remark] = await Promise.all([
		selection.has("refer_follow_send_mail")
			? db.emailMessage.findFirst({
					where: {
						direction: "OUTBOUND",
						sentAt: { lte: until },
						...(visibility.mail ? { AND: [visibility.mail] } : {}),
						thread: {
							is: { OR: [{ companyId }, { deal: { is: { companyId } } }] },
						},
					},
					orderBy: [{ sentAt: "desc" }, { id: "asc" }],
					select: { id: true, sentAt: true },
				})
			: null,
		selection.has("refer_follow_remark")
			? db.activity.findFirst({
					where: {
						OR: [{ companyId }, { deal: { is: { companyId } } }],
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
						createdAt: { lte: until },
						...(visibility.activity ? { AND: [visibility.activity] } : {}),
					},
					orderBy: [{ createdAt: "desc" }, { id: "asc" }],
					select: { id: true, createdAt: true },
				})
			: null,
	]);
	if (mail && (!remark || mail.sentAt >= remark.createdAt))
		return {
			source: "refer_follow_send_mail" as const,
			recordId: mail.id,
			at: mail.sentAt,
		};
	if (remark)
		return {
			source: "refer_follow_remark" as const,
			recordId: remark.id,
			at: remark.createdAt,
		};
	return null;
}
