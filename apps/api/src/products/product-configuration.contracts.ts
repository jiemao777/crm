import { z } from "zod";

const identifier = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.refine((value) => !value.includes("\0"));
const name = z
	.string()
	.trim()
	.min(1)
	.max(200)
	.refine((value) => !value.includes("\0"));

export const productGroupPrincipal = z
	.object({ kind: z.enum(["department", "member", "role"]), id: identifier })
	.strict();

export const productGroupVisibility = z.discriminatedUnion("mode", [
	z.object({ mode: z.literal("all") }).strict(),
	z
		.object({
			mode: z.literal("restricted"),
			principals: z
				.array(productGroupPrincipal)
				.min(1)
				.max(500)
				.refine(
					(values) =>
						new Set(values.map((value) => `${value.kind}:${value.id}`)).size ===
						values.length,
					"Duplicate product group principal",
				),
		})
		.strict(),
]);

export const productGroupDefinition = z
	.object({
		name,
		parentId: identifier.nullable().default(null),
		visibility: productGroupVisibility,
	})
	.strict();

export const productSpecificationDefinition = z
	.object({
		name,
		groupId: identifier.nullable().default(null),
		values: z
			.array(name)
			.min(1)
			.max(200)
			.refine(
				(values) => new Set(values).size === values.length,
				"Duplicate product specification value",
			),
	})
	.strict();

export const productSpecificationGroupDefinition = z.object({ name }).strict();

export const productConfigurationVersionInput = z
	.object({ id: identifier, version: z.number().int().positive() })
	.strict();
export const productSpecificationGroupUpdateInput =
	productConfigurationVersionInput.extend({ name }).strict();
export const productSpecificationUpdateInput = productConfigurationVersionInput
	.extend({ name, groupId: identifier.nullable() })
	.strict();
export const productSpecificationValueUpdateInput =
	productConfigurationVersionInput
		.extend({ valueId: identifier, name })
		.strict();
export const productSpecificationValueCreateInput =
	productConfigurationVersionInput.extend({ name }).strict();
export const productSpecificationValueDeleteInput =
	productConfigurationVersionInput.extend({ valueId: identifier }).strict();
