import { expect, test } from "bun:test";
import {
	clearCustomerDocumentUploadPending,
	customerDocumentUploadPendingKey,
	saveCustomerDocumentUploadPending,
} from "../lib/customer-document-upload-pending";

test("unconfirmed uploads persist per account and target and cannot clear another request", () => {
	const values = new Map<string, string>();
	const storage = {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		},
		removeItem: (key: string) => {
			values.delete(key);
		},
	};
	const key = customerDocumentUploadPendingKey("actor", "company", false, null);
	saveCustomerDocumentUploadPending(storage, key, "request-one");
	expect(storage.getItem(key)).toBe("request-one");
	expect(
		storage.getItem(
			customerDocumentUploadPendingKey("other", "company", false, null),
		),
	).toBeNull();
	expect(
		storage.getItem(
			customerDocumentUploadPendingKey("actor", "company", true, null),
		),
	).toBeNull();
	expect(
		storage.getItem(
			customerDocumentUploadPendingKey("actor", "company", false, "folder"),
		),
	).toBeNull();
	expect(() =>
		saveCustomerDocumentUploadPending(storage, key, "request-two"),
	).toThrow();
	expect(() =>
		clearCustomerDocumentUploadPending(storage, key, "request-two"),
	).toThrow();
	expect(storage.getItem(key)).toBe("request-one");
	clearCustomerDocumentUploadPending(storage, key, "request-one");
	expect(storage.getItem(key)).toBeNull();
});
