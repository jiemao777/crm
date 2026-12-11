import { Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";
import { normaliseMessageId } from "../google/mime";
import type { DeliverySnapshot } from "./mail-delivery";

type LockedInquiry = {
	messageId: string;
	ownerId: string | null;
	status: string;
	customerEmail: string | null;
	fromEmail: string;
	mailbox: string | null;
};

export async function bindWebsiteInquiryReply(
	tx: Prisma.TransactionClient,
	snapshot: DeliverySnapshot,
	userId: string,
) {
	if (snapshot.composeMode === "FORWARD") return;
	const reference =
		snapshot.inReplyTo ?? snapshot.references?.match(/<[^>]+>/g)?.at(-1);
	if (!snapshot.originMessageId && !reference && !snapshot.threadId) return;
	const rfc = reference ? normaliseMessageId(reference) : null;
	const match = snapshot.originMessageId
		? Prisma.sql`i."messageId" = ${snapshot.originMessageId}`
		: rfc
			? Prisma.sql`("mail_normalize_message_id"(m."rfcMessageId") = ${rfc} OR "mail_normalize_message_id"(m."originalRfcMessageId") = ${rfc})
				AND (${snapshot.threadId}::text IS NULL OR m."threadId" = ${snapshot.threadId})`
			: Prisma.sql`m."threadId" = ${snapshot.threadId}`;
	const rows = await tx.$queryRaw<LockedInquiry[]>`
		SELECT i."messageId", i."ownerId", i.status, i."customerEmail", m."fromEmail", a.email AS mailbox
		FROM "websiteInquiry" i JOIN "emailMessage" m ON m.id = i."messageId"
		LEFT JOIN "mailboxAccount" a ON a.id = i."sourceAccountId"
		WHERE ${match} ORDER BY i."messageId" LIMIT 2 FOR UPDATE OF i`;
	const form = rows[0];
	if (!form) return;
	if (rows.length !== 1 || (!snapshot.originMessageId && !rfc))
		throw new ConflictException("请从具体的询盘邮件发起回复。");
	if (form.ownerId !== userId || !["ASSIGNED", "REPLIED"].includes(form.status))
		throw new ConflictException("询盘归属已变更，请刷新邮件。");
	const to = snapshot.to.map((address) => address.email.toLowerCase());
	const customer =
		form.customerEmail?.toLowerCase() ?? (to.length === 1 ? to[0] : null);
	const notificationAddress = form.fromEmail.toLowerCase();
	if (
		!customer ||
		!to.includes(customer) ||
		customer === form.mailbox?.toLowerCase() ||
		[...snapshot.to, ...snapshot.cc, ...snapshot.bcc].some(
			(address) => address.email.toLowerCase() === notificationAddress,
		)
	)
		throw new ConflictException("请核对真实客户邮箱，并移除官网通知发件地址。");
	snapshot.websiteInquiryEmail = customer;
	snapshot.originMessageId = form.messageId;
	snapshot.composeMode = "REPLY";
}
