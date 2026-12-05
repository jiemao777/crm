import { z } from "zod";

export const mailImportOptions = z.object({
	mailboxAccountId: z.string().min(1).nullable().default(null),
	folderId: z.string().min(1).nullable().default(null),
	skipAutomation: z.boolean().default(true),
	skipRules: z.boolean().default(true),
	autoCreate: z.literal(false).default(false),
});
export const mailImportId = z.object({ id: z.string().min(1) });
export const mailImportAction = mailImportId.extend({
	version: z.number().int().min(0),
});
export const mailImportEntriesInput = mailImportId.extend({
	cursor: z.number().int().min(0).optional(),
	limit: z.number().int().min(1).max(100).default(50),
});
export const mailImportListPageInput = z.object({
	cursor: z.string().min(1).max(200).optional(),
	limit: z.number().int().min(1).max(100).default(20),
});
export type MailImportListPageInput = z.infer<typeof mailImportListPageInput>;
export type MailImportOptions = z.infer<typeof mailImportOptions>;
export type MailImportFormat = "EML" | "ZIP" | "PST" | "MBOX";
export const MAX_IMPORT_BYTES = 2 * 1024 ** 3;
export const MAX_MESSAGE_BYTES = 50 * 1024 ** 2;
export const MAX_USER_STORAGE_BYTES = 4 * 1024 ** 3;
export const MAX_IMPORT_ENTRIES = 100_000;

export function importFormat(filename: string): MailImportFormat {
	const extension = filename.split(".").pop()?.toUpperCase();
	if (
		extension === "EML" ||
		extension === "ZIP" ||
		extension === "PST" ||
		extension === "MBOX"
	)
		return extension;
	throw new Error("Choose an EML, ZIP of EML files, PST, or MBOX file.");
}
