import { expect, test } from "bun:test";
import {
	productBasicInformation,
	productBasicInformationSaveInput,
} from "../src/products/product-basic-information.contracts";

test("product identity preserves model and an empty code for later allocation", () => {
	const information = productBasicInformation.parse({
		name: "  ESR TUBE  ",
		model: "  Black tube  ",
		link: "https://example.test/products/esr",
	});
	expect(information.name).toBe("ESR TUBE");
	expect(information.model).toBe("Black tube");
	expect(information.code).toBe("");
	expect(information.chineseName).toBe("");
	expect(productBasicInformation.safeParse({ name: " " }).success).toBe(false);
	expect(productBasicInformation.safeParse({ name: "Tube\0" }).success).toBe(
		false,
	);
});

test("product mutations reject stale-shape input and unsafe links", () => {
	for (const link of [
		"javascript:alert(1)",
		"file:///private",
		"https://user:password@example.test",
		"relative/path",
	])
		expect(
			productBasicInformation.safeParse({ name: "Tube", link }).success,
		).toBe(false);
	expect(
		productBasicInformationSaveInput.safeParse({
			mode: "update",
			id: "product",
			information: { name: "Tube" },
		}).success,
	).toBe(false);
	expect(
		productBasicInformationSaveInput.safeParse({
			mode: "update",
			id: "product",
			version: 0,
			information: { name: "Tube" },
		}).success,
	).toBe(false);
	expect(
		productBasicInformationSaveInput.safeParse({
			mode: "update",
			id: "product",
			version: 1,
			information: { name: "Tube" },
		}).success,
	).toBe(true);
	expect(
		productBasicInformationSaveInput.safeParse({
			mode: "create",
			ownerId: "other",
			information: { name: "Tube" },
		}).success,
	).toBe(false);
});
