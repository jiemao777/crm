import type { Db } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import {
	assertCompanyAccess,
	assertContactAccess,
	assertDealAccess,
	requireWorkspaceRole,
} from "../crm/access";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { InjectDatabase } from "../database/database.constants";
import { DealsService } from "../deals/deals.service";
import type { MailInquiryInput } from "./google.contracts";

@Injectable()
export class MailInquiryService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly stamp: ActivityStampService,
		private readonly agent: AgentTriggerService,
	) {}

	async options(threadId: string, userId: string) {
		const role = await requireWorkspaceRole(this.db, userId);
		await new AccessService(this.db).assert(userId, "mail", "intake");
		const thread = await this.db.emailThread.findFirst({
			where: { id: threadId, messages: { some: ownMailMessages(userId) } },
			select: { companyId: true },
		});
		if (!thread) throw new NotFoundException("找不到可管理的邮件");
		if (!thread.companyId) return [];
		return this.db.deal.findMany({
			where: {
				companyId: thread.companyId,
				...(role === "owner" || role === "admin" ? {} : { ownerId: userId }),
			},
			select: { id: true, name: true, inquiryNo: true, stage: true },
			orderBy: { updatedAt: "desc" },
			take: 100,
		});
	}

	async link(input: MailInquiryInput, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		const access = new AccessService(this.db);
		await access.assert(userId, "mail", "intake");
		await access.assert(userId, "company", input.dealId ? "update" : "create");
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT "id" FROM "emailThread" WHERE "id" = ${input.threadId} FOR UPDATE`;
			const thread = await tx.emailThread.findFirst({
				where: {
					id: input.threadId,
					messages: { some: ownMailMessages(userId) },
				},
				select: {
					id: true,
					subject: true,
					companyId: true,
					contactId: true,
					dealId: true,
					firstMessageAt: true,
				},
			});
			if (!thread) throw new NotFoundException("找不到可管理的邮件");
			if (!thread.companyId)
				throw new BadRequestException("请先创建或关联客户，再关联询盘");
			await assertCompanyAccess(tx as Db, userId, thread.companyId);
			if (thread.dealId !== input.expectedDealId)
				throw new BadRequestException("邮件的询盘关联已变更，请刷新后重试");
			if (thread.contactId) {
				await assertContactAccess(tx as Db, userId, thread.contactId);
				const contact = await tx.contact.findUniqueOrThrow({
					where: { id: thread.contactId },
					select: { companyId: true },
				});
				if (contact.companyId !== thread.companyId)
					throw new BadRequestException(
						"联系人与客户不匹配，请先核对邮件客户关联",
					);
			}
			let deal: { id: string; name: string; companyId: string };
			if (input.dealId) {
				await assertDealAccess(tx as Db, userId, input.dealId);
				deal = await tx.deal.findUniqueOrThrow({
					where: { id: input.dealId },
					select: { id: true, name: true, companyId: true },
				});
				if (deal.companyId !== thread.companyId)
					throw new BadRequestException("只能关联当前客户的询盘");
			} else {
				if (thread.dealId)
					throw new BadRequestException("邮件已有关联询盘，请查看或更换关联");
				deal = await new DealsService(tx as Db, this.stamp, this.agent).create(
					{
						name: input.name?.trim() || thread.subject?.trim() || "邮件询盘",
						companyId: thread.companyId,
						ownerId: userId,
						inquiryReceivedAt: thread.firstMessageAt.toISOString(),
						productSummary: input.productSummary || null,
						quantity: input.quantity || null,
					},
					userId,
				);
			}
			if (thread.contactId)
				await tx.dealContact.createMany({
					data: [{ dealId: deal.id, contactId: thread.contactId }],
					skipDuplicates: true,
				});
			await tx.emailThread.update({
				where: { id: thread.id },
				data: { dealId: deal.id },
			});
			await tx.activity.updateMany({
				where: { emailThreadId: thread.id },
				data: { dealId: deal.id },
			});
			return deal;
		});
	}
}
