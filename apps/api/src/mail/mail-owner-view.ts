import type { Prisma } from "@crm/db";
import { mailboxAccountCopies, ownMailMessages } from "@crm/db/mail-access";
import { mailCopyDirectionWhere, mailCopyWhere } from "./mail-copy-direction";
import type { MailListInput } from "./mail-list";
import { personalMailWhere } from "./mail-personal-state";
import { type MailFolderContext, mailFolderWhere } from "./mail-search";

export function ownerMailView(
	input: MailListInput,
	ownerId: string,
): Prisma.EmailMessageWhereInput {
	const boxes = input.mailboxes?.filter((box) => box.ownerId === ownerId) ?? [];
	if (input.mailboxes?.length && !boxes.length) return { id: { in: [] } };
	const context: MailFolderContext = {
		access: {
			account: { userId: ownerId },
			zohoMailbox: { userId: ownerId },
			copy: { userId: ownerId },
		},
	};
	const copy: Prisma.EmailMessageSyncWhereInput = boxes.length
		? {
				OR: boxes.map((box) =>
					mailCopyWhere(
						{ ...context, mailboxAccountId: box.id, legacyMailbox: box.legacy },
						ownerId,
						"mine",
					),
				),
			}
		: { userId: ownerId };
	const folder = (value: string) =>
		boxes.length
			? {
					OR: boxes.map((box) =>
						mailFolderWhere(value, {
							...context,
							mailboxAccountId: box.id,
							legacyMailbox: box.legacy,
						}),
					),
				}
			: mailFolderWhere(value, context);
	const filters: Prisma.EmailMessageWhereInput[] = [
		ownMailMessages(ownerId),
		personalMailWhere(
			ownerId,
			input.folder === "crm-trash" || input.state === "trash"
				? "trash"
				: "active",
		),
	];
	if (input.mailboxes?.length)
		filters.push({
			OR: boxes.map((box) => mailboxAccountCopies(box.id, box.legacy)),
		});
	if (input.folder === "inbox")
		filters.push(folder("inbox"), personalMailWhere(ownerId, "unarchived"));
	else if (input.folder === "crm-archive")
		filters.push(personalMailWhere(ownerId, "archived"));
	else if (input.folder !== "all" && input.folder !== "crm-trash")
		filters.push(folder(input.folder));
	if (input.mailDirection === "received" || input.mailDirection === "sent")
		filters.push(
			mailCopyDirectionWhere(
				input.mailDirection === "sent" ? "OUTBOUND" : "INBOUND",
				copy,
			),
		);
	if (input.starredOnly || input.starState === "starred")
		filters.push(personalMailWhere(ownerId, "starred"));
	if (input.starState === "unstarred")
		filters.push(personalMailWhere(ownerId, "unstarred"));
	if (input.unreadOnly || input.readState === "unread")
		filters.push(personalMailWhere(ownerId, "unread"));
	return { AND: filters };
}
