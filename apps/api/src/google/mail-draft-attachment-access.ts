import { createHash } from "node:crypto";
import type { Db, Prisma } from "@crm/db";
import { downloadableMailMessages } from "@crm/db/mail-access";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";

export async function assertMailDraftAttachmentSources(
	client: Db | Prisma.TransactionClient,
	userId: string,
	draft: {
		senderAccountId?: string | null;
		senderOwnerId?: string | null;
		originMessageId?: string | null;
		composeMode?: string;
		attachments: {
			filename: string;
			size: number;
			content: Uint8Array;
			contentId?: string | null;
			sourceMessageId?: string | null;
		}[];
	},
) {
	const sourceIds = new Set(
		draft.attachments.flatMap((file) =>
			file.sourceMessageId ? [file.sourceMessageId] : [],
		),
	);
	if (
		draft.originMessageId &&
		draft.attachments.some((file) => !file.sourceMessageId)
	) {
		const source = await client.emailMessage.findFirst({
			where: { id: draft.originMessageId },
			select: {
				attachments: {
					select: {
						filename: true,
						size: true,
						content: true,
						contentId: true,
					},
				},
			},
		});
		if (!source)
			throw new NotFoundException(
				"The original attachment source is no longer accessible.",
			);
		const digest = (content: Uint8Array) =>
			createHash("sha256").update(content).digest("hex");
		if (
			draft.attachments.some(
				(file) =>
					!file.sourceMessageId &&
					source.attachments.some(
						(original) =>
							original.filename === file.filename &&
							(original.size === null || original.size === file.size) &&
							(!original.content ||
								digest(original.content) === digest(file.content)),
					),
			)
		)
			sourceIds.add(draft.originMessageId);
	}
	if (!sourceIds.size) return;
	const access = new AccessService(client as Db);
	await access.assert(userId, "mail", "download");
	if (draft.senderAccountId)
		await assertMailboxAccount(
			client,
			userId,
			draft.senderAccountId,
			"download",
		);
	else if (draft.senderOwnerId && draft.senderOwnerId !== userId)
		await access.assertMailbox(userId, draft.senderOwnerId, "download");
	const effective = await access.effective(userId);
	const grants = effective.enabled
		? await client.accessMailboxGrant.findMany({
				where: { recipientId: userId, canRead: true, canDownload: true },
				select: { ownerId: true },
			})
		: await client.mailboxShare.findMany({
				where: { recipientId: userId },
				select: { ownerId: true },
			});
	const count = await client.emailMessage.count({
		where: {
			id: { in: [...sourceIds] },
			AND: [
				downloadableMailMessages(
					userId,
					grants.map((grant) => grant.ownerId),
				),
			],
		},
	});
	if (count !== sourceIds.size)
		throw new ForbiddenException(
			"Downloading the original attachments is no longer authorized.",
		);
}
