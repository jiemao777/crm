import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db } from "@crm/db";

const dir = path.resolve(
	import.meta.dir,
	"../../../.scratch/okki-products-import-20261110",
);
const dryRun = process.argv.includes("--dry-run");

type OkkiProduct = {
	product_id: number;
	create_time?: string;
	update_time?: string;
	product_no?: string;
	name?: string;
	cn_name?: string;
	model?: string;
	group_id?: number | null;
	group_name?: string;
	description?: string;
	product_remark?: string;
	from_url?: string;
	unit?: string;
	hs_code?: string;
	info_json?: unknown;
	fob?: {
		price_currency?: string;
		fob_price?: string | null;
		price_min?: string | null;
		price_max?: string | null;
	} | null;
	cost_with_tax?: { cost_currency?: string; cost?: string | null } | null;
	images?: Array<{ id?: string | number; src?: string }> | null;
	enable_flag?: number;
	disable_flag?: number;
};

function hash24(value: string): string {
	return crypto.createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function amount(value: unknown): number {
	const parsed = Number.parseFloat(String(value ?? "0"));
	return Number.isFinite(parsed) ? parsed : 0;
}

function decimal(value: unknown): string | null {
	const parsed = amount(value);
	if (parsed <= 0) return null;
	return parsed.toFixed(6);
}

function localDate(value: string | undefined | null): Date | null {
	if (!value) return null;
	const parsed = new Date(value.replace(" ", "T"));
	return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function plainText(html: string | undefined | null): string {
	if (!html) return "";
	return html
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/\r/g, "")
		.trim();
}

function validLink(value: string | undefined | null): string {
	const candidate = (value ?? "").trim();
	if (!candidate) return "";
	try {
		const url = new URL(candidate);
		if (!["http:", "https:"].includes(url.protocol)) return "";
		if (url.username || url.password) return "";
		return candidate.slice(0, 2048);
	} catch {
		return "";
	}
}

function imagesOf(row: OkkiProduct): Array<{ id: string; src: string }> {
	const out: Array<{ id: string; src: string }> = [];
	for (const [index, image] of (row.images ?? []).entries()) {
		const src = validLink(image?.src);
		if (!src) continue;
		out.push({
			id: String(image?.id ?? `${row.product_id}-${index}`).slice(0, 100),
			src,
		});
	}
	return out;
}

function currency(value: string | undefined | null): string | null {
	const code = (value ?? "").trim().toUpperCase();
	return /^[A-Z]{3}$/.test(code) ? code : null;
}

function customAttributes(
	row: OkkiProduct,
): Array<{ name: string; value: string }> {
	const info = row.info_json as
		| Record<string, unknown>
		| Array<Record<string, unknown>>
		| null
		| undefined;
	if (!info) return [];
	const out: Array<{ name: string; value: string }> = [];
	const push = (name: unknown, value: unknown) => {
		const label = String(name ?? "").trim();
		const text = String(value ?? "").trim();
		if (!label || !text) return;
		if (label.length > 500 || text.length > 20000) return;
		if (label.includes("\0") || text.includes("\0")) return;
		out.push({ name: label, value: text });
	};
	if (Array.isArray(info)) {
		for (const field of info) push(field?.name, field?.value);
	} else {
		push("Brand Name", info.brand_name);
		push("Place of Origin", info.place_of_origin);
		const details = info.more_details;
		if (Array.isArray(details))
			for (const field of details as Array<Record<string, unknown>>)
				push(field?.name, field?.value);
	}
	const seen = new Set<string>();
	return out.filter((entry) => {
		const key = `${entry.name}\u0000${entry.value}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

const UNGROUPED = new Set(["", "未分组", "Ungrouped"]);

async function main() {
	const rows = JSON.parse(
		fs.readFileSync(path.join(dir, "products-all.json"), "utf8"),
	) as OkkiProduct[];
	const organizationId = (
		await db.organization.findFirst({
			select: { id: true },
		})
	)?.id;
	if (!organizationId) throw new Error("no organization found");

	const groups = new Map<string, string>();
	for (const row of rows) {
		const name = (row.group_name ?? "").trim();
		if (UNGROUPED.has(name)) continue;
		if (!groups.has(name))
			groups.set(name, `okki_group_${hash24(name).slice(0, 12)}`);
	}

	const existingCatalog = await db.productCategoryCatalog.findUnique({
		where: { organizationId },
	});
	const existingNodes = (existingCatalog?.nodes as unknown[] | undefined) ?? [];
	const nodes = groups.size
		? [
				...existingNodes,
				...[...groups].map(([name, id]) => ({
					id,
					name,
					parentId: null,
					attributeNames: [],
				})),
			]
		: existingNodes;

	const existingIds = new Set(
		(
			await db.productCatalogEntry.findMany({
				where: { organizationId },
				select: { id: true },
			})
		).map((entry) => entry.id),
	);

	let planned = 0;
	let skippedExisting = 0;
	let skippedNoCode = 0;
	let withPricing = 0;
	let withCost = 0;
	let withCategory = 0;
	let withAttributes = 0;
	let withImages = 0;
	const failures: Array<{ product: string; error: string }> = [];
	const usedCodes = new Map<string, string>();

	if (!dryRun && groups.size) {
		await db.productCategoryCatalog.upsert({
			where: { organizationId },
			create: { organizationId, version: 1, nodes },
			update: { nodes, version: { increment: 1 } },
		});
	}

	for (const row of rows) {
		const code = (row.product_no ?? "").trim().slice(0, 100);
		if (!code) {
			skippedNoCode += 1;
			continue;
		}
		const id = `okki_product_${hash24(String(row.product_id))}`;
		if (existingIds.has(id)) {
			skippedExisting += 1;
			continue;
		}
		const normalizedCode = code.toLowerCase();
		const clash = usedCodes.get(normalizedCode);
		if (clash) {
			skippedNoCode += 1;
			failures.push({ product: code, error: `duplicate code with ${clash}` });
			continue;
		}
		usedCodes.set(normalizedCode, code);
		planned += 1;

		const groupName = (row.group_name ?? "").trim();
		const categoryId = UNGROUPED.has(groupName)
			? null
			: (groups.get(groupName) ?? null);
		if (categoryId) withCategory += 1;
		if (row.disable_flag === 1 || row.enable_flag === 0) continue;

		const fob = row.fob ?? null;
		const max = amount(fob?.price_max);
		const min = amount(fob?.price_min);
		const fobCurrency = currency(fob?.price_currency);
		const pricing =
			max > 0 && fobCurrency
				? min > 0 && min < max
					? {
							mode: "range" as const,
							currency: fobCurrency,
							minimumOrderQuantity: null,
							minimum: min.toFixed(6),
							maximum: max.toFixed(6),
						}
					: min > 0 && min === max
						? {
								mode: "fixed" as const,
								currency: fobCurrency,
								minimumOrderQuantity: null,
								amount: min.toFixed(6),
							}
						: {
								mode: "range" as const,
								currency: fobCurrency,
								minimumOrderQuantity: null,
								minimum: "0",
								maximum: max.toFixed(6),
							}
				: null;
		if (pricing) withPricing += 1;

		const costCurrency = currency(row.cost_with_tax?.cost_currency);
		const cost = decimal(row.cost_with_tax?.cost);
		if (cost && costCurrency) withCost += 1;

		const attributes = customAttributes(row);
		if (attributes.length) withAttributes += 1;

		const images = imagesOf(row);
		if (images.length) withImages += 1;

		if (dryRun) continue;

		const createdAt = localDate(row.create_time) ?? new Date();
		const updatedAt = localDate(row.update_time) ?? createdAt;
		try {
			await db.$transaction(async (tx) => {
				await tx.productCatalogEntry.create({
					data: {
						id,
						organizationId,
						code,
						normalizedCode,
						name: (row.name ?? code).trim().slice(0, 500) || code,
						chineseName: (row.cn_name ?? "").trim().slice(0, 500),
						model: (row.model ?? "").trim().slice(0, 500),
						description: plainText(row.description).slice(0, 20000),
						notes: plainText(row.product_remark).slice(0, 20000),
						link: validLink(row.from_url),
						categoryId,
						categoryAttributes: [],
						customAttributes: attributes,
						images: imagesOf(row),
						costPrice: cost && costCurrency ? cost : null,
						costCurrency: cost && costCurrency ? costCurrency : null,
						version: 1,
						createdAt,
						updatedAt,
					},
				});
				if (pricing)
					await tx.productPricing.create({
						data: {
							productId: id,
							organizationId,
							mode: pricing.mode,
							currency: pricing.currency,
							amount: pricing.mode === "fixed" ? pricing.amount : null,
							minimum: pricing.mode === "range" ? pricing.minimum : null,
							maximum: pricing.mode === "range" ? pricing.maximum : null,
							minimumOrderQuantity: null,
						},
					});
			});
		} catch (error) {
			failures.push({
				product: code,
				error: error instanceof Error ? error.message.slice(0, 800) : "unknown",
			});
		}
	}

	console.log(
		JSON.stringify(
			{
				products: rows.length,
				organizationId,
				categories: groups.size,
				existingCategoryNodes: existingNodes.length,
				planned,
				skippedExisting,
				skippedNoCode,
				withPricing,
				withCost,
				withCategory,
				withAttributes,
				withImages,
				failures: failures.length,
				sample: failures.slice(0, 5),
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
