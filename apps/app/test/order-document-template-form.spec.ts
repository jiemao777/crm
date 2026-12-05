import { expect, test } from "bun:test";
import { salesOrderDocumentBindings } from "../../api/src/deals/sales-order-document-template.contracts";
import {
	blankOrderDocumentTemplateForm,
	orderDocumentTemplateBindings,
	orderDocumentTemplateForm,
} from "../lib/order-document-template-form";

test("template form emits the API binding contract without losing field mappings", () => {
	const form = blankOrderDocumentTemplateForm();
	form.name = "PI";
	form.cells = [
		{ id: "number", address: " a1 ", field: "order.number" },
		{ id: "customer", address: "B2", field: "customer.name" },
	];
	const bindings = orderDocumentTemplateBindings(form);
	expect(salesOrderDocumentBindings.parse(bindings)).toEqual(bindings);
	expect(bindings.cells).toEqual({ A1: "order.number", B2: "customer.name" });
	expect(bindings.items?.columns).toEqual({
		A: "description",
		B: "quantity",
		C: "unitPrice",
		D: "totalPrice",
	});
	form.includeItems = false;
	expect(orderDocumentTemplateBindings(form)).not.toHaveProperty("items");
});

test("template form rejects duplicate normalized addresses and invalid reserved regions", () => {
	const form = { ...blankOrderDocumentTemplateForm(), name: "PI" };
	expect(
		orderDocumentTemplateForm.safeParse({
			...form,
			cells: [
				{ id: "one", address: "a1", field: "order.number" },
				{ id: "two", address: "A1", field: "customer.name" },
			],
		}).success,
	).toBe(false);
	expect(
		orderDocumentTemplateForm.safeParse({
			...form,
			columns: [
				{ id: "one", address: "a", field: "description" },
				{ id: "two", address: "A", field: "quantity" },
			],
		}).success,
	).toBe(false);
	expect(
		orderDocumentTemplateForm.safeParse({ ...form, columns: [] }).success,
	).toBe(false);
	expect(
		orderDocumentTemplateForm.safeParse({
			...form,
			startRow: 1048576,
			capacity: 2,
		}).success,
	).toBe(false);
	expect(
		orderDocumentTemplateForm.safeParse({
			...form,
			cells: [{ id: "bad", address: "A0", field: "order.number" }],
		}).success,
	).toBe(false);
});
