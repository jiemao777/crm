import { randomUUID } from "node:crypto";
import type { Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import { productPricing } from "./product-pricing.contracts";

export async function readProductPricing(
	tx: Prisma.TransactionClient,
	productId: string,
) {
	const row = await tx.productPricing.findFirst({
		where: { productId, organizationId: WORKSPACE_ID },
		include: { tiers: { orderBy: { position: "asc" } } },
	});
	if (!row) return null;
	const common = {
		currency: row.currency,
		minimumOrderQuantity: row.minimumOrderQuantity?.toString() ?? null,
	};
	return productPricing.parse(
		row.mode === "fixed"
			? { ...common, mode: row.mode, amount: row.amount?.toString() }
			: row.mode === "range"
				? {
						...common,
						mode: row.mode,
						minimum: row.minimum?.toString(),
						maximum: row.maximum?.toString(),
					}
				: {
						...common,
						mode: row.mode,
						tiers: row.tiers.map((tier) => ({
							minimumQuantity: tier.minimumQuantity.toString(),
							amount: tier.amount.toString(),
						})),
					},
	);
}

export async function persistProductPricing(
	tx: Prisma.TransactionClient,
	productId: string,
	raw: z.input<typeof productPricing> | null,
) {
	const input = raw === null ? null : productPricing.parse(raw);
	const product = await tx.productCatalogEntry.findFirst({
		where: { id: productId, organizationId: WORKSPACE_ID },
		select: { id: true },
	});
	if (!product) throw new NotFoundException("产品不存在");
	await tx.productPricing.deleteMany({
		where: { productId, organizationId: WORKSPACE_ID },
	});
	if (!input) return null;
	return tx.productPricing.create({
		data: {
			productId,
			organizationId: WORKSPACE_ID,
			mode: input.mode,
			currency: input.currency,
			minimumOrderQuantity: input.minimumOrderQuantity,
			amount: input.mode === "fixed" ? input.amount : null,
			minimum: input.mode === "range" ? input.minimum : null,
			maximum: input.mode === "range" ? input.maximum : null,
			tiers:
				input.mode === "tiered"
					? {
							create: input.tiers.map((tier, position) => ({
								id: randomUUID(),
								position,
								minimumQuantity: tier.minimumQuantity,
								amount: tier.amount,
							})),
						}
					: undefined,
		},
		include: { tiers: { orderBy: { position: "asc" } } },
	});
}
