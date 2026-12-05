import { z } from "zod";

const id = z.string().trim().min(1).max(100);

export const customerDocumentFileType = z.enum([
	"DOCUMENT",
	"SPREADSHEET",
	"AUDIO",
	"IMAGE",
	"VIDEO",
	"ARCHIVE",
	"OTHER",
]);

export const customerDocumentSource = z.enum(["MANUAL", "MAIL", "SALES_ORDER"]);

export const customerDocumentUploadInput = z
	.object({
		companyId: id,
		folderId: id.nullable().default(null),
	})
	.strict();

export const customerDocumentMailArchiveInput = customerDocumentUploadInput
	.extend({
		attachmentId: id,
		requestId: z
			.uuidv4()
			.toLowerCase()
			.default(() => crypto.randomUUID()),
	})
	.strict();

export const customerDocumentListInput = z
	.object({
		companyId: id,
		folderId: id.nullable().optional(),
		folderPage: z.number().int().min(1).max(100000).default(1),
		q: z.string().trim().max(255).default(""),
		fileType: customerDocumentFileType.optional(),
		source: customerDocumentSource.optional(),
		createdFrom: z.iso.datetime({ offset: true }).optional(),
		createdBefore: z.iso.datetime({ offset: true }).optional(),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(20),
	})
	.strict()
	.refine(
		(input) =>
			!input.createdFrom ||
			!input.createdBefore ||
			Date.parse(input.createdFrom) < Date.parse(input.createdBefore),
		{ message: "日期范围无效", path: ["createdBefore"] },
	);

export const customerDocumentIdInput = z
	.object({
		companyId: id,
		documentId: id,
	})
	.strict();

export const customerDocumentDeleteInput = customerDocumentIdInput
	.extend({
		version: z.number().int().positive().max(2147483646),
	})
	.strict();

export const customerDocumentMoveInput = z
	.object({
		companyId: id,
		folderId: id.nullable(),
		documents: z
			.array(
				z
					.object({
						id,
						version: z.number().int().positive().max(2147483646),
					})
					.strict(),
			)
			.min(1)
			.max(200),
	})
	.strict()
	.refine(
		(input) =>
			new Set(input.documents.map((document) => document.id)).size ===
			input.documents.length,
		{ message: "不能重复选择同一文档", path: ["documents"] },
	);

export const customerDocumentSelectionInput = z
	.object({
		companyId: id,
		documentIds: z.array(id).min(1).max(200),
	})
	.strict()
	.refine(
		(input) => new Set(input.documentIds).size === input.documentIds.length,
		{ message: "不能重复选择同一文档", path: ["documentIds"] },
	);

export const customerDocumentBundleInput = z
	.object({
		companyId: id,
		documents: z
			.array(
				z
					.object({ id, version: z.number().int().positive().max(2147483646) })
					.strict(),
			)
			.min(1)
			.max(200),
	})
	.strict()
	.refine(
		(input) =>
			new Set(input.documents.map((document) => document.id)).size ===
			input.documents.length,
		{ message: "不能重复选择同一文档", path: ["documents"] },
	);

export const customerDocumentName = z
	.string()
	.trim()
	.min(1)
	.max(255)
	.refine(
		(value) =>
			![...value].some((character) => {
				const code = character.charCodeAt(0);
				return (
					code <= 31 || code === 127 || character === "/" || character === "\\"
				);
			}) &&
			value !== "." &&
			value !== "..",
		"文件名称不能包含路径或控制字符",
	);
