import type { Db, Prisma } from "@crm/db";
import { db as rawDatabase } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { currentAccess } from "../access/access-context";

export async function hasPrivateMail(
	db: Db,
	anchor: Prisma.EmailThreadWhereInput,
	userId?: string,
): Promise<boolean> {
	const context = currentAccess();
	const probe = context ? rawDatabase : db;
	const hidden = await probe.emailMessage.findFirst({
		where: {
			thread: anchor,
			NOT: context?.scopes.EmailMessage ?? readableMailMessages(userId),
		},
		select: { id: true },
	});
	return hidden !== null;
}
