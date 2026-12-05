import fs from "node:fs";
import path from "node:path";
import { db } from "@crm/db";

const dir = path.resolve(
	import.meta.dir,
	"../../../.scratch/okki-products-import-20261110",
);

function sqlText(value: string): string {
	return `'${value.replace(/'/g, "''")}'`;
}

function sqlNullable(value: string | null | undefined): string {
	return value === null || value === undefined ? "NULL" : sqlText(value);
}

function sqlJson(value: unknown): string {
	return `${sqlText(JSON.stringify(value ?? null))}::jsonb`;
}

function sqlTimestamp(value: Date): string {
	return `${sqlText(value.toISOString())}::timestamptz`;
}

async function main() {
	const organization = await db.organization.findFirst({
		select: { id: true },
	});
	if (!organization) throw new Error("no organization");
	const organizationId = organization.id;

	const catalog = await db.productCategoryCatalog.findUnique({
		where: { organizationId },
	});
	if (!catalog) throw new Error("no category catalog row");
	const nodes = catalog.nodes as unknown[];
	if (!Array.isArray(nodes) || nodes.length === 0)
		throw new Error("category catalog is empty");

	const products = await db.productCatalogEntry.findMany({
		where: { organizationId, id: { startsWith: "okki_product_" } },
		orderBy: { id: "asc" },
		include: { pricing: true },
	});
	if (products.length === 0) throw new Error("no imported products found");

	const lines: string[] = [];
	lines.push("-- OKKI 产品导入（2026-11-10），由 okki-product-sql.ts 生成");
	lines.push("-- 目标：正式库 crm_pangoo；回滚见文件末尾");
	lines.push("\\set ON_ERROR_STOP on");
	lines.push("BEGIN;");
	lines.push("");
	lines.push("DO $guard$");
	lines.push("BEGIN");
	lines.push(
		`\tIF EXISTS (SELECT 1 FROM "productCatalogEntry" WHERE "id" LIKE 'okki_product_%') THEN`,
	);
	lines.push(`\t\tRAISE EXCEPTION 'okki products already present';`);
	lines.push("\tEND IF;");
	lines.push(
		`\tIF EXISTS (SELECT 1 FROM "productCategoryCatalog" WHERE jsonb_array_length("nodes") > 0) THEN`,
	);
	lines.push(`\t\tRAISE EXCEPTION 'product category catalog is not empty';`);
	lines.push("\tEND IF;");
	lines.push("END $guard$;");
	lines.push("");
	lines.push(
		`INSERT INTO "productCategoryCatalog" ("organizationId", "version", "nodes", "createdAt", "updatedAt")`,
	);
	lines.push(
		`VALUES (${sqlText(organizationId)}, ${catalog.version}, ${sqlJson(nodes)}, ${sqlTimestamp(catalog.createdAt)}, ${sqlTimestamp(catalog.updatedAt)})`,
	);
	lines.push(
		`ON CONFLICT ("organizationId") DO UPDATE SET "nodes" = EXCLUDED."nodes", "version" = "productCategoryCatalog"."version" + 1, "updatedAt" = now();`,
	);
	lines.push("");

	for (const product of products) {
		lines.push(
			`INSERT INTO "productCatalogEntry" ("id","organizationId","code","normalizedCode","name","chineseName","model","description","notes","link","categoryId","categoryAttributes","customAttributes","images","costPrice","costCurrency","isBundle","version","createdAt","updatedAt") VALUES (`,
		);
		lines.push(
			[
				sqlText(product.id),
				sqlText(product.organizationId),
				sqlText(product.code),
				sqlText(product.normalizedCode),
				sqlText(product.name),
				sqlText(product.chineseName),
				sqlText(product.model),
				sqlText(product.description),
				sqlText(product.notes),
				sqlText(product.link),
				sqlNullable(product.categoryId),
				sqlJson(product.categoryAttributes),
				sqlJson(product.customAttributes),
				sqlJson(product.images),
				product.costPrice === null
					? "NULL"
					: sqlText(product.costPrice.toString()),
				sqlNullable(product.costCurrency ?? null),
				product.isBundle ? "true" : "false",
				String(product.version),
				sqlTimestamp(product.createdAt),
				sqlTimestamp(product.updatedAt),
			].join(", "),
		);
		lines.push(");");
		if (product.pricing) {
			const p = product.pricing;
			lines.push(
				`INSERT INTO "productPricing" ("productId","organizationId","mode","currency","minimumOrderQuantity","amount","minimum","maximum") VALUES (${[
					sqlText(p.productId),
					sqlText(p.organizationId),
					sqlText(p.mode),
					sqlText(p.currency),
					p.minimumOrderQuantity === null
						? "NULL"
						: sqlText(p.minimumOrderQuantity.toString()),
					p.amount === null ? "NULL" : sqlText(p.amount.toString()),
					p.minimum === null ? "NULL" : sqlText(p.minimum.toString()),
					p.maximum === null ? "NULL" : sqlText(p.maximum.toString()),
				].join(", ")});`,
			);
		}
	}

	const priced = products.filter((product) => product.pricing).length;
	lines.push("");
	lines.push(
		`SELECT (SELECT count(*) FROM "productCatalogEntry" WHERE "id" LIKE 'okki_product_%') AS products,`,
	);
	lines.push(
		`       (SELECT count(*) FROM "productPricing" WHERE "productId" LIKE 'okki_product_%') AS pricing,`,
	);
	lines.push(
		`       (SELECT jsonb_array_length("nodes") FROM "productCategoryCatalog" WHERE "organizationId" = ${sqlText(organizationId)}) AS categories;`,
	);
	lines.push("COMMIT;");
	lines.push("");
	lines.push("-- 回滚：");
	lines.push(
		`-- delete from "productPricing" where "productId" like 'okki_product_%';`,
	);
	lines.push(
		`-- delete from "productCatalogEntry" where "id" like 'okki_product_%';`,
	);
	lines.push(
		`-- delete from "productCategoryCatalog" where "organizationId" = ${sqlText(organizationId)};`,
	);

	const out = path.join(dir, "okki-products-prod.sql");
	fs.writeFileSync(out, `${lines.join("\n")}\n`, "utf8");
	console.log(
		JSON.stringify(
			{
				file: out,
				bytes: fs.statSync(out).size,
				products: products.length,
				pricing: priced,
				categories: nodes.length,
				organizationId,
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
