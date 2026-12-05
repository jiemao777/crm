import { z } from "zod";

const pendingArchive = z
	.object({
		requestId: z.uuidv4(),
		folderId: z.string().min(1).nullable(),
	})
	.strict();

export function customerDocumentArchiveRequestKey(
	userId: string,
	companyId: string,
	publicPool: boolean,
	attachmentId: string,
) {
	return `crm:pending-mail-archive:${JSON.stringify([userId, companyId, publicPool, attachmentId])}`;
}

export function readCustomerDocumentArchiveRequest(
	storage: Pick<Storage, "getItem">,
	key: string,
) {
	const value = storage.getItem(key);
	if (value === null) return null;
	const parsed = pendingArchive.safeParse(JSON.parse(value));
	if (!parsed.success)
		throw new Error("Invalid pending attachment archive request");
	return parsed.data;
}

export function saveCustomerDocumentArchiveRequest(
	storage: Pick<Storage, "setItem">,
	key: string,
	request: z.infer<typeof pendingArchive>,
) {
	storage.setItem(key, JSON.stringify(pendingArchive.parse(request)));
}
