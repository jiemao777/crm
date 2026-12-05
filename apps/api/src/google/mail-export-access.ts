import type { Db } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";

export const mailExportSources = {
	syncedByUserId: true,
	syncs: { select: { userId: true, mailboxAccountId: true } },
} as const;

export function mailExportWhere(userId: string) {
	return { AND: [readableMailMessages(userId)] };
}

export async function requireMailExport(
	db: Db,
	userId: string,
	message: {
		syncedByUserId: string | null;
		syncs: { userId: string; mailboxAccountId: string | null }[];
	},
) {
	if (
		message.syncedByUserId === userId ||
		message.syncs.some((sync) => sync.userId === userId)
	)
		return "mailbox_owner" as const;
	const access = new AccessService(db);
	for (const sync of message.syncs) {
		try {
			if (sync.mailboxAccountId)
				await assertMailboxAccount(
					db,
					userId,
					sync.mailboxAccountId,
					"download",
				);
			else await access.assertMailbox(userId, sync.userId, "download");
			return "mailbox_grant" as const;
		} catch (error) {
			if (
				!(
					error instanceof ForbiddenException ||
					error instanceof NotFoundException
				)
			)
				throw error;
		}
	}
	throw new NotFoundException("邮件不存在或没有导出权限");
}
