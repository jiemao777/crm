import type { Prisma } from "@crm/db";
import { z } from "zod";
import {
	customerDocumentFolderManifest,
	persistCustomerDocumentFolders,
} from "./customer-document-folders";
import { customerDocumentName } from "./customer-documents.contracts";

const identifier = z
	.string()
	.min(1)
	.max(100)
	.refine((value) => value.trim() === value);
const documentProvenance = z.discriminatedUnion("source", [
	z.object({ source: z.literal("MANUAL") }).strict(),
	z
		.object({
			source: z.literal("MAIL"),
			sourceAttachmentId: identifier,
			archiveRequestId: z.uuidv4().toLowerCase().optional(),
		})
		.strict(),
	z
		.object({ source: z.literal("SALES_ORDER"), sourceOrderId: identifier })
		.strict(),
]);
export type CustomerDocumentProvenance = z.input<typeof documentProvenance>;

function provenanceData(raw: CustomerDocumentProvenance) {
	const input = documentProvenance.parse(raw);
	return {
		source: input.source,
		sourceAttachmentId:
			input.source === "MAIL" ? input.sourceAttachmentId : null,
		sourceOrderId: input.source === "SALES_ORDER" ? input.sourceOrderId : null,
		archiveRequestId:
			input.source === "MAIL" ? (input.archiveRequestId ?? null) : null,
	};
}

const uploadedDocument = z
	.object({
		companyId: identifier,
		folderId: identifier.nullable(),
		uploadedById: identifier,
		name: customerDocumentName,
		contentType: z
			.string()
			.min(1)
			.max(255)
			.regex(/^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/),
		byteSize: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
		sha256: z.string().regex(/^[0-9a-f]{64}$/),
		storageKey: z
			.string()
			.regex(
				/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
			),
	})
	.strict();

export async function persistUploadedCustomerDocument(
	tx: Pick<
		Prisma.TransactionClient,
		"customerDocumentFolder" | "customerDocument"
	>,
	raw: z.input<typeof uploadedDocument>,
	provenance: CustomerDocumentProvenance = { source: "MANUAL" },
) {
	const input = uploadedDocument.parse(raw);
	const source = provenanceData(provenance);
	if (input.folderId !== null) {
		const folder = await tx.customerDocumentFolder.findFirst({
			where: { id: input.folderId, companyId: input.companyId },
			select: { id: true },
		});
		if (!folder) throw new Error("Document folder does not belong to customer");
	}
	return tx.customerDocument.create({
		data: {
			...input,
			...source,
			byteSize: BigInt(input.byteSize),
			status: "READY",
		},
		select: { id: true, name: true, version: true },
	});
}

export async function findCommittedCustomerDocumentUpload(
	db: Pick<Prisma.TransactionClient, "customerDocument">,
	raw: z.input<typeof uploadedDocument>,
	provenance: CustomerDocumentProvenance = { source: "MANUAL" },
) {
	const input = uploadedDocument.parse(raw);
	const source = provenanceData(provenance);
	const row = await db.customerDocument.findUnique({
		where: { storageKey: input.storageKey },
		select: {
			id: true,
			companyId: true,
			folderId: true,
			uploadedById: true,
			name: true,
			contentType: true,
			byteSize: true,
			sha256: true,
			status: true,
			version: true,
			source: true,
			sourceAttachmentId: true,
			sourceOrderId: true,
			archiveRequestId: true,
		},
	});
	if (!row) return null;
	if (
		row.companyId !== input.companyId ||
		row.folderId !== input.folderId ||
		row.uploadedById !== input.uploadedById ||
		row.name !== input.name ||
		row.contentType !== input.contentType ||
		row.byteSize !== BigInt(input.byteSize) ||
		row.sha256 !== input.sha256 ||
		row.source !== source.source ||
		row.sourceAttachmentId !== source.sourceAttachmentId ||
		row.sourceOrderId !== source.sourceOrderId ||
		row.archiveRequestId !== source.archiveRequestId ||
		row.status !== "READY"
	)
		throw new Error("Document upload receipt does not match stored metadata");
	return { id: row.id, name: row.name, version: row.version };
}

export async function persistUploadedCustomerDocumentFolder(
	tx: Pick<
		Prisma.TransactionClient,
		"customerDocumentFolder" | "customerDocument"
	>,
	companyId: string,
	uploadedById: string,
	files: Array<{
		relativePath: string;
		contentType: string;
		byteSize: number;
		sha256: string;
		storageKey: string;
	}>,
	baseFolderId: string | null = null,
) {
	const manifest = customerDocumentFolderManifest(
		files.map((file) => file.relativePath),
	);
	const uploads = files.map((file, index) =>
		uploadedDocument.parse({
			companyId,
			uploadedById,
			folderId: null,
			name: manifest.files[index]?.name,
			contentType: file.contentType,
			byteSize: file.byteSize,
			sha256: file.sha256,
			storageKey: file.storageKey,
		}),
	);
	if (new Set(uploads.map((file) => file.storageKey)).size !== uploads.length)
		throw new Error("Duplicate document storage keys");
	const directories = await persistCustomerDocumentFolders(
		tx,
		companyId,
		files.map((file) => file.relativePath),
		baseFolderId,
	);
	const created: Array<{
		id: string;
		name: string;
		version: number;
		relativePath: string;
	}> = [];
	for (const [index, directory] of directories.entries()) {
		const upload = uploads[index];
		if (!upload) throw new Error("Document folder upload is missing");
		const document = await persistUploadedCustomerDocument(tx, {
			...upload,
			folderId: directory.folderId,
		});
		created.push({ ...document, relativePath: directory.relativePath });
	}
	return created;
}
