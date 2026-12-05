import { expect, test } from "bun:test";
import {
	customerDocumentDeleteInput,
	customerDocumentIdInput,
	customerDocumentListInput,
	customerDocumentName,
} from "../src/companies/customer-documents.contracts";

test("document search scopes to a customer and has bounded pagination", () => {
	expect(customerDocumentListInput.parse({ companyId: " customer " })).toEqual({
		companyId: "customer",
		folderPage: 1,
		q: "",
		page: 1,
		pageSize: 20,
	});
	for (const patch of [
		{ companyId: " " },
		{ page: 0 },
		{ folderPage: 0 },
		{ folderPage: 1.5 },
		{ page: 1.5 },
		{ pageSize: 201 },
		{ q: "a".repeat(256) },
		{ storageKey: "private/key" },
		{ status: "DELETED" },
		{ uploadedById: "other" },
	]) {
		expect(
			customerDocumentListInput.safeParse({ companyId: "customer", ...patch })
				.success,
		).toBe(false);
	}
});

test("document operations cannot replace customer identity with a caller storage path or authorization", () => {
	const target = { companyId: "customer", documentId: "document" };
	expect(customerDocumentIdInput.parse(target)).toEqual(target);
	for (const patch of [
		{ storageKey: "../other" },
		{ url: "https://example.test/private" },
		{ ownerId: "other" },
		{ ignorePermission: true },
		{ companyId: "" },
	]) {
		expect(
			customerDocumentIdInput.safeParse({ ...target, ...patch }).success,
		).toBe(false);
	}
	expect(
		customerDocumentDeleteInput.parse({ ...target, version: 3 }).version,
	).toBe(3);
	for (const version of [undefined, 0, -1, 1.5, "1", 2147483647])
		expect(
			customerDocumentDeleteInput.safeParse({ ...target, version }).success,
		).toBe(false);
});

test("document names preserve display characters while rejecting path and response-header control characters", () => {
	expect(customerDocumentName.parse("  报价单 2026.pdf  ")).toBe(
		"报价单 2026.pdf",
	);
	for (const name of [
		"",
		" ",
		".",
		"..",
		"../quote.pdf",
		"folder/quote.pdf",
		"folder\\quote.pdf",
		"quote\r\nX-Header: value",
		"quote\0.pdf",
		"a".repeat(256),
	])
		expect(customerDocumentName.safeParse(name).success).toBe(false);
	expect(customerDocumentName.parse("客户报价（修订）.pdf")).toBe(
		"客户报价（修订）.pdf",
	);
});
