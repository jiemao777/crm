import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { deleteCustomerDocumentStorage } from "../src/companies/customer-document-storage";
import { CustomerDocumentUploadController } from "../src/companies/customer-document-upload.controller";
import { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";

test("Nest upload routes accept multipart and reject missing sessions over HTTP", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-upload-http-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	const calls: boolean[] = [];
	const module = await Test.createTestingModule({
		controllers: [CustomerDocumentUploadController],
		providers: [
			{
				provide: CustomerDocumentUploadService,
				useValue: {
					authorize: async (
						_user: string,
						target: unknown,
						publicPool: boolean,
					) => {
						calls.push(publicPool);
						return target;
					},
					commit: async () => ({
						id: "document",
						name: "http.txt",
						version: 1,
					}),
					commitFolder: async () => [
						{ id: "folder-document", name: "http.txt", version: 1 },
					],
				},
			},
		],
	}).compile();
	const app = module.createNestApplication(new ExpressAdapter(), {
		logger: false,
	});
	app.use(
		(
			request: { headers: Record<string, string>; session?: unknown },
			_response: unknown,
			next: () => void,
		) => {
			if (request.headers["x-fixture-session"] === "fixture")
				request.session = { user: { id: "fixture" } };
			next();
		},
	);
	try {
		await app.listen(0, "127.0.0.1");
		const url = await app.getUrl();
		expect(
			(
				await fetch(`${url}/api/customer-documents/private/customer`, {
					method: "POST",
				})
			).status,
		).toBe(401);
		for (const scope of ["private", "public"]) {
			const body = new FormData();
			body.append("file", new Blob(["http-content"]), "http.txt");
			const response = await fetch(
				`${url}/api/customer-documents/${scope}/customer`,
				{ method: "POST", headers: { "x-fixture-session": "fixture" }, body },
			);
			expect(response.status).toBe(201);
			expect(response.headers.get("cache-control")).toBe("private, no-store");
			expect(await response.json()).toEqual({
				id: "document",
				name: "http.txt",
				version: 1,
			});
		}
		for (const scope of ["private", "public"]) {
			const body = new FormData();
			body.append("file", new Blob(["folder-content"]), "folder/http.txt");
			const response = await fetch(
				`${url}/api/customer-documents/${scope}/customer/folder`,
				{ method: "POST", headers: { "x-fixture-session": "fixture" }, body },
			);
			expect(response.status).toBe(201);
			expect(await response.json()).toEqual({
				documents: [{ id: "folder-document", name: "http.txt", version: 1 }],
			});
		}
		expect(calls).toEqual([false, true, false, true]);
		const duplicate = new FormData();
		duplicate.append("file", new Blob(["one"]), "folder/same.txt");
		duplicate.append("file", new Blob(["two"]), "folder/same.txt");
		const rejected = await fetch(
			`${url}/api/customer-documents/private/customer/folder`,
			{
				method: "POST",
				headers: { "x-fixture-session": "fixture" },
				body: duplicate,
			},
		);
		expect(rejected.status).toBe(400);
		expect((await readdir(root)).length).toBe(4);
	} finally {
		await app.close();
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});
