import { randomUUID } from "node:crypto";
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import { lstat, mkdir, realpath, unlink } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type { Readable } from "node:stream";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BadRequestException } from "@nestjs/common";
import busboy from "busboy";
import { importFormat, MAX_IMPORT_BYTES } from "./mail-import.contracts";

function repositoryRoot() {
	let directory = resolve(process.cwd());
	for (;;) {
		const manifest = join(directory, "package.json");
		if (existsSync(manifest)) {
			const configuration = JSON.parse(readFileSync(manifest, "utf8"));
			if (configuration.workspaces) return directory;
		}
		const parent = dirname(directory);
		if (parent === directory)
			throw new Error("Cannot locate import storage root.");
		directory = parent;
	}
}
export function importStorageRoot() {
	return resolve(
		process.env.MAIL_IMPORT_STORAGE_DIR ||
			join(repositoryRoot(), ".data", "mail-imports"),
	);
}
export function importStoragePath(
	storageKey: string,
	root = importStorageRoot(),
) {
	if (
		!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
			storageKey,
		)
	)
		throw new BadRequestException("Invalid import storage key.");
	const target = resolve(root, storageKey);
	if (dirname(target) !== resolve(root))
		throw new BadRequestException("Invalid import storage path.");
	return target;
}
export async function verifiedImportPath(storageKey: string) {
	const root = await realpath(importStorageRoot());
	const target = importStoragePath(storageKey, root);
	const information = await lstat(target);
	if (!information.isFile() || information.isSymbolicLink())
		throw new BadRequestException("Import storage is not a regular file.");
	if ((await realpath(target)) !== target)
		throw new BadRequestException("Invalid import storage path.");
	return target;
}
export async function deleteImportStorage(storageKey: string) {
	const target = importStoragePath(storageKey);
	try {
		const information = await lstat(target);
		if (!information.isFile() || information.isSymbolicLink())
			throw new BadRequestException("Import storage is not a regular file.");
		await unlink(target);
	} catch (error) {
		if (
			!(
				error &&
				typeof error === "object" &&
				"code" in error &&
				error.code === "ENOENT"
			)
		)
			throw error;
	}
	try {
		await lstat(target);
		throw new Error("Import storage cleanup did not complete.");
	} catch (error) {
		if (
			!(
				error &&
				typeof error === "object" &&
				"code" in error &&
				error.code === "ENOENT"
			)
		)
			throw error;
	}
}

export async function receiveImportUpload(
	request: Readable,
	headers: Record<string, string | string[] | undefined>,
	storageKey = randomUUID(),
) {
	await mkdir(importStorageRoot(), { recursive: true });
	const target = importStoragePath(storageKey);
	let filename = "";
	let size = 0;
	let failure: Error | undefined;
	let transfer: Promise<void> | undefined;
	const parser = busboy({
		headers,
		defParamCharset: "utf8",
		limits: { files: 1, fields: 0, fileSize: MAX_IMPORT_BYTES, parts: 2 },
	});
	parser.on("file", (field, stream, information) => {
		if (field !== "file" || filename) {
			failure = new BadRequestException(
				"Upload one file using the file field.",
			);
			stream.resume();
			return;
		}
		filename = basename(information.filename).slice(0, 255);
		try {
			importFormat(filename);
		} catch (error) {
			failure = error instanceof Error ? error : new Error(String(error));
		}
		stream.on("limit", () => {
			failure = new BadRequestException(
				"Import files must be no larger than 2 GB.",
			);
		});
		const counter = new Transform({
			transform(chunk: Buffer, _encoding, done) {
				size += chunk.length;
				if (size > MAX_IMPORT_BYTES)
					return done(
						new BadRequestException(
							"Import files must be no larger than 2 GB.",
						),
					);
				done(null, chunk);
			},
		});
		transfer = pipeline(
			stream,
			counter,
			createWriteStream(target, { flags: "wx", mode: 0o600 }),
		).catch((error: unknown) => {
			failure = error instanceof Error ? error : new Error(String(error));
		});
	});
	parser.on("filesLimit", () => {
		failure = new BadRequestException("Upload one file only.");
	});
	parser.on("partsLimit", () => {
		failure = new BadRequestException("Upload one file only.");
	});
	parser.on("fieldsLimit", () => {
		failure = new BadRequestException(
			"Use the options query parameter for import settings.",
		);
	});
	try {
		await pipeline(request, parser);
		await transfer;
		if (failure) throw failure;
		if (!filename || !size)
			throw new BadRequestException("The uploaded file is empty.");
		return { storageKey, filename, size, format: importFormat(filename) };
	} catch (error) {
		await transfer;
		await deleteImportStorage(storageKey);
		throw error;
	}
}
