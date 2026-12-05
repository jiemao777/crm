import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db } from "@crm/db";
import {
	productImageKey,
	productImageStoragePath,
	productImageStorageRoot,
	writeProductImage,
} from "../src/products/product-image-storage";

const dir = path.resolve(
	import.meta.dir,
	"../../../.scratch/okki-products-import-20261110",
);
const concurrency = 8;

type OkkiImage = { id?: string | number; src?: string } & Record<
	string,
	unknown
>;
type OkkiProduct = { product_id: number; images?: OkkiImage[] | null };

function hash24(value: string): string {
	return crypto.createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function sized(source: string, width: number): string {
	return `${source}${source.includes("?") ? "&" : "?"}x-oss-process=image/resize,w_${width}`;
}

async function download(source: string, width: number): Promise<Uint8Array> {
	const response = await fetch(sized(source, width));
	if (!response.ok) throw new Error(`HTTP ${response.status} for ${width}px`);
	const type = response.headers.get("content-type") ?? "";
	if (!type.startsWith("image/")) throw new Error(`Unexpected type ${type}`);
	return new Uint8Array(await response.arrayBuffer());
}

async function main() {
	const root = productImageStorageRoot();
	if (!root) throw new Error("PRODUCT_IMAGE_STORAGE_DIR is not configured");
	fs.mkdirSync(root, { recursive: true });

	const rows = JSON.parse(
		fs.readFileSync(path.join(dir, "products-all.json"), "utf8"),
	) as OkkiProduct[];
	const existing = new Set(
		(
			await db.productCatalogEntry.findMany({
				where: { id: { startsWith: "okki_product_" } },
				select: { id: true },
			})
		).map((entry) => entry.id),
	);
	const sources = new Set<string>();
	for (const row of rows) {
		if (!existing.has(`okki_product_${hash24(String(row.product_id))}`))
			continue;
		for (const image of row.images ?? []) {
			const src = String(image?.src ?? "").trim();
			if (src.startsWith("http")) sources.add(src);
		}
	}

	const queue = [...sources];
	let written = 0;
	let skipped = 0;
	const failures: Array<{ src: string; error: string }> = [];
	let cursor = 0;

	const worker = async () => {
		while (cursor < queue.length) {
			const src = queue[cursor];
			cursor += 1;
			if (!src) continue;
			const key = productImageKey(src);
			const fullPath = productImageStoragePath(root, key, "full");
			const thumbPath = productImageStoragePath(root, key, "thumb");
			if (fs.existsSync(fullPath) && fs.existsSync(thumbPath)) {
				skipped += 1;
				continue;
			}
			try {
				const [full, thumb] = await Promise.all([
					fs.existsSync(fullPath) ? null : download(src, 1200),
					fs.existsSync(thumbPath) ? null : download(src, 160),
				]);
				if (full) await writeProductImage(root, key, "full", full);
				if (thumb) await writeProductImage(root, key, "thumb", thumb);
				written += 1;
			} catch (error) {
				failures.push({
					src,
					error:
						error instanceof Error ? error.message.slice(0, 200) : "unknown",
				});
			}
		}
	};

	await Promise.all(Array.from({ length: concurrency }, () => worker()));

	const failed = new Set(failures.map((failure) => failure.src));
	let updated = 0;
	let missing = 0;
	for (const row of rows) {
		const id = `okki_product_${hash24(String(row.product_id))}`;
		if (!existing.has(id)) continue;
		const images: Array<{ id: string; src: string }> = [];
		for (const [index, image] of (row.images ?? []).entries()) {
			const src = String(image?.src ?? "").trim();
			if (!src.startsWith("http") || failed.has(src)) continue;
			images.push({
				id: String(image?.id ?? `${row.product_id}-${index}`).slice(0, 100),
				src: `/api/product-images/${productImageKey(src)}`,
			});
		}
		await db.productCatalogEntry.update({ where: { id }, data: { images } });
		updated += 1;
		if (images.length === 0) missing += 1;
	}

	console.log(
		JSON.stringify(
			{
				storage: root,
				sources: sources.size,
				written,
				skipped,
				failures: failures.length,
				updated,
				productsWithoutLocalImages: missing,
				sample: failures.slice(0, 3),
			},
			null,
			2,
		),
	);
	await db.$disconnect();
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
