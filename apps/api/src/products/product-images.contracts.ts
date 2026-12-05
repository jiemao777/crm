import { z } from "zod";

const imageSource = z
	.string()
	.trim()
	.max(2048)
	.refine((value) => {
		if (/^\/api\/product-images\/[0-9a-f]{64}$/.test(value)) return true;
		try {
			const url = new URL(value);
			return (
				["http:", "https:"].includes(url.protocol) &&
				!url.username &&
				!url.password
			);
		} catch {
			return false;
		}
	}, "Product image must be a stored image path or an HTTP(S) URL");

export const productImage = z
	.object({
		id: z.string().trim().min(1).max(100),
		src: imageSource,
	})
	.strict();

export const productImages = z.array(productImage).max(50);
export type ProductImages = z.output<typeof productImages>;

export function parseProductImages(value: unknown): ProductImages {
	const parsed = productImages.safeParse(value);
	return parsed.success ? parsed.data : [];
}

export function productThumbnail(value: unknown): string {
	return parseProductImages(value)[0]?.src ?? "";
}
