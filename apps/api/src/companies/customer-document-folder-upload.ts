import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import busboy from "busboy";
import {
	customerDocumentFolderManifest,
	customerDocumentRelativePath,
} from "./customer-document-folders";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocumentStream,
} from "./customer-document-storage";

export async function receiveCustomerDocumentFolderUpload(
	request: Readable,
	headers: Record<string, string | string[] | undefined>,
	root: string,
	limits: { maxFiles: number; maxFileBytes: number; maxTotalBytes: number },
	signal?: AbortSignal,
) {
	if (
		Object.values(limits).some(
			(value) => !Number.isSafeInteger(value) || value < 1,
		)
	)
		throw new Error("Invalid document folder upload limits");
	const parser = busboy({
		headers,
		preservePath: true,
		defParamCharset: "utf8",
		limits: {
			files: limits.maxFiles,
			fields: 0,
			parts: limits.maxFiles + 1,
			fileSize: limits.maxFileBytes,
		},
	});
	const files: Array<
		Awaited<ReturnType<typeof writeCustomerDocumentStream>> & {
			relativePath: string;
			contentType: string;
		}
	> = [];
	const transfers: Promise<void>[] = [];
	const streams: Readable[] = [];
	let total = 0;
	let failure: unknown;
	parser.on("file", (field, stream, information) => {
		streams.push(stream);
		stream.on("error", (error: Error) => {
			failure ??= error;
		});
		try {
			if (field !== "file")
				throw new Error("Upload files using the file field");
			customerDocumentRelativePath(information.filename);
		} catch (error) {
			failure ??= error;
			stream.resume();
			return;
		}
		stream.on("limit", () => {
			failure ??= new Error("Document exceeds upload limit");
		});
		async function* counted() {
			for await (const chunk of stream) {
				total += Buffer.byteLength(chunk);
				if (total > limits.maxTotalBytes)
					throw new Error("Document exceeds total upload limit");
				yield chunk;
			}
		}
		transfers.push(
			writeCustomerDocumentStream(
				root,
				Readable.from(counted()),
				limits.maxFileBytes,
				signal,
			)
				.then((stored) => {
					files.push({
						...stored,
						relativePath: information.filename,
						contentType: information.mimeType,
					});
				})
				.catch((error: unknown) => {
					failure ??= error;
					parser.destroy(
						error instanceof Error ? error : new Error("Folder upload failed"),
					);
				}),
		);
	});
	for (const event of ["filesLimit", "fieldsLimit", "partsLimit"] as const)
		parser.on(event, () => {
			failure ??= new Error("Upload folder exceeds multipart limits");
		});
	try {
		await pipeline(request, parser, { signal });
		await Promise.all(transfers);
		if (failure) throw failure;
		signal?.throwIfAborted();
		customerDocumentFolderManifest(files.map((file) => file.relativePath));
		return files;
	} catch (error) {
		for (const stream of streams)
			if (!stream.destroyed)
				stream.destroy(
					error instanceof Error ? error : new Error("Folder upload failed"),
				);
		await Promise.all(transfers);
		const cleanup = await Promise.allSettled(
			files.map((file) => deleteCustomerDocumentStorage(root, file.storageKey)),
		);
		const failed = cleanup.filter((result) => result.status === "rejected");
		if (failed.length)
			throw new AggregateError(
				[error, ...failed.map((result) => result.reason)],
				"Folder upload cleanup failed",
			);
		throw error;
	}
}
