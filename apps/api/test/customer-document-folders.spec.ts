import { expect, test } from "bun:test";
import type { Prisma } from "@crm/db";
import {
	customerDocumentFolderManifest,
	customerDocumentRelativePath,
	persistCustomerDocumentFolders,
} from "../src/companies/customer-document-folders";

test("folder uploads retain logical parent paths and deduplicate ancestors before files", () => {
	expect(
		customerDocumentFolderManifest([
			"客户资料/规格/产品.pdf",
			"客户资料/报价.pdf",
			"客户资料/规格/参数.pdf",
		]),
	).toEqual({
		files: [
			{
				relativePath: "客户资料/规格/产品.pdf",
				name: "产品.pdf",
				parentPath: "客户资料/规格",
			},
			{
				relativePath: "客户资料/报价.pdf",
				name: "报价.pdf",
				parentPath: "客户资料",
			},
			{
				relativePath: "客户资料/规格/参数.pdf",
				name: "参数.pdf",
				parentPath: "客户资料/规格",
			},
		],
		folders: ["客户资料", "客户资料/规格"],
	});
});

test("folder manifests reject traversal, absolute paths, duplicate files and conflicting file ancestors", () => {
	for (const path of [
		"../file.pdf",
		"/folder/file.pdf",
		"C:/folder/file.pdf",
		"folder\\file.pdf",
		"folder//file.pdf",
		"folder/../file.pdf",
		"folder/./file.pdf",
		"folder/file\0.pdf",
		"folder/ file.pdf",
		"file.pdf",
	])
		expect(() => customerDocumentRelativePath(path)).toThrow();
	for (const paths of [
		[],
		["folder/file.pdf", "folder/file.pdf"],
		["folder/child", "folder/child/file.pdf"],
		Array.from({ length: 201 }, (_, index) => `folder/${index}.pdf`),
	])
		expect(() => customerDocumentFolderManifest(paths)).toThrow();
});

function folderStore() {
	const rows = [
		{
			id: "existing-root",
			companyId: "customer",
			parentId: null as string | null,
			name: "资料",
		},
		{
			id: "foreign-root",
			companyId: "other",
			parentId: null as string | null,
			name: "资料",
		},
	];
	const writes: typeof rows = [];
	let reads = 0;
	const tx = {
		customerDocumentFolder: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) => {
				reads++;
				return (
					rows.find((row) =>
						Object.entries(where).every(
							([key, value]) => row[key as keyof typeof row] === value,
						),
					) ?? null
				);
			},
			create: async ({ data }: { data: Omit<(typeof rows)[number], "id"> }) => {
				const row = { ...data, id: `created-${writes.length}` };
				rows.push(row);
				writes.push(row);
				return row;
			},
		},
	} as unknown as Pick<Prisma.TransactionClient, "customerDocumentFolder">;
	return { tx, rows, writes, reads: () => reads };
}

test("folder persistence reuses only the same customer and creates parents once across repeated batches", async () => {
	const store = folderStore();
	const paths = ["资料/规格/产品.pdf", "资料/报价.pdf", "资料/规格/参数.pdf"];
	const first = await persistCustomerDocumentFolders(
		store.tx,
		"customer",
		paths,
	);
	expect(store.writes).toEqual([
		{
			id: "created-0",
			companyId: "customer",
			parentId: "existing-root",
			name: "规格",
		},
	]);
	expect(first.map((file) => file.folderId)).toEqual([
		"created-0",
		"existing-root",
		"created-0",
	]);
	expect(
		await persistCustomerDocumentFolders(store.tx, "customer", paths),
	).toEqual(first);
	expect(store.writes).toHaveLength(1);
	const other = await persistCustomerDocumentFolders(store.tx, "new-customer", [
		"资料/报价.pdf",
	]);
	expect(other[0]?.folderId).not.toBe("existing-root");
	expect(other[0]?.folderId).not.toBe("foreign-root");
});

test("folder persistence validates the entire manifest and base customer before creating any directory", async () => {
	const store = folderStore();
	await expect(
		persistCustomerDocumentFolders(store.tx, "customer", [
			"资料/报价.pdf",
			"../bad.pdf",
		]),
	).rejects.toThrow();
	expect(store.reads()).toBe(0);
	await expect(
		persistCustomerDocumentFolders(
			store.tx,
			"customer",
			["资料/报价.pdf"],
			"foreign-root",
		),
	).rejects.toThrow();
	expect(store.writes).toHaveLength(0);
	const result = await persistCustomerDocumentFolders(
		store.tx,
		"customer",
		["导入/报价.pdf"],
		"existing-root",
	);
	expect(store.writes[0]).toHaveProperty("parentId", "existing-root");
	expect(result[0]?.folderId).toBe(store.writes[0]?.id);
});
