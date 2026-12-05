import type { Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { productBundleChildren } from "./product-bundle.contracts";

export async function resolveProductBundleChildren(
	tx: Prisma.TransactionClient,
	rawChildren: z.input<typeof productBundleChildren>,
) {
	const children = productBundleChildren.parse(rawChildren);
	const productIds = [...new Set(children.map((child) => child.productId))];
	const variantIds = children.flatMap((child) =>
		child.kind === "variant" ? [child.variantId] : [],
	);
	const products = await tx.productCatalogEntry.findMany({
		where: { organizationId: WORKSPACE_ID, id: { in: productIds } },
		select: {
			id: true,
			version: true,
			isBundle: true,
			costPrice: true,
			costCurrency: true,
			code: true,
			name: true,
			_count: { select: { variants: true } },
			variants: {
				where: { id: { in: variantIds }, organizationId: WORKSPACE_ID },
				select: {
					id: true,
					version: true,
					enabled: true,
					costPrice: true,
					costCurrency: true,
				},
			},
		},
	});
	const byId = new Map(products.map((product) => [product.id, product]));
	return children.map((child, position) => {
		const product = byId.get(child.productId);
		if (!product) throw new NotFoundException("子产品不存在或不可访问");
		if (product.isBundle)
			throw new BadRequestException("组合产品不能作为子产品");
		if (product.version !== child.productVersion)
			throw new ConflictException("子产品已更新，请重新选择");
		if (child.kind === "product") {
			if (product._count.variants !== 0)
				throw new BadRequestException("多规格产品必须选择具体规格");
			return {
				...child,
				position,
				code: product.code,
				name: product.name,
				costPrice: product.costPrice?.toString() ?? null,
				costCurrency: product.costCurrency,
			};
		}
		const variant = product.variants.find(
			(entry) => entry.id === child.variantId,
		);
		if (!variant) throw new NotFoundException("子产品规格不存在或不属于该产品");
		if (variant.version !== child.variantVersion)
			throw new ConflictException("子产品规格已更新，请重新选择");
		if (!variant.enabled)
			throw new BadRequestException("不能选择已停用的子产品规格");
		return {
			...child,
			position,
			code: product.code,
			name: product.name,
			costPrice: variant.costPrice?.toString() ?? null,
			costCurrency: variant.costCurrency,
		};
	});
}
