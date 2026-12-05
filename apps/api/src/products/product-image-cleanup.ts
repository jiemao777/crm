import type { Db } from "@crm/db";
import {
	deleteProductImageFiles,
	productImageStorageRoot,
} from "./product-image-storage";

const prefix = "/api/product-images/";
const keyPattern = /^[0-9a-f]{64}$/;

async function referenced(db: Db, source: string): Promise<boolean> {
	const rows = await db.$queryRaw<Array<{ count: bigint }>>`
		SELECT count(*)::bigint AS "count"
		FROM "productCatalogEntry"
		WHERE "images" @> ${JSON.stringify([{ src: source }])}::jsonb
	`;
	return Number(rows[0]?.count ?? 0) > 0;
}

export async function deleteOrphanProductImages(
	db: Db,
	sources: readonly string[],
) {
	const root = productImageStorageRoot();
	if (!root) return;
	const keys = new Set<string>();
	for (const source of sources) {
		if (!source.startsWith(prefix)) continue;
		const key = source.slice(prefix.length);
		if (keyPattern.test(key)) keys.add(key);
	}
	for (const key of keys) {
		const source = `${prefix}${key}`;
		if (await referenced(db, source)) continue;
		await deleteProductImageFiles(root, key);
	}
}
