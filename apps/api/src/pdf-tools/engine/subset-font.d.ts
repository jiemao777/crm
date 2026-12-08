declare module "subset-font" {
	export default function subsetFont(
		bytes: Buffer,
		text: string,
		options: { targetFormat: "truetype"; variationAxes?: { wght: number } },
	): Promise<Buffer>;
}
