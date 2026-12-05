import { productCustomAttributes } from "./product-attributes.contracts";

export const productCategoryAttributes = productCustomAttributes.superRefine(
	(rows, context) => {
		if (new Set(rows.map((row) => row.name)).size !== rows.length)
			context.addIssue({ code: "custom", message: "分类属性不能重复" });
	},
);
