import type { UUID } from "node:crypto";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import busboy from "busboy";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocumentStream,
} from "./customer-document-storage";
import { customerDocumentName } from "./customer-documents.contracts";

export async function receiveCustomerDocumentUpload(
	request: Readable,
	headers: Record<string, string | string[] | undefined>,
	root: string,
	maxBytes: number,
	signal?: AbortSignal,
	storageKey?: UUID,
) {
	if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
		throw new Error("Invalid document upload limit");
	const streamLimit = storageKey ? maxBytes + 1 : maxBytes;
	const parser = busboy({
		headers,
		limits: {
			files: 1,
			fields: 0,
			parts: 2,
			fileSize: streamLimit,
		},
		preservePath: true,
		defParamCharset: "utf8",
	});
	let seen = false;
	let failure: unknown;
	let transfer: Promise<void> | undefined;
	let current: Readable | undefined;
	let uploaded:
		| Awaited<ReturnType<typeof writeCustomerDocumentStream>>
		| undefined;
	let name = "";
	let contentType = "application/octet-stream";
	parser.on("file", (field, stream, information) => {
		if (seen || field !== "file") {
			failure = new Error("Upload one document using the file field");
			stream.resume();
			return;
		}
		seen = true;
		const parsed = customerDocumentName.safeParse(information.filename);
		if (!parsed.success) {
			failure = new Error("Invalid document filename");
			stream.resume();
			return;
		}
		name = parsed.data;
		contentType = information.mimeType;
		current = stream;
		stream.on("error", (error: Error) => {
			failure = error;
		});
		stream.on("limit", () => {
			failure = new Error("Document exceeds upload limit");
		});
		transfer = writeCustomerDocumentStream(
			root,
			stream,
			streamLimit,
			signal,
			storageKey,
		)
			.then((value) => {
				uploaded = value;
			})
			.catch((error: unknown) => {
				failure = error;
			});
	});
	parser.on("filesLimit", () => {
		failure = new Error("Upload one document only");
	});
	parser.on("fieldsLimit", () => {
		failure = new Error("Document upload fields are not accepted");
	});
	parser.on("partsLimit", () => {
		failure = new Error("Upload one document only");
	});
	try {
		await pipeline(request, parser, { signal });
		await transfer;
		if (failure) throw failure;
		if (!uploaded) throw new Error("Document upload is missing");
		return { ...uploaded, name, contentType };
	} catch (error) {
		current?.destroy(
			error instanceof Error ? error : new Error("Document upload failed"),
		);
		await transfer;
		if (uploaded)
			await deleteCustomerDocumentStorage(root, uploaded.storageKey);
		throw error;
	}
}
