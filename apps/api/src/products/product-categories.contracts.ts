import { z } from "zod";

export const productCategoryCatalogReadInput = z.object({}).strict();

const identifier = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.refine((value) => !value.includes("\0"));
const label = z
	.string()
	.trim()
	.min(1)
	.max(500)
	.refine((value) => !value.includes("\0"));

export const productCategoryDefinition = z
	.object({
		id: identifier,
		name: label,
		parentId: identifier.nullable(),
		attributeNames: z.array(label).max(1000),
		attributeChoices: z
			.array(
				z
					.object({ name: label, options: z.array(label).min(1).max(1000) })
					.strict(),
			)
			.max(1000)
			.optional(),
	})
	.strict()
	.superRefine((node, context) => {
		if (new Set(node.attributeNames).size !== node.attributeNames.length)
			context.addIssue({ code: "custom", message: "分类模板属性名称不能重复" });
		const choices = node.attributeChoices ?? [];
		if (
			new Set(choices.map((field) => field.name)).size !== choices.length ||
			choices.some(
				(field) =>
					!node.attributeNames.includes(field.name) ||
					new Set(field.options).size !== field.options.length,
			)
		)
			context.addIssue({
				code: "custom",
				message: "分类选项字段或选项重复或不属于模板",
			});
	});

export const productCategoryCatalog = z
	.array(productCategoryDefinition)
	.max(100000)
	.superRefine((nodes, context) => {
		const byId = new Map(nodes.map((node) => [node.id, node]));
		if (byId.size !== nodes.length) {
			context.addIssue({
				code: "custom",
				message: "Duplicate category identifier",
			});
			return;
		}
		const resolved = new Set<string>();
		for (const node of nodes) {
			const chain = new Set<string>();
			let current: typeof node | undefined = node;
			while (current && !resolved.has(current.id)) {
				if (chain.has(current.id)) {
					context.addIssue({
						code: "custom",
						message: "Category hierarchy contains a cycle",
					});
					return;
				}
				chain.add(current.id);
				if (current.parentId === null) break;
				const parent = byId.get(current.parentId);
				if (!parent) {
					context.addIssue({
						code: "custom",
						message: "Category parent is missing",
					});
					return;
				}
				current = parent;
			}
			for (const id of chain) resolved.add(id);
		}
	});

export type ProductCategoryCatalog = z.output<typeof productCategoryCatalog>;

export const productCategoryCatalogSaveInput = z
	.object({
		version: z.number().int().nonnegative().max(2147483646),
		nodes: productCategoryCatalog,
	})
	.strict();
