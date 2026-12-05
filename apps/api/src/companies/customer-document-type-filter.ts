import type { Prisma } from "@crm/db";
import type { z } from "zod";
import type { customerDocumentFileType } from "./customer-documents.contracts";

type FileType = z.infer<typeof customerDocumentFileType>;
const extensions: Record<Exclude<FileType, "OTHER">, string[]> = {
	DOCUMENT: ["pdf", "doc", "docx", "odt", "rtf", "txt", "html", "htm"],
	SPREADSHEET: ["xls", "xlsx", "ods", "csv", "tsv"],
	AUDIO: ["mp3", "wav", "ogg", "flac", "m4a", "aac"],
	IMAGE: [
		"jpg",
		"jpeg",
		"png",
		"gif",
		"webp",
		"svg",
		"bmp",
		"tif",
		"tiff",
		"heic",
	],
	VIDEO: ["mp4", "webm", "mov", "avi", "mkv", "mpeg", "mpg"],
	ARCHIVE: ["zip", "rar", "7z", "gz", "tar", "bz2", "xz"],
};
const mimeTypes: Partial<Record<FileType, string[]>> = {
	DOCUMENT: [
		"application/pdf",
		"application/msword",
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		"application/vnd.oasis.opendocument.text",
		"application/rtf",
		"text/plain",
		"text/html",
	],
	SPREADSHEET: [
		"text/csv",
		"text/tab-separated-values",
		"application/vnd.ms-excel",
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		"application/vnd.oasis.opendocument.spreadsheet",
	],
	ARCHIVE: [
		"application/zip",
		"application/x-zip-compressed",
		"application/x-rar-compressed",
		"application/vnd.rar",
		"application/x-7z-compressed",
		"application/gzip",
		"application/x-tar",
		"application/x-bzip2",
		"application/x-xz",
	],
};
function mime(
	type: Exclude<FileType, "OTHER">,
): Prisma.CustomerDocumentWhereInput {
	return mimeTypes[type]
		? { contentType: { in: mimeTypes[type], mode: "insensitive" } }
		: {
				contentType: {
					startsWith: `${type.toLowerCase()}/`,
					mode: "insensitive",
				},
			};
}
const types = Object.keys(extensions) as Exclude<FileType, "OTHER">[];
const knownMime: Prisma.CustomerDocumentWhereInput = { OR: types.map(mime) };
function category(
	type: Exclude<FileType, "OTHER">,
): Prisma.CustomerDocumentWhereInput {
	return {
		OR: [
			mime(type),
			{
				AND: [
					{ NOT: knownMime },
					{
						OR: extensions[type].map((extension) => ({
							name: { endsWith: `.${extension}`, mode: "insensitive" as const },
						})),
					},
				],
			},
		],
	};
}
export function customerDocumentTypeFilter(
	type: FileType,
): Prisma.CustomerDocumentWhereInput {
	return type === "OTHER"
		? { NOT: { OR: types.map(category) } }
		: category(type);
}
