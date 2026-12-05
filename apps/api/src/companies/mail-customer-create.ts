import { ActivityType, type Db, type Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import {
	BadRequestException,
	ConflictException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { assertCompanyAccess } from "../crm/access";
import { ActivityStampService } from "../crm/activity-stamp.service";
import { mailCopyProjection } from "../mail/mail-copy-direction";
import {
	hasMultipleMailReadingAddresses,
	mailReadingProfileEmails,
	mailReadingSourceMatches,
} from "../mail/mail-reading-customer";

export async function requireMailCustomerSource(
	tx: Prisma.TransactionClient,
	threadId: string,
	userId?: string,
	origin?: { messageId: string; email: string },
) {
	if (!userId) throw new NotFoundException("找不到可建档的邮件");
	await new AccessService(tx as Db).assert(userId, "mail", "intake");
	await tx.$queryRaw`SELECT id FROM "emailThread" WHERE id = ${threadId} FOR UPDATE`;
	const source = await tx.emailThread.findFirst({
		where: { id: threadId, messages: { some: ownMailMessages(userId) } },
		select: { id: true, companyId: true, contactId: true },
	});
	if (!source) throw new NotFoundException("找不到可建档的邮件");
	const linked = Boolean(source.companyId || source.contactId);
	if (linked && !origin)
		throw new ConflictException("邮件已关联客户，请刷新后重试");
	if (origin) {
		const email = origin.email.trim().toLowerCase();
		const ownMessages = { threadId, AND: [ownMailMessages(userId)] };
		const select = {
			id: true,
			direction: true,
			fromEmail: true,
			recipients: true,
			syncs: {
				where: { userId, providerDeletedAt: null },
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
				select: { userId: true, direction: true, mailboxAddress: true },
			},
		} satisfies Prisma.EmailMessageSelect;
		const message = await tx.emailMessage.findFirst({
			where: { id: origin.messageId, ...ownMessages },
			select: {
				...select,
				websiteInquiry: {
					select: {
						ownerId: true,
						customerEmail: true,
						status: true,
						linkedCompanyId: true,
					},
				},
			},
		});
		const inquiry = message?.websiteInquiry;
		if (
			inquiry &&
			(inquiry.ownerId !== userId ||
				!["ASSIGNED", "REPLIED"].includes(inquiry.status) ||
				inquiry.customerEmail !== email ||
				inquiry.linkedCompanyId ||
				linked)
		)
			throw new ConflictException(
				"询盘归属、客户邮箱或建档状态已变更，请刷新。",
			);
		if (
			!message ||
			(!inquiry &&
				!(await mailReadingSourceMatches(
					tx,
					mailCopyProjection(message, userId),
					email,
					new Set(
						message.syncs.flatMap((copy) =>
							copy.mailboxAddress
								? [copy.mailboxAddress.trim().toLowerCase()]
								: [],
						),
					),
				)))
		)
			throw new ConflictException("邮件往来对象已变化，请刷新后重试");
		if (linked) {
			const messages = await tx.emailMessage.findMany({
				where: ownMessages,
				select,
			});
			if (
				!(await hasMultipleMailReadingAddresses(
					tx,
					messages.map((entry) => ({
						...mailCopyProjection(entry, userId),
						syncs: entry.syncs,
					})),
				))
			)
				throw new ConflictException("邮件已关联客户，请刷新后重试");
		}
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`mail-reading-address:${email}`}, 0))`;
		if ((await mailReadingProfileEmails(tx, [email])).has(email))
			throw new ConflictException(
				"该邮件地址无法重复建档，请刷新后查看可用操作",
			);
	}
	return source;
}

export async function linkCreatedMailCustomer(
	tx: Prisma.TransactionClient,
	input: {
		threadId: string;
		userId: string;
		companyId: string;
		contactId: string;
		email: string;
		rebuildHistory: boolean;
	},
) {
	await assertCompanyAccess(tx as Db, input.userId, input.companyId);
	const matchingMessage: Prisma.EmailMessageWhereInput = {
		AND: [
			ownMailMessages(input.userId),
			{ fromEmail: { equals: input.email, mode: "insensitive" } },
		],
	};
	const threads = await tx.emailThread.findMany({
		where: {
			companyId: null,
			contactId: null,
			messages: { some: ownMailMessages(input.userId) },
			OR: [
				{ id: input.threadId },
				...(input.rebuildHistory
					? [{ messages: { some: matchingMessage } }]
					: []),
			],
		},
		select: { id: true, subject: true, lastMessageAt: true },
		take: 1001,
	});
	if (threads.length > 1000)
		throw new BadRequestException(
			"历史邮件超过 1000 封，请关闭历史动态重建后新建",
		);
	if (!threads.some((thread) => thread.id === input.threadId))
		throw new ConflictException("邮件状态已更新，请刷新后重试");
	const linked = await tx.emailThread.updateMany({
		where: {
			id: { in: threads.map((thread) => thread.id) },
			companyId: null,
			contactId: null,
			messages: { some: ownMailMessages(input.userId) },
		},
		data: { companyId: input.companyId, contactId: input.contactId },
	});
	if (linked.count !== threads.length)
		throw new ConflictException("邮件状态已更新，请刷新后重试");
	for (const thread of threads) {
		await tx.activity.upsert({
			where: { emailThreadId: thread.id },
			create: {
				type: ActivityType.EMAIL,
				subject: thread.subject ?? "(no subject)",
				occurredAt: thread.lastMessageAt,
				companyId: input.companyId,
				contactId: input.contactId,
				createdById: input.userId,
				emailThreadId: thread.id,
				meta: { source: "mail-customer-create" },
			},
			update: { companyId: input.companyId, contactId: input.contactId },
		});
	}
	const latest = new Date(
		Math.max(...threads.map((thread) => thread.lastMessageAt.getTime())),
	);
	await new ActivityStampService(tx as Db).touch(
		{ companyId: input.companyId, contactId: input.contactId },
		latest,
		tx,
	);
}
