import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises";
import { resolve } from "node:path";

const keyPattern = /^[0-9a-f]{64}$/;

export type ProductImageVariant = "full" | "thumb";

export function productImageStorageRoot(): string | null {
	const configured = process.env.PRODUCT_IMAGE_STORAGE_DIR?.trim();
	return configured ? resolve(configured) : null;
}

export function productImageKey(source: string): string {
	return createHash("sha256").update(source).digest("hex");
}

export function productImageByteKey(bytes: Uint8Array): string {
	return createHash("sha256").update(bytes).digest("hex");
}

export function productImageStoragePath(
	root: string,
	key: string,
	variant: ProductImageVariant,
): string {
	if (!keyPattern.test(key)) throw new Error("Invalid product image key");
	return resolve(root, `${key}.${variant}.jpg`);
}

export async function writeProductImage(
	root: string,
	key: string,
	variant: ProductImageVariant,
	bytes: Uint8Array,
) {
	await mkdir(root, { recursive: true });
	const target = productImageStoragePath(root, key, variant);
	const pending = `${target}.partial`;
	const file = await open(pending, "w", 0o600);
	try {
		await file.write(new Uint8Array(bytes));
		await file.sync();
	} finally {
		await file.close();
	}
	await rename(pending, target);
	return { key, variant, byteSize: bytes.byteLength };
}

export async function readProductImage(
	root: string,
	key: string,
	variant: ProductImageVariant,
) {
	const target = productImageStoragePath(root, key, variant);
	const info = await lstat(target);
	if (!info.isFile() || info.isSymbolicLink())
		throw new Error("Invalid product image file");
	const file = await open(
		target,
		constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
	);
	try {
		const current = await file.stat();
		if (!current.isFile() || current.size !== info.size)
			throw new Error("Invalid product image file");
		const bytes = Buffer.alloc(current.size);
		let offset = 0;
		while (offset < bytes.length) {
			const result = await file.read(
				bytes,
				offset,
				bytes.length - offset,
				offset,
			);
			if (!result.bytesRead) throw new Error("Product image file changed");
			offset += result.bytesRead;
		}
		return bytes;
	} finally {
		await file.close();
	}
}

export async function deleteProductImageFiles(root: string, key: string) {
	for (const variant of ["full", "thumb"] as const) {
		try {
			await unlink(productImageStoragePath(root, key, variant));
		} catch {}
	}
}
