import { z } from "zod";

export const templateScope = z.enum(["PERSONAL", "TEAM"]);
export const libraryListInput = z.object({
	cursor: z.string().min(1).max(100).optional(),
	scope: templateScope.optional(),
});
export const libraryIdInput = z.object({ id: z.string().min(1).max(100) });
export const signatureSaveInput = z.object({
	document: z.unknown(),
	expectedVersion: z.number().int().min(0).nullable().optional(),
});
export const templateSaveInput = z.object({
	id: z.string().min(1).max(100).optional(),
	expectedVersion: z.number().int().min(0).optional(),
	scope: templateScope.optional(),
	name: z.string().trim().min(1).max(120),
	subject: z.string().max(998).default(""),
	document: z.unknown(),
	confirmTeamSharing: z.boolean().optional(),
});
export const templateDeleteInput = libraryIdInput.extend({
	expectedVersion: z.number().int().min(0),
});
export const libraryAssetInput = z.object({
	filename: z.string().trim().min(1).max(255),
	mimeType: z.enum(["image/png", "image/jpeg", "image/gif", "image/webp"]),
	contentBase64: z.string().min(1).max(2_800_000),
	scope: templateScope.optional(),
	confirmTeamSharing: z.boolean().optional(),
});
export const templatePreviewInput = libraryIdInput.extend({
	values: z
		.object({
			customerName: z.string().trim().max(200).optional(),
			companyName: z.string().trim().max(200).optional(),
		})
		.default({}),
});
export type TemplateSaveInput = z.infer<typeof templateSaveInput>;
export type SignatureSaveInput = z.infer<typeof signatureSaveInput>;
export type LibraryAssetInput = z.infer<typeof libraryAssetInput>;
export type TemplatePreviewInput = z.infer<typeof templatePreviewInput>;
