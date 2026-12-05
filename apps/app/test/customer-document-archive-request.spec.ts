import { describe, expect, it } from "bun:test";
import {
	customerDocumentArchiveRequestKey,
	readCustomerDocumentArchiveRequest,
	saveCustomerDocumentArchiveRequest,
} from "../lib/customer-document-archive-request";

describe("pending mail attachment archive", () => {
	it("recovers the same request and folder after a fresh consumer", () => {
		const values = new Map<string, string>();
		const storage = {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => {
				values.set(key, value);
			},
		};
		const key = customerDocumentArchiveRequestKey(
			"user",
			"customer",
			false,
			"attachment",
		);
		const request = { requestId: crypto.randomUUID(), folderId: "folder" };
		expect(readCustomerDocumentArchiveRequest(storage, key)).toBeNull();
		saveCustomerDocumentArchiveRequest(storage, key, request);
		expect(
			readCustomerDocumentArchiveRequest({ getItem: storage.getItem }, key),
		).toEqual(request);
		for (const other of [
			customerDocumentArchiveRequestKey(
				"other",
				"customer",
				false,
				"attachment",
			),
			customerDocumentArchiveRequestKey("user", "other", false, "attachment"),
			customerDocumentArchiveRequestKey("user", "customer", true, "attachment"),
			customerDocumentArchiveRequestKey("user", "customer", false, "other"),
		])
			expect(readCustomerDocumentArchiveRequest(storage, other)).toBeNull();
	});
	it("rejects damaged recovery data and unavailable storage", () => {
		for (const value of [
			"{",
			JSON.stringify({ requestId: "bad", folderId: null }),
			JSON.stringify({
				requestId: crypto.randomUUID(),
				folderId: null,
				extra: true,
			}),
		])
			expect(() =>
				readCustomerDocumentArchiveRequest({ getItem: () => value }, "key"),
			).toThrow();
		expect(() =>
			saveCustomerDocumentArchiveRequest(
				{
					setItem: () => {
						throw new Error("quota");
					},
				},
				"key",
				{ requestId: crypto.randomUUID(), folderId: null },
			),
		).toThrow("quota");
	});
});
