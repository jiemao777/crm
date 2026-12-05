import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db } from "@crm/db";

const dir = path.resolve(
	import.meta.dir,
	"../../../.scratch/okki-products-import-20261110",
);
const dryRun = process.argv.includes("--dry-run");

type OkkiImage = { id?: string | number; src?: string } & Record<
	string,
	unknown
>;

type OkkiProduct = {
	product_id: number;
	images?: OkkiImage[] | null;
};

function hash24(value: string): string {
	return crypto.createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function httpSource(value: unknown): string | null {
	const candidate = String(value ?? "").trim();
	if (!candidate) return null;
	try {
		const url = new URL(candidate);
		if (!["http:", "https:"].includes(url.protocol)) return null;
		if (url.username || url.password) return null;
		return candidate.slice(0, 2048);
	} catch {
		return null;
	}
}

async function main() {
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

	let updated = 0;
	let skipped = 0;
	let withImages = 0;
	let totalImages = 0;
	const failures: Array<{ product: string; error: string }> = [];

	for (const row of rows) {
		const id = `okki_product_${hash24(String(row.product_id))}`;
		if (!existing.has(id)) {
			skipped += 1;
			continue;
		}
		const images: Array<{ id: string; src: string }> = [];
		for (const [index, image] of (row.images ?? []).entries()) {
			const src = httpSource(image?.src);
			if (!src) continue;
			const imageId = String(image?.id ?? `${row.product_id}-${index}`).slice(
				0,
				100,
			);
			images.push({ id: imageId, src });
		}
		if (images.length === 0) {
			skipped += 1;
			continue;
		}
		withImages += 1;
		totalImages += images.length;
		if (dryRun) continue;
		try {
			await db.productCatalogEntry.update({
				where: { id },
				data: { images },
			});
			updated += 1;
		} catch (error) {
			failures.push({
				product: id,
				error: error instanceof Error ? error.message.slice(0, 500) : "unknown",
			});
		}
	}

	console.log(
		JSON.stringify(
			{
				products: rows.length,
				existing: existing.size,
				updated,
				skipped,
				withImages,
				totalImages,
				failures: failures.length,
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
