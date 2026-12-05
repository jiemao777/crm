import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rmdir, stat, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BadRequestException } from "@nestjs/common";
import archiver from "archiver";
import { withVerifiedCustomerDocumentDownload } from "./customer-document-download";

export async function withVerifiedCustomerDocumentBundle<T>(
	root: string,
	documents: {
		name: string;
		storageKey: string;
		byteSize: bigint;
		sha256: string;
	}[],
	authorizeDelivery: () => Promise<void>,
	consume: (stream: Readable, size: number) => Promise<T>,
	signal?: AbortSignal,
) {
	if (
		!documents.length ||
		documents.length > 200 ||
		documents.some((document) => document.byteSize < BigInt(0)) ||
		documents.reduce(
			(total, document) => total + document.byteSize,
			BigInt(0),
		) > BigInt(256 * 1024 * 1024)
	)
		throw new BadRequestException("每批下载最多200个文档，总大小不超过256MiB");
	signal?.throwIfAborted();
	const directory = await mkdtemp(join(tmpdir(), "crm-document-bundle-"));
	const path = join(directory, "documents.zip");
	const archive = archiver("zip", { store: true });
	archive.on("warning", (error) => archive.destroy(error));
	const completed = pipeline(
		archive,
		createWriteStream(path, { flags: "wx", mode: 0o600 }),
		{ signal },
	);
	void completed.catch(() => {});
	try {
		for (const [index, document] of documents.entries()) {
			signal?.throwIfAborted();
			const filename =
				Array.from(document.name, (character) =>
					character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127
						? "_"
						: character,
				)
					.join("")
					.replace(/[\\/:*?"<>|]/g, "_")
					.replace(/[. ]+$/g, "")
					.slice(0, 180) || "document";
			await withVerifiedCustomerDocumentDownload(
				root,
				document.storageKey,
				document,
				async (stream) => {
					const written = once(archive, "entry", { signal });
					archive.append(stream, {
						name: `${String(index + 1).padStart(3, "0")}-${filename}`,
					});
					await Promise.race([
						written,
						completed.then(() => {
							throw new Error("Document bundle closed before entry completed");
						}),
					]);
				},
				signal,
			);
		}
		await archive.finalize();
		await completed;
		signal?.throwIfAborted();
		await authorizeDelivery();
		signal?.throwIfAborted();
		const stream = createReadStream(path);
		try {
			return await consume(stream, (await stat(path)).size);
		} finally {
			stream.destroy();
		}
	} finally {
		archive.destroy();
		await completed.catch(() => {});
		await unlink(path).catch((error: NodeJS.ErrnoException) => {
			if (error.code !== "ENOENT") throw error;
		});
		await rmdir(directory);
	}
}
