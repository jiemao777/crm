import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { auth } from "@crm/auth";
import { ForbiddenException } from "@nestjs/common";
import type { UserSession } from "@thallesp/nestjs-better-auth";
import type { Request } from "express";
import { deleteCustomerDocumentStorage } from "../src/companies/customer-document-storage";
import { CustomerDocumentUploadController } from "../src/companies/customer-document-upload.controller";
import type { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";
import { CustomerDocumentUploadRejectedException } from "../src/companies/customer-document-upload-transaction";

const session = { user: { id: "actor" } } as unknown as UserSession<
	typeof auth
>;

test("upload controller rejects malformed multipart without committing or leaving disk files", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-upload-rejected-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	let commits = 0;
	const controller = new CustomerDocumentUploadController({
		authorize: async (_user: string, target: unknown) => target,
		commit: async () => {
			commits++;
			throw new Error("unexpected commit");
		},
	} as unknown as CustomerDocumentUploadService);
	try {
		for (const body of [
			'--fixture\r\nContent-Disposition: form-data; name="file"; filename="../bad.txt"\r\nContent-Type: text/plain\r\n\r\nbody\r\n--fixture--\r\n',
			'--fixture\r\nContent-Disposition: form-data; name="file"; filename="partial.txt"\r\nContent-Type: text/plain\r\n\r\nbody',
		]) {
			const request = Object.assign(Readable.from([body]), {
				headers: { "content-type": "multipart/form-data; boundary=fixture" },
				aborted: false,
			}) as unknown as Request;
			await expect(
				controller.privateUpload("customer", {}, request, session),
			).rejects.toMatchObject({ status: 400 });
			expect(await readdir(root)).toEqual([]);
		}
		expect(commits).toBe(0);
	} finally {
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});

test("rejected upload transactions remove single and folder files and retain permission status", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-upload-rollback-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	const rejected = async () => {
		throw new CustomerDocumentUploadRejectedException(
			new ForbiddenException("revoked editing"),
		);
	};
	const controller = new CustomerDocumentUploadController({
		authorize: async (_user: string, target: unknown) => target,
		commit: rejected,
		commitFolder: rejected,
	} as unknown as CustomerDocumentUploadService);
	try {
		for (const folder of [false, true]) {
			const name = folder ? "folder/test.txt" : "test.txt";
			const request = Object.assign(
				Readable.from([
					`--fixture\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: text/plain\r\n\r\ncontent\r\n--fixture--\r\n`,
				]),
				{
					headers: { "content-type": "multipart/form-data; boundary=fixture" },
					aborted: false,
				},
			) as unknown as Request;
			const result = folder
				? controller.privateFolderUpload("customer", {}, request, session)
				: controller.privateUpload("customer", {}, request, session);
			await expect(result).rejects.toMatchObject({ status: 403 });
			expect(await readdir(root)).toEqual([]);
		}
	} finally {
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});

test("upload controller rejects unauthenticated and invalid targets before authorization", async () => {
	let calls = 0;
	const controller = new CustomerDocumentUploadController({
		authorize: async () => {
			calls++;
			throw new Error("unexpected");
		},
	} as unknown as CustomerDocumentUploadService);
	await expect(
		controller.privateUpload("customer", {}, {} as Request, null),
	).rejects.toMatchObject({ status: 401 });
	for (const query of [{ folderId: ["a", "b"] }, { ownerId: "other" }, null])
		await expect(
			controller.publicUpload("customer", query, {} as Request, session),
		).rejects.toMatchObject({ status: 400 });
	expect(calls).toBe(0);
});

test("upload controller recovers a committed response and preserves storage on uncertain outcomes", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-upload-controller-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	const calls: string[] = [];
	const keys: string[] = [];
	let committed = true;
	const controller = new CustomerDocumentUploadController({
		authorize: async (_user: string, target: unknown, publicPool: boolean) => {
			calls.push(`authorize:${publicPool}`);
			return target;
		},
		commit: async (
			_user: string,
			_target: unknown,
			file: { storageKey: string },
		) => {
			keys.push(file.storageKey);
			calls.push("commit");
			throw new Error("response lost");
		},
		receipt: async () => {
			calls.push("receipt");
			if (!committed) throw new Error("database unavailable");
			return { id: "document", name: "test.txt", version: 1 };
		},
	} as unknown as CustomerDocumentUploadService);
	const request = () =>
		Object.assign(
			Readable.from([
				'--fixture\r\nContent-Disposition: form-data; name="file"; filename="test.txt"\r\nContent-Type: text/plain\r\n\r\nbody\r\n--fixture--\r\n',
			]),
			{
				headers: { "content-type": "multipart/form-data; boundary=fixture" },
				aborted: false,
			},
		) as unknown as Request;
	try {
		expect(
			await controller.publicUpload("customer", {}, request(), session),
		).toEqual({ id: "document", name: "test.txt", version: 1 });
		committed = false;
		await expect(
			controller.privateUpload("customer", {}, request(), session),
		).rejects.toThrow("database unavailable");
		expect(calls).toEqual([
			"authorize:true",
			"commit",
			"receipt",
			"authorize:false",
			"commit",
			"receipt",
		]);
		expect((await readdir(root)).sort()).toEqual([...keys].sort());
	} finally {
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});
