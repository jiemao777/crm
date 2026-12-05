import { db } from "@crm/db";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	database.pathname !== "/crm_access_control_20261006"
)
	throw new Error("Dedicated database required");
const since = new Date(Date.now() - 15 * 60 * 1000);
const products = await db.productCatalogEntry.findMany({
	where: { name: { startsWith: "bundle-" }, createdAt: { gte: since } },
	select: { name: true },
});
const prefixes = [...new Set(products.map((product) => product.name))].filter(
	(name) =>
		/^bundle-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
			name,
		),
);
for (const prefix of prefixes) {
	await db.$transaction(async (tx) => {
		await tx.productCatalogEntry.deleteMany({
			where: { name: prefix, isBundle: true },
		});
		await tx.productCatalogEntry.deleteMany({ where: { name: prefix } });
		await tx.organization.deleteMany({
			where: { id: `${prefix}-organization` },
		});
	});
}
process.stdout.write(
	JSON.stringify({
		cleanedPrefixes: prefixes.length,
		remainingProducts: await db.productCatalogEntry.count({
			where: { name: { in: prefixes } },
		}),
	}),
);
await db.$disconnect();
