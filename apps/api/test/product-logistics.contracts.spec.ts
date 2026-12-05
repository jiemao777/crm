import { expect, test } from "bun:test";
import { productLogistics } from "../src/products/product-logistics.contracts";

const empty = { product: {}, packaging: {}, carton: {} };

test("logistics preserve independent dimensions, volume and decimal weights", () => {
	const value = productLogistics.parse({
		product: {
			length: "10",
			width: "20",
			height: "30",
			volume: "0.123456",
			netWeight: "999999999999.123456",
		},
		packaging: { productCount: "12", description: "  Box  " },
		carton: { productCount: "48", packagingMethod: "Carton" },
	});
	expect(value.product.volume).toBe("0.123456");
	expect(value.product.netWeight).toBe("999999999999.123456");
	expect(value.packaging.description).toBe("Box");
	expect(value.packaging.productCount).toBe("12");
	expect(value.carton.productCount).toBe("48");
	expect(value.carton.grossWeight).toBeNull();
});

test("omitted values remain unspecified and volume can exist without dimensions", () => {
	const value = productLogistics.parse(empty);
	expect(value.product.length).toBeNull();
	expect(value.product.volume).toBeNull();
	expect(value.packaging.description).toBe("");
	expect(value.carton.packagingMethod).toBe("");
	expect(
		productLogistics.parse({ ...empty, product: { volume: "0.006" } }).product
			.volume,
	).toBe("0.006");
});

test("reject nondecimal, negative, numeric and overprecision measurements", () => {
	for (const length of ["", "NaN", "-1", "1e3", "0.0000001", "01", 10]) {
		expect(
			productLogistics.safeParse({ ...empty, product: { length } }).success,
		).toBe(false);
	}
	for (const productCount of ["1.1234567", "-1", "1e2", "", 12]) {
		expect(
			productLogistics.safeParse({ ...empty, carton: { productCount } })
				.success,
		).toBe(false);
	}
});

test("fractional packaging and carton quantities preserve exact decimal strings", () => {
	const value = productLogistics.parse({
		product: {},
		packaging: { productCount: "1.23456789" },
		carton: { productCount: "0.000001" },
	});
	expect(value.packaging.productCount).toBe("1.23456789");
	expect(
		productLogistics.safeParse({
			product: {},
			packaging: { productCount: "1.123456789" },
			carton: {},
		}).success,
	).toBe(false);
	expect(value.carton.productCount).toBe("0.000001");
});

test("reject unknown sections and fields and control characters in descriptions", () => {
	expect(productLogistics.safeParse({ ...empty, customs: {} }).success).toBe(
		false,
	);
	expect(
		productLogistics.safeParse({ ...empty, product: { currency: "CNY" } })
			.success,
	).toBe(false);
	expect(
		productLogistics.safeParse({
			...empty,
			packaging: { description: "Box\0" },
		}).success,
	).toBe(false);
});
