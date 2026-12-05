import { expect, test } from "bun:test";
import { customerDocumentUploadReceipt } from "../lib/customer-document-upload-receipt";

test("upload confirmation requires complete matching unique document receipts", () => {
	const single = { id: "document", name: "one.txt", version: 1 };
	expect(customerDocumentUploadReceipt(single, [" one.txt "], false)).toEqual([
		{ id: "document", name: "one.txt" },
	]);
	expect(customerDocumentUploadReceipt(single, ["one.txt"], false)).toEqual([
		{ id: "document", name: "one.txt" },
	]);
	for (const invalid of [
		{ ...single, id: "" },
		{ ...single, id: " document " },
		{ ...single, version: 0 },
		{ ...single, version: 1.5 },
		{ id: "document" },
		{ ...single, name: "other.txt" },
		null,
	])
		expect(
			customerDocumentUploadReceipt(invalid, ["one.txt"], false),
		).toBeNull();
	const first = { ...single, relativePath: "folder/one.txt" };
	const second = {
		id: "second",
		name: "two.txt",
		version: 1,
		relativePath: "folder/nested/two.txt",
	};
	const names = [first.relativePath, second.relativePath];
	expect(
		customerDocumentUploadReceipt({ documents: [second, first] }, names, true),
	).toEqual([
		{ id: "second", name: "two.txt" },
		{ id: "document", name: "one.txt" },
	]);
	for (const documents of [
		[first],
		[first, { ...second, id: first.id }],
		[first, { ...second, relativePath: first.relativePath }],
		[first, { ...second, relativePath: "other/two.txt" }],
		[first, { ...second, name: "wrong.txt" }],
		[first, { id: "second" }],
	])
		expect(
			customerDocumentUploadReceipt({ documents }, names, true),
		).toBeNull();
	expect(customerDocumentUploadReceipt(single, [], false)).toBeNull();
});
