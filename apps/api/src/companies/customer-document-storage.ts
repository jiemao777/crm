import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, realpath, rename, unlink } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { Readable } from "node:stream";

export function customerDocumentStorageRoot(): string | null {
	const configured = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR?.trim();
	return configured ? resolve(configured) : null;
}

export function customerDocumentStoragePath(root: string, key: string): string {
	if (
		!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
			key,
		)
	)
		throw new Error("Invalid document storage key");
	const target = resolve(root, key);
	if (dirname(target) !== resolve(root))
		throw new Error("Invalid document storage path");
	return target;
}

export async function writeCustomerDocument(
	root: string,
	bytes: Uint8Array,
	maxBytes: number,
) {
	if (
		!Number.isSafeInteger(maxBytes) ||
		maxBytes < 1 ||
		bytes.byteLength > maxBytes
	)
		throw new Error("Document exceeds storage limit");
	const snapshot = Buffer.from(bytes);
	await mkdir(root, { recursive: true, mode: 0o700 });
	const canonicalRoot = await realpath(root);
	const key = randomUUID();
	const target = customerDocumentStoragePath(canonicalRoot, key);
	const pending = `${target}.partial`;
	const file = await open(pending, "wx", 0o600);
	try {
		await file.writeFile(snapshot);
		await file.sync();
		await file.close();
		await rename(pending, target);
	} catch (error) {
		await file.close();
		await unlink(pending);
		throw error;
	}
	return {
		storageKey: key,
		byteSize: snapshot.byteLength,
		sha256: createHash("sha256").update(snapshot).digest("hex"),
	};
}

export async function writeCustomerDocumentStream(
	root: string,
	source: Readable,
	maxBytes: number,
	signal?: AbortSignal,
) {
	if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
		throw new Error("Invalid document storage limit");
	signal?.throwIfAborted();
	await mkdir(root, { recursive: true, mode: 0o700 });
	const key = randomUUID();
	const target = customerDocumentStoragePath(await realpath(root), key);
	const pending = `${target}.partial`;
	const file = await open(pending, "wx", 0o600);
	const digest = createHash("sha256");
	let byteSize = 0;
	const abort = () =>
		source.destroy(
			signal?.reason instanceof Error
				? signal.reason
				: new Error("Document upload aborted"),
		);
	signal?.addEventListener("abort", abort, { once: true });
	try {
		signal?.throwIfAborted();
		for await (const value of source) {
			signal?.throwIfAborted();
			if (typeof value !== "string" && !(value instanceof Uint8Array))
				throw new Error("Invalid document upload chunk");
			const bytes = Buffer.from(value);
			if (bytes.length > maxBytes - byteSize)
				throw new Error("Document exceeds storage limit");
			await file.writeFile(bytes);
			digest.update(bytes);
			byteSize += bytes.length;
		}
		signal?.throwIfAborted();
		await file.sync();
		signal?.throwIfAborted();
		await file.close();
		signal?.throwIfAborted();
		await rename(pending, target);
	} catch (error) {
		await file.close();
		await unlink(pending);
		throw error;
	} finally {
		signal?.removeEventListener("abort", abort);
	}
	return { storageKey: key, byteSize, sha256: digest.digest("hex") };
}

export async function readCustomerDocument(
	root: string,
	key: string,
	maxBytes: number,
) {
	if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
		throw new Error("Invalid document storage limit");
	const target = customerDocumentStoragePath(await realpath(root), key);
	const info = await lstat(target);
	if (
		!info.isFile() ||
		info.isSymbolicLink() ||
		info.size > maxBytes ||
		(await realpath(target)) !== target
	)
		throw new Error("Invalid document storage file");
	const file = await open(
		target,
		constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
	);
	try {
		const current = await file.stat();
		if (
			!current.isFile() ||
			current.size > maxBytes ||
			current.dev !== info.dev ||
			current.ino !== info.ino
		)
			throw new Error("Invalid document storage file");
		const bytes = Buffer.alloc(current.size);
		let offset = 0;
		while (offset < bytes.length) {
			const result = await file.read(
				bytes,
				offset,
				bytes.length - offset,
				offset,
			);
			if (!result.bytesRead) throw new Error("Document storage file changed");
			offset += result.bytesRead;
		}
		const after = await file.stat();
		if (after.size !== current.size || after.mtimeMs !== current.mtimeMs)
			throw new Error("Document storage file changed");
		return bytes;
	} finally {
		await file.close();
	}
}

export async function readVerifiedCustomerDocument(
	root: string,
	key: string,
	expected: { byteSize: bigint; sha256: string },
	maxBytes: number,
) {
	if (
		!Number.isSafeInteger(maxBytes) ||
		maxBytes < 1 ||
		expected.byteSize < BigInt(0) ||
		expected.byteSize > BigInt(maxBytes) ||
		!/^[0-9a-f]{64}$/.test(expected.sha256)
	)
		throw new Error("Invalid document integrity metadata");
	const bytes = await readCustomerDocument(root, key, maxBytes);
	if (
		BigInt(bytes.byteLength) !== expected.byteSize ||
		createHash("sha256").update(bytes).digest("hex") !== expected.sha256
	)
		throw new Error("Document integrity check failed");
	return bytes;
}

export async function inspectCustomerDocumentStorageMetadata(
	root: string,
	key: string,
	byteSize: bigint,
) {
	try {
		const target = customerDocumentStoragePath(await realpath(root), key);
		const info = await lstat(target);
		if (
			!info.isFile() ||
			info.isSymbolicLink() ||
			BigInt(info.size) !== byteSize ||
			(await realpath(target)) !== target
		)
			return "INVALID" as const;
		return null;
	} catch (error) {
		if (missingFile(error)) return "MISSING" as const;
		throw error;
	}
}

function missingFile(error: unknown): boolean {
	return (
		!!error &&
		typeof error === "object" &&
		"code" in error &&
		error.code === "ENOENT"
	);
}

export async function deleteCustomerDocumentStorage(root: string, key: string) {
	customerDocumentStoragePath(root, key);
	const target = customerDocumentStoragePath(await realpath(root), key);
	try {
		const info = await lstat(target);
		if (
			!info.isFile() ||
			info.isSymbolicLink() ||
			(await realpath(target)) !== target
		)
			throw new Error("Invalid document storage file");
		await unlink(target);
	} catch (error) {
		if (!missingFile(error)) throw error;
	}
	try {
		await lstat(target);
	} catch (error) {
		if (missingFile(error)) return { deleted: true as const };
		throw error;
	}
	throw new Error("Document storage cleanup did not complete");
}
