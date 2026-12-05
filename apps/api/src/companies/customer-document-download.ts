import { createHash } from "node:crypto";
import { constants } from "node:fs";
import {
	lstat,
	mkdtemp,
	open,
	realpath,
	rmdir,
	unlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { customerDocumentStoragePath } from "./customer-document-storage";

export function isMissingDocumentFile(error: unknown): boolean {
	return Boolean(
		error &&
			typeof error === "object" &&
			"code" in error &&
			(error as { code?: unknown }).code === "ENOENT",
	);
}

export async function withVerifiedCustomerDocumentDownload<T>(
	root: string,
	key: string,
	expected: { byteSize: bigint; sha256: string },
	consume: (stream: Readable, size: number) => Promise<T>,
	signal?: AbortSignal,
) {
	signal?.throwIfAborted();
	if (
		expected.byteSize < BigInt(0) ||
		expected.byteSize > BigInt(Number.MAX_SAFE_INTEGER) ||
		!/^[0-9a-f]{64}$/.test(expected.sha256)
	)
		throw new Error("Invalid document integrity metadata");
	const size = Number(expected.byteSize);
	const target = customerDocumentStoragePath(await realpath(root), key);
	const info = await lstat(target);
	if (
		!info.isFile() ||
		info.isSymbolicLink() ||
		info.size !== size ||
		(await realpath(target)) !== target
	)
		throw new Error("Invalid document storage file");
	const original = await open(
		target,
		constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
	);
	let directory: string | undefined;
	try {
		const before = await original.stat();
		if (
			!before.isFile() ||
			before.size !== size ||
			before.dev !== info.dev ||
			before.ino !== info.ino
		)
			throw new Error("Invalid document storage file");
		directory = await mkdtemp(join(tmpdir(), "crm-document-download-"));
		const snapshotPath = join(directory, "snapshot");
		const snapshot = await open(snapshotPath, "wx+", 0o600);
		let linked = true;
		try {
			await unlink(snapshotPath);
			linked = false;
			const digest = createHash("sha256");
			const buffer = Buffer.alloc(64 * 1024);
			let position = 0;
			while (position < size) {
				signal?.throwIfAborted();
				const { bytesRead } = await original.read(
					buffer,
					0,
					Math.min(buffer.length, size - position),
					position,
				);
				if (!bytesRead) throw new Error("Document storage file changed");
				const chunk = buffer.subarray(0, bytesRead);
				await snapshot.writeFile(chunk);
				digest.update(chunk);
				position += bytesRead;
			}
			const after = await original.stat();
			signal?.throwIfAborted();
			if (
				after.size !== before.size ||
				after.mtimeMs !== before.mtimeMs ||
				digest.digest("hex") !== expected.sha256
			)
				throw new Error("Document integrity check failed");
			const stream = Readable.from(
				(async function* () {
					let offset = 0;
					while (offset < size) {
						signal?.throwIfAborted();
						const chunk = Buffer.alloc(Math.min(64 * 1024, size - offset));
						const { bytesRead } = await snapshot.read(
							chunk,
							0,
							chunk.length,
							offset,
						);
						if (!bytesRead)
							throw new Error("Document download snapshot is incomplete");
						offset += bytesRead;
						yield chunk.subarray(0, bytesRead);
					}
				})(),
			);
			try {
				return await consume(stream, size);
			} finally {
				stream.destroy();
			}
		} finally {
			await snapshot.close();
			if (linked) await unlink(snapshotPath);
		}
	} finally {
		await original.close();
		if (directory) await rmdir(directory);
	}
}
