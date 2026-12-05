import { randomUUID } from "node:crypto";
import type { Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import type { productBundleChildren } from "./product-bundle.contracts";
import { resolveProductBundleChildren } from "./product-bundle-children";

export async function persistProductBundleItems(
	tx: Prisma.TransactionClient,
	bundleId: string,
	children: z.input<typeof productBundleChildren>,
) {
	const parent = await tx.productCatalogEntry.findFirst({
		where: { id: bundleId, organizationId: WORKSPACE_ID, isBundle: true },
		select: {
			id: true,
			_count: { select: { bundleItems: true, variants: true } },
		},
	});
	if (!parent) throw new NotFoundException("组合产品不存在");
	if (parent._count.bundleItems || parent._count.variants)
		throw new ConflictException("组合产品已有子项或规格，不能再次初始化");
	const resolved = await resolveProductBundleChildren(tx, children);
	const rows = resolved.map((child) => ({
		id: randomUUID(),
		organizationId: WORKSPACE_ID,
		bundleId,
		childProductId: child.productId,
		childVariantId: child.kind === "variant" ? child.variantId : null,
		position: child.position,
		productVersion: child.productVersion,
		variantVersion: child.kind === "variant" ? child.variantVersion : null,
		codeSnapshot: child.code,
		nameSnapshot: child.name,
		costPriceSnapshot: child.costPrice,
		costCurrencySnapshot: child.costCurrency,
	}));
	for (let offset = 0; offset < rows.length; offset += 500)
		await tx.productBundleItem.createMany({
			data: rows.slice(offset, offset + 500),
		});
	return rows;
}
