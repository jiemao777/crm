import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { productVariantCombinations } from "./product-variant-combinations";
import type { productVariantsCreateInput } from "./product-variants.contracts";

export async function persistProductVariants(
	tx: Prisma.TransactionClient,
	productId: string,
	axes: z.output<typeof productVariantsCreateInput>["axes"],
) {
	let combinations: ReturnType<typeof productVariantCombinations>;
	try {
		combinations = productVariantCombinations(axes);
	} catch {
		throw new BadRequestException("规格组合超过1000个SKU或包含无效规格");
	}
	const specifications = await tx.productSpecification.findMany({
		where: {
			organizationId: WORKSPACE_ID,
			id: { in: axes.map((axis) => axis.specificationId) },
		},
		select: { id: true, version: true, values: { select: { id: true } } },
	});
	for (const axis of axes) {
		const specification = specifications.find(
			(entry) => entry.id === axis.specificationId,
		);
		if (
			!specification ||
			axis.valueIds.some(
				(id) => !specification.values.some((value) => value.id === id),
			)
		)
			throw new NotFoundException("规格或规格值不存在");
		if (specification.version !== axis.specificationVersion)
			throw new ConflictException("规格已更新，请重新预览");
	}
	const rows = [];
	const selections: Prisma.ProductVariantSelectionCreateManyInput[] = [];
	for (const [position, combination] of combinations.entries()) {
		const id = randomUUID();
		const combinationKey = createHash("sha256")
			.update(
				JSON.stringify(
					[...combination]
						.sort((a, b) => a.specificationId.localeCompare(b.specificationId))
						.map((selection) => [selection.specificationId, selection.valueId]),
				),
			)
			.digest("hex");
		rows.push({
			id,
			organizationId: WORKSPACE_ID,
			productId,
			combinationKey,
			position,
			enabled: true,
			version: 1,
		});
		selections.push(
			...combination.map((selection, index) => ({
				organizationId: WORKSPACE_ID,
				variantId: id,
				specificationId: selection.specificationId,
				valueId: selection.valueId,
				position: index,
			})),
		);
	}
	for (let offset = 0; offset < rows.length; offset += 500)
		await tx.productVariant.createMany({
			data: rows.slice(offset, offset + 500),
		});
	for (let offset = 0; offset < selections.length; offset += 1000)
		await tx.productVariantSelection.createMany({
			data: selections.slice(offset, offset + 1000),
		});
	return rows.map(({ id, position, enabled, version }) => ({
		id,
		position,
		enabled,
		version,
	}));
}
