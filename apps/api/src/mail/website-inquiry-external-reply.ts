import type { Db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { NormalizedMailMessage } from "./mail-ingestion.service";

export async function completeExternalWebsiteInquiryReply(
	db: Db,
	source: "zoho" | "gmail",
	userId: string,
	messageId: string,
	message: NormalizedMailMessage,
) {
	const recipients = message.recipients.map(({ email }) =>
		email.trim().toLowerCase(),
	);
	const directRecipients = message.recipients.flatMap(({ email, kind }) =>
		kind === "bcc" ? [] : [email.trim().toLowerCase()],
	);
	if (!directRecipients.length) return;
	await db.$transaction(async (tx) => {
		const matches = await tx.$queryRaw<
			{
				messageId: string;
				customer: string | null;
				direct: boolean;
				includesNotice: boolean;
			}[]
		>`
			SELECT i."messageId", lower(i."customerEmail") AS customer,
				COALESCE(original.id=reply."replyParentId",FALSE) AS direct,
				(
					lower(original."fromEmail")=ANY(${recipients}::text[])
					OR COALESCE(lower(settings."contactSender")=ANY(${recipients}::text[]),FALSE)
					OR COALESCE(lower(settings."inquirySender")=ANY(${recipients}::text[]),FALSE)
				) AS "includesNotice"
			FROM "emailMessage" reply
			LEFT JOIN "emailMessage" parent ON parent.id=reply."replyParentId"
			JOIN "emailMessage" original ON (
				original."threadId"=reply."threadId" OR original."threadId"=parent."threadId"
			)
			JOIN "websiteInquiry" i ON i."messageId"=original.id
			LEFT JOIN "websiteInquirySettings" settings ON settings.id=${WORKSPACE_ID}
			WHERE reply.id=${messageId} AND original."deletedAt" IS NULL
				AND (original.id=reply."replyParentId" OR lower(i."customerEmail")=ANY(${directRecipients}::text[]))
			ORDER BY direct DESC, i."messageId"
			LIMIT 2
		`;
		const match = matches[0];
		if (
			!match ||
			(matches.length > 1 && !match.direct) ||
			!match.customer ||
			!directRecipients.includes(match.customer) ||
			match.includesNotice
		)
			return;
		const [result] = await tx.$queryRaw<{ completed: boolean }[]>`
			SELECT complete_website_inquiry_reply(
				${match.messageId}, ${userId}, ${message.sentAt}::timestamp(3), ${match.customer}, TRUE, NULL
			) AS completed
		`;
		if (result?.completed)
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "websiteInquiry.REPLIED_EXTERNAL",
					targetId: match.messageId,
					after: {
						status: "REPLIED",
						ownerId: userId,
						source,
						messageId,
						firstReplyAt: message.sentAt.toISOString(),
					},
				},
			});
	});
}
