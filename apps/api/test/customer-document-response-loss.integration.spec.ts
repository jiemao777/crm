import { expect, test } from "bun:test";
import { type ChildProcess, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auth, ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { INestApplication } from "@nestjs/common";
import { ExpressAdapter } from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { customerDocumentUploadReceipt } from "../../app/lib/customer-document-upload-receipt";
import { CustomerDocumentController } from "../src/companies/customer-document.controller";
import { deleteCustomerDocumentStorage } from "../src/companies/customer-document-storage";
import { CustomerDocumentUploadController } from "../src/companies/customer-document-upload.controller";
import { CustomerDocumentUploadService } from "../src/companies/customer-document-upload.service";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";

test("committed private and public uploads survive real authenticated response socket loss", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	if (
		address.hostname !== "127.0.0.1" ||
		address.port !== "55441" ||
		!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
	)
		throw Error("Owned disposable database required");
	const root = await mkdtemp(join(tmpdir(), "crm-owned-response-loss-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	let app: INestApplication | undefined;
	let proxy: ChildProcess | undefined;
	let proxyExited: Promise<unknown> | undefined;
	try {
		const userId = `response-loss-${randomUUID()}`;
		const password = randomUUID();
		const email = `${userId}@example.test`;
		await db.user.create({
			data: {
				id: userId,
				name: "Owned response loss user",
				email,
				emailVerified: true,
			},
		});
		await ensureWorkspaceMembership(userId);
		await db.member.update({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			data: { role: "member" },
		});
		await db.account.create({
			data: {
				id: `${userId}-credential`,
				userId,
				accountId: userId,
				providerId: "credential",
				password: await hashPassword(password),
			},
		});
		await db.accessPolicy.create({
			data: { id: WORKSPACE_ID, enabled: true, version: 1 },
		});
		const grants = ["company", "customer_pool"].flatMap((resource) =>
			["read", "update", "download"].map((action) => ({
				resource,
				action,
				scope: resource === "company" ? "own" : "all",
			})),
		);
		await db.accessRole.create({ data: { id: userId, name: userId, grants } });
		await db.accessMember.create({ data: { userId, roleIds: [userId] } });
		const privateCompany = await db.company.create({
			data: {
				name: "Owned response loss private",
				ownerId: userId,
				customerType: "CUSTOMER",
			},
		});
		const publicCompany = await db.company.create({
			data: {
				name: "Owned response loss public",
				customerType: "CUSTOMER",
				poolState: "PUBLIC",
				poolEnteredAt: new Date(),
				poolEntryMethod: "MANUAL",
				poolPreviousOwnerId: userId,
			},
		});
		const uploads = new CustomerDocumentUploadService(db);
		const documents = new CustomerDocumentsService(db);
		let submissions = 0;
		let committed = 0;
		const faulted = {
			authorize: uploads.authorize.bind(uploads),
			receipt: uploads.receipt.bind(uploads),
			folderReceipt: uploads.folderReceipt.bind(uploads),
			requestReceipt: uploads.requestReceipt.bind(uploads),
			requestStatus: uploads.requestStatus.bind(uploads),
			stopRequest: uploads.stopRequest.bind(uploads),
			commit: async (
				...args: Parameters<CustomerDocumentUploadService["commit"]>
			) => {
				const result = await uploads.commit(...args);
				expect(
					customerDocumentUploadReceipt(result, [args[2].name], false),
				).not.toBeNull();
				committed++;
				return result;
			},
			commitFolder: async (
				...args: Parameters<CustomerDocumentUploadService["commitFolder"]>
			) => {
				const result = await uploads.commitFolder(...args);
				expect(
					customerDocumentUploadReceipt(
						{ documents: result },
						args[2].map((file) => file.relativePath),
						true,
					),
				).not.toBeNull();
				committed++;
				return result;
			},
		};
		const module = await Test.createTestingModule({
			imports: [BetterAuthModule.forRoot({ auth })],
			controllers: [
				CustomerDocumentUploadController,
				CustomerDocumentController,
			],
			providers: [
				{ provide: CustomerDocumentUploadService, useValue: faulted },
				{ provide: CustomerDocumentsService, useValue: documents },
			],
		}).compile();
		app = module.createNestApplication(new ExpressAdapter(), {
			logger: false,
			bodyParser: false,
		});
		app.use(
			(
				request: { method: string; url: string },
				_response: unknown,
				next: () => void,
			) => {
				if (
					request.method === "POST" &&
					request.url.startsWith("/api/customer-documents/")
				) {
					submissions++;
				}
				next();
			},
		);
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();
		proxy = spawn(
			"node",
			[
				join(import.meta.dir, "fixtures", "document-response-loss-proxy.mjs"),
				base,
			],
			{ windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
		);
		proxyExited = new Promise((resolve) => proxy?.once("exit", resolve));
		const relay = proxy;
		const proxyBase = await new Promise<string>((resolve, reject) => {
			let output = "";
			const timer = setTimeout(
				() => reject(Error("Owned TCP proxy did not start")),
				10000,
			);
			relay.once("error", reject);
			relay.stdout?.on("data", (data) => {
				output += data.toString();
				const match = output.match(/^ready:(\d+)\n/);
				if (match) {
					clearTimeout(timer);
					resolve(`http://127.0.0.1:${match[1]}`);
				}
			});
		});
		const login = await fetch(`${base}/api/auth/sign-in/email`, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				origin: auth.options.baseURL ?? "http://localhost:3001",
			},
			body: JSON.stringify({ email, password }),
		});
		expect(login.status).toBe(200);
		const cookie = login.headers
			.getSetCookie()
			.map((entry) => entry.split(";")[0])
			.join("; ");
		expect(cookie.length).toBeGreaterThan(0);
		for (const [company, publicPool] of [
			[privateCompany, false],
			[publicCompany, true],
		] as const) {
			const requestId = randomUUID();
			const body = new FormData();
			body.append(
				"file",
				new Blob(["owned-response-loss-content"], { type: "text/plain" }),
				publicPool ? "folder/nested/owned.txt" : "owned.txt",
			);
			const outcome = await fetch(
				`${proxyBase}/api/customer-documents/${publicPool ? "public" : "private"}/${company.id}${publicPool ? "/folder" : ""}`,
				{
					method: "POST",
					headers: { cookie, "x-customer-upload-request": requestId },
					body,
				},
			)
				.then(async (response) => ({
					status: response.status,
					result: await response.json(),
				}))
				.catch(() => ({ lost: true }));
			expect(committed).toBe(publicPool ? 2 : 1);
			expect(outcome).toEqual({ lost: true });
			const rows = await db.customerDocument.findMany({
				where: { companyId: company.id },
			});
			expect(rows).toHaveLength(1);
			const row = rows[0];
			if (!row) throw Error("Committed document required");
			expect(row.status).toBe("READY");
			const restored = await fetch(
				`${base}/api/customer-documents/${publicPool ? "public" : "private"}/${company.id}/upload-receipt/${requestId}`,
				{ headers: { cookie } },
			);
			expect(restored.status).toBe(200);
			const restoredBody = z
				.object({
					receipt: z.object({
						documents: z.array(z.object({ id: z.string() })),
					}),
				})
				.parse(await restored.json());
			expect(restoredBody.receipt.documents[0]?.id).toBe(row.id);
			const retryBody = new FormData();
			retryBody.append(
				"file",
				new Blob(["owned-response-loss-content"], { type: "text/plain" }),
				publicPool ? "folder/nested/owned.txt" : "owned.txt",
			);
			const replay = await fetch(
				`${base}/api/customer-documents/${publicPool ? "public" : "private"}/${company.id}${publicPool ? "/folder" : ""}`,
				{
					method: "POST",
					headers: { cookie, "x-customer-upload-request": requestId },
					body: retryBody,
				},
			);
			expect(replay.status).toBe(201);
			const replayBody = customerDocumentUploadReceipt(
				await replay.json(),
				[publicPool ? "folder/nested/owned.txt" : "owned.txt"],
				publicPool,
			);
			expect(replayBody?.[0]?.id).toBe(row.id);
			const metadata = {
				name: row.name,
				contentType: row.contentType,
				byteSize: Number(row.byteSize),
				sha256: row.sha256,
				storageKey: row.storageKey,
			};
			const receipt = await uploads.receipt(
				userId,
				{ companyId: company.id, folderId: row.folderId },
				metadata,
				publicPool,
			);
			expect(receipt?.id).toBe(row.id);
			const listed = await documents.list(
				userId,
				{ companyId: company.id },
				publicPool,
			);
			expect(listed.total).toBe(1);
			const download = await fetch(
				`${base}/api/customer-documents/${publicPool ? "public" : "private"}/${company.id}/${row.id}`,
				{ headers: { cookie } },
			);
			expect(download.status).toBe(200);
			expect(await download.text()).toBe("owned-response-loss-content");
		}
		const concurrentId = randomUUID();
		const race = await Promise.all(
			[0, 1].map(async () => {
				const body = new FormData();
				body.append(
					"file",
					new Blob(["owned-race-content"], { type: "text/plain" }),
					"race.txt",
				);
				const response = await fetch(
					`${base}/api/customer-documents/private/${privateCompany.id}`,
					{
						method: "POST",
						headers: { cookie, "x-customer-upload-request": concurrentId },
						body,
					},
				);
				expect(response.status).toBe(201);
				return z.object({ id: z.string() }).parse(await response.json());
			}),
		);
		expect(race[0]?.id).toBe(race[1]?.id);
		const stoppedId = randomUUID();
		const stopped = await fetch(
			`${base}/api/customer-documents/private/${privateCompany.id}/upload-receipt/${stoppedId}/stop`,
			{ method: "POST", headers: { cookie } },
		);
		expect(stopped.status).toBe(201);
		expect(await stopped.json()).toEqual({ status: "STOPPED", receipt: null });
		const lateBody = new FormData();
		lateBody.append("file", new Blob(["late request"]), "late.txt");
		const late = await fetch(
			`${base}/api/customer-documents/private/${privateCompany.id}`,
			{
				method: "POST",
				headers: { cookie, "x-customer-upload-request": stoppedId },
				body: lateBody,
			},
		);
		expect(late.status).toBe(409);
		expect(submissions).toBe(8);
		expect(committed).toBe(3);
		expect(await db.customerDocument.count()).toBe(3);
		expect(
			await db.accessAudit.count({
				where: {
					actorId: userId,
					action: {
						in: ["customer_document.upload", "customer_document.upload_folder"],
					},
				},
			}),
		).toBe(3);
		expect(await readdir(root)).toHaveLength(3);
	} finally {
		if (proxy && proxy.exitCode === null) proxy.kill();
		await proxyExited;
		app?.getHttpServer().closeAllConnections();
		await app?.close();
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rm(root, { recursive: true });
	}
}, 120000);
