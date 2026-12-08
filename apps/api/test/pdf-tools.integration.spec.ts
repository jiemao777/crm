import { afterAll, beforeAll, expect, test } from "bun:test";
import {
	ExpressAdapter,
	type NestExpressApplication,
} from "@nestjs/platform-express";
import { Test } from "@nestjs/testing";
import { AuthModule as BetterAuthModule } from "@thallesp/nestjs-better-auth";
import { hashPassword } from "better-auth/crypto";
import { TRPCModule } from "nestjs-trpc";
import { AccessService } from "../src/access/access.service";
import { accessDatabase } from "../src/access/access-database";
import { DATABASE } from "../src/database/database.constants";
import * as pdfEngine from "../src/pdf-tools/engine";
import { PDFDocument } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDF_ENGINE } from "../src/pdf-tools/pdf-engine.port";
import {
	configurePdfEditBodyParser,
	PdfToolsController,
} from "../src/pdf-tools/pdf-tools.controller";
import { PdfToolsRouter } from "../src/pdf-tools/pdf-tools.router";
import { AuthMiddleware } from "../src/trpc/middlewares/auth.middleware";
import { DomainErrorMiddleware } from "../src/trpc/middlewares/domain-error.middleware";
import { TrpcContext } from "../src/trpc/trpc.context";
import { formatTrpcError } from "../src/trpc/error-formatter";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import {
	pdfToolSaveEditsInput,
	type PdfToolAttachmentKind,
} from "@crm/db/pdf-tools-contracts";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { writeCustomerDocument } from "../src/companies/customer-document-storage";
import type { PdfEngine } from "../src/pdf-tools/pdf-engine.port";
import { PDF_TOOL_MAX_BYTES } from "../src/pdf-tools/pdf-tool-storage";
import { PdfToolsService } from "../src/pdf-tools/pdf-tools.service";

if (!isOwnedTestDatabase())
	throw new Error(
		"PDF integration tests require a runner-owned isolated database",
	);
const actor = randomUUID(),
	admin = randomUUID(),
	other = randomUUID();
const originalTool = process.env.PDF_TOOL_STORAGE_DIR,
	originalSource = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
let root: string, files: string, attachments: string;
const bytes = Buffer.from("%PDF-fixture");
const engine: PdfEngine = {
	inspectPdf: async () => ({ pageCount: 2, encrypted: false, signed: false }),
	loadCjkFont: async () => new Uint8Array([1]),
	applyPdfEdits: async (data) => Buffer.concat([data, Buffer.from("edited")]),
};
const service = new PdfToolsService(db, engine);
const kinds: PdfToolAttachmentKind[] = [
	"customerDocument",
	"supplierDocument",
	"paymentRequestDocument",
];
const readGrants = [
	"company.read",
	"company.download",
	"supplier.read",
	"supplier_document.read",
	"supplier_document.download",
	"payment_request.read",
];
const writeGrants = [
	"company.update",
	"supplier.update",
	"payment_request.update",
];
async function grants(values: string[]) {
	await db.accessRole.update({
		where: { id: actor },
		data: {
			grants: values.map((value) => {
				const [resource, action] = value.split(".");
				return { resource, action, scope: "all" };
			}),
		},
	});
}
const edits = (id: string, sha256: string) =>
	pdfToolSaveEditsInput.parse({
		fileId: id,
		baseSha256: sha256,
		edits: {
			version: 1,
			elements: [
				{ id: "e", page: 0, x: 2, y: 3, width: 4, height: 5, kind: "whiteout" },
			],
		},
	});
const upload = async () =>
	service.upload(actor, {
		...(await writeCustomerDocument(files, bytes, PDF_TOOL_MAX_BYTES)),
		name: "原文.pdf",
	});
const scenarios = new Map<PdfToolAttachmentKind, string>();
let policyBefore: { enabled: boolean } | null;
beforeAll(async () => {
	root = await mkdtemp(join(tmpdir(), "pdf-tools-integration-"));
	files = join(root, "tool");
	attachments = join(root, "attachments");
	process.env.PDF_TOOL_STORAGE_DIR = files;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = attachments;
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: {
			id: WORKSPACE_ID,
			name: "测试",
			slug: "pdf-test",
			createdAt: new Date(),
		},
		update: {},
	});
	policyBefore = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true },
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	for (const id of [actor, admin, other]) {
		await db.user.create({
			data: { id, name: id, email: id + "@example.test" },
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: id === admin ? "admin" : "member",
				createdAt: new Date(),
			},
		});
	}
	await db.accessRole.create({ data: { id: actor, name: actor, grants: [] } });
	await db.accessMember.create({ data: { userId: actor, roleIds: [actor] } });
	await db.company.create({
		data: { id: actor, name: "客户", ownerId: actor },
	});
	await db.customerDocumentFolder.create({
		data: { id: actor, name: "来往文件", companyId: actor },
	});
	await db.supplier.create({
		data: { id: actor, name: "供应商", code: actor, normalizedCode: actor },
	});
	await db.paymentRequest.create({
		data: {
			id: actor,
			ownerId: actor,
			requestNumber: actor,
			currency: "CNY",
			amount: 1,
		},
	});
	for (const kind of kinds) {
		const file = await writeCustomerDocument(
			attachments,
			bytes,
			PDF_TOOL_MAX_BYTES,
		);
		const data = { ...file, name: "合同.pdf" };
		const row =
			kind === "customerDocument"
				? await db.customerDocument.create({
						data: {
							...data,
							companyId: actor,
							folderId: actor,
							uploadedById: actor,
							status: "READY",
							contentType: "application/pdf",
						},
					})
				: kind === "supplierDocument"
					? await db.supplierDocument.create({
							data: {
								...data,
								supplierId: actor,
								title: data.name,
								documentType: "CONTRACT",
								mimeType: "application/pdf",
							},
						})
					: await db.paymentRequestDocument.create({
							data: {
								...data,
								paymentRequestId: actor,
								mimeType: "application/pdf",
							},
						});
		scenarios.set(kind, row.id);
	}
});
afterAll(async () => {
	if (originalTool === undefined) delete process.env.PDF_TOOL_STORAGE_DIR;
	else process.env.PDF_TOOL_STORAGE_DIR = originalTool;
	if (originalSource === undefined)
		delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = originalSource;
	await db.pdfToolFile.deleteMany({ where: { ownerId: actor } });
	await db.customerDocument.deleteMany({ where: { companyId: actor } });
	await db.customerDocumentFolder.deleteMany({ where: { companyId: actor } });
	await db.supplierDocument.deleteMany({ where: { supplierId: actor } });
	await db.paymentRequestDocument.deleteMany({
		where: { paymentRequestId: actor },
	});
	await db.paymentRequest.deleteMany({ where: { id: actor } });
	await db.supplier.deleteMany({ where: { id: actor } });
	await db.company.deleteMany({ where: { id: actor } });
	await db.accessAudit.deleteMany({ where: { actorId: actor } });
	await db.accessMember.deleteMany({ where: { userId: actor } });
	await db.accessRole.deleteMany({ where: { id: actor } });
	await db.member.deleteMany({
		where: { userId: { in: [actor, admin, other] } },
	});
	await db.user.deleteMany({ where: { id: { in: [actor, admin, other] } } });
	if (policyBefore)
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: policyBefore,
		});
	else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	if (root) await rm(root, { recursive: true, force: true });
});
test("real PDFs retain editable Chinese text through upload, reopening and saving back", async () => {
	const fontBefore = process.env.PDF_EDITOR_CJK_FONT_PATH;
	process.env.PDF_EDITOR_CJK_FONT_PATH = join(
		import.meta.dir,
		"fixtures/pdf-tools/NotoSansSC-test-subset.ttf",
	);
	const tools = new PdfToolsService(db, pdfEngine);
	const pdf = await PDFDocument.create();
	pdf.addPage([300, 200]);
	const original = Buffer.from(await pdf.save());
	const text = async (id: string) => {
		const { bytes } = await tools.download(actor, id);
		const loading = getDocument({ data: Uint8Array.from(bytes) });
		try {
			const page = await (await loading.promise).getPage(1);
			return (await page.getTextContent()).items
				.flatMap((item) => ("str" in item ? [item.str] : []))
				.join("");
		} finally {
			await loading.destroy();
		}
	};
	try {
		const uploaded = await tools.upload(actor, {
			...(await writeCustomerDocument(files, original, PDF_TOOL_MAX_BYTES)),
			name: "报价单.pdf",
		});
		const input = pdfToolSaveEditsInput.parse({
			fileId: uploaded.id,
			baseSha256: uploaded.sha256,
			edits: {
				version: 1,
				elements: [
					{
						kind: "text",
						id: "label",
						page: 0,
						x: 10,
						y: 10,
						width: 120,
						height: 30,
						text: "中文",
						fontSize: 12,
						color: "#000000",
					},
				],
			},
		});
		const edited = await tools.saveEdits(actor, input);
		expect(edited.id).not.toBe(uploaded.id);
		expect(await text(edited.id)).toBe("中文");
		expect(await text(uploaded.id)).toBe("");
		const reopened = await tools.getEditSession(actor, edited.id);
		expect(reopened).toEqual({
			fileId: uploaded.id,
			sha256: uploaded.sha256,
			elements: input.edits.elements,
		});
		const changed = reopened.elements.map((element) =>
			element.kind === "text" ? { ...element, text: "报价单" } : element,
		);
		const second = await tools.saveEdits(actor, {
			...input,
			fileId: reopened.fileId,
			baseSha256: reopened.sha256,
			edits: { version: 1, elements: changed },
		});
		expect(await text(second.id)).toBe("报价单");
		await grants([...readGrants, ...writeGrants]);
		const attachment = await db.customerDocument.create({
			data: {
				...(await writeCustomerDocument(
					attachments,
					original,
					PDF_TOOL_MAX_BYTES,
				)),
				companyId: actor,
				folderId: actor,
				uploadedById: actor,
				name: "测试.pdf",
				status: "READY",
				contentType: "application/pdf",
			},
		});
		const sent = await tools.sendToToolbox(actor, {
			kind: "customerDocument",
			documentId: attachment.id,
		});
		expect(sent.sourceLabel).toBe("客户");
		const copy = await tools.saveEdits(actor, {
			...input,
			fileId: sent.id,
			baseSha256: sent.sha256,
		});
		expect(copy.sourceLabel).toBe(sent.sourceLabel);
		expect(copy.parent?.name).toBe(sent.name);
		const saved = await tools.saveBack(actor, copy.id);
		expect(saved.id).not.toBe(attachment.id);
		const back = await db.customerDocument.findUniqueOrThrow({
			where: { id: saved.id },
		});
		expect(back).toMatchObject({
			companyId: actor,
			folderId: actor,
			sha256: copy.sha256,
		});
		expect(await readFile(join(attachments, back.storageKey))).toEqual(
			(await tools.download(actor, copy.id)).bytes,
		);
	} finally {
		if (fontBefore === undefined) delete process.env.PDF_EDITOR_CJK_FONT_PATH;
		else process.env.PDF_EDITOR_CJK_FONT_PATH = fontBefore;
	}
});
test("toolbox ownership applies to members and admins on every entry point", async () => {
	const file = await upload();
	for (const user of [other, admin]) {
		expect((await service.list(user, { limit: 100 })).items).toEqual([]);
		for (const call of [
			() => service.getEditSession(user, file.id),
			() => service.rename(user, file.id, "x"),
			() => service.download(user, file.id),
			() => service.delete(user, file.id),
			() => service.saveEdits(user, edits(file.id, file.sha256)),
			() => service.saveBack(user, file.id),
		]) {
			await expect(call()).rejects.toMatchObject({ code: "FILE_NOT_FOUND" });
		}
	}
	expect((await service.download(actor, file.id)).bytes).toEqual(bytes);
});
test("edits check editor and disk hashes, font availability and reopen the base with parsed elements", async () => {
	const file = await upload();
	await expect(
		service.saveEdits(actor, edits(file.id, "0".repeat(64))),
	).rejects.toMatchObject({ code: "FILE_CHANGED" });
	const input = edits(file.id, file.sha256);
	await expect(
		new PdfToolsService(db, {
			...engine,
			loadCjkFont: async () => null,
		}).saveEdits(actor, input),
	).rejects.toMatchObject({ code: "PDF_EDITING_UNAVAILABLE" });
	const edited = await service.saveEdits(actor, input);
	expect(await service.getEditSession(actor, edited.id)).toEqual({
		fileId: file.id,
		sha256: file.sha256,
		elements: input.edits.elements,
	});
	expect((await service.download(actor, edited.id)).bytes.toString()).toBe(
		"%PDF-fixtureedited",
	);
	const stored = await db.pdfToolFile.findUniqueOrThrow({
		where: { id: file.id },
	});
	await writeFile(join(files, stored.storageKey), "%PDF-altered");
	await expect(service.saveEdits(actor, input)).rejects.toMatchObject({
		code: "FILE_CHANGED",
	});
});
test.each(kinds)(
	"%s rechecks view at copy and write permission at save-back",
	async (kind) => {
		const documentId = scenarios.get(kind)!;
		const send = { kind, documentId };
		await grants([]);
		await expect(service.sendToToolbox(actor, send)).rejects.toMatchObject({
			code: "SOURCE_FORBIDDEN",
		});
		await grants(readGrants);
		const revokeDuringInspection = new PdfToolsService(db, {
			...engine,
			inspectPdf: async (data) => {
				await grants([]);
				return engine.inspectPdf(data);
			},
		});
		const before = await readdir(files);
		await expect(
			revokeDuringInspection.sendToToolbox(actor, send),
		).rejects.toMatchObject({ code: "SOURCE_FORBIDDEN" });
		expect((await readdir(files)).sort()).toEqual(before.sort());
		await grants(readGrants);
		const source = await service.sendToToolbox(actor, send);
		const edited = await service.saveEdits(
			actor,
			edits(source.id, source.sha256),
		);
		const originals = (await readdir(attachments)).sort();
		await expect(service.saveBack(actor, edited.id)).rejects.toMatchObject({
			code: "SOURCE_FORBIDDEN",
		});
		expect((await readdir(attachments)).sort()).toEqual(originals);
		await grants([
			...readGrants.filter((grant) => !grant.endsWith(".download")),
			...writeGrants,
		]);
		const copies = await Promise.all([
			service.saveBack(actor, edited.id),
			service.saveBack(actor, edited.id),
		]);
		expect(copies.map((row) => row.name).sort()).toEqual(
			["合同（已编辑）.pdf", "合同（已编辑）（2）.pdf"].sort(),
		);
		if (kind === "customerDocument") {
			expect(
				await db.customerDocument.count({
					where: {
						id: { in: copies.map((row) => row.id) },
						companyId: actor,
						folderId: actor,
						sha256: edited.sha256,
						status: "READY",
					},
				}),
			).toBe(2);
		}
		await grants(readGrants);
		await expect(service.saveBack(actor, edited.id)).rejects.toMatchObject({
			code: "SOURCE_FORBIDDEN",
		});
		await grants([...readGrants, ...writeGrants]);
		if (kind === "customerDocument")
			await db.customerDocument.update({
				where: { id: documentId },
				data: { status: "DELETED", deletedAt: new Date() },
			});
		if (kind === "supplierDocument")
			await db.supplierDocument.delete({ where: { id: documentId } });
		if (kind === "paymentRequestDocument")
			await db.paymentRequestDocument.delete({ where: { id: documentId } });
		await expect(service.saveBack(actor, edited.id)).rejects.toMatchObject({
			code: "SOURCE_GONE",
		});
	},
);
test("cleanup removes expired records and bytes, retaining a recently opened base", async () => {
	const stale = await upload(),
		active = await upload();
	const old = new Date("2001-01-01");
	await db.pdfToolFile.updateMany({
		where: { id: { in: [stale.id, active.id] } },
		data: { lastUsedAt: old },
	});
	await service.getEditSession(actor, active.id);
	const { storageKey } = await db.pdfToolFile.findUniqueOrThrow({
		where: { id: stale.id },
	});
	await service.cleanup();
	expect(
		await db.pdfToolFile.findUnique({ where: { id: stale.id } }),
	).toBeNull();
	expect(await readdir(files)).not.toContain(storageKey);
	expect((await service.download(actor, active.id)).bytes).toEqual(bytes);
});

test("multipart upload and private REST preview use the same ownership as tRPC", async () => {
	const { auth } = await import("@crm/auth");
	const module = await Test.createTestingModule({
		imports: [
			BetterAuthModule.forRoot({ auth }),
			TRPCModule.forRoot({
				basePath: "/api/trpc",
				context: TrpcContext,
				globalMiddlewares: [DomainErrorMiddleware],
				errorFormatter: formatTrpcError,
			}),
		],
		controllers: [PdfToolsController],
		providers: [
			PdfToolsService,
			PdfToolsRouter,
			AccessService,
			AuthMiddleware,
			DomainErrorMiddleware,
			TrpcContext,
			{ provide: DATABASE, useValue: accessDatabase(db) },
			{ provide: PDF_ENGINE, useValue: engine },
		],
	}).compile();
	const app = module.createNestApplication<NestExpressApplication>(
		new ExpressAdapter(),
		{ logger: false, bodyParser: false },
	);
	configurePdfEditBodyParser(app);
	try {
		await app.listen(0, "127.0.0.1");
		const base = await app.getUrl();
		async function cookie(userId: string) {
			const password = randomUUID();
			await db.account.create({
				data: {
					id: userId,
					accountId: userId,
					userId,
					providerId: "credential",
					password: await hashPassword(password),
				},
			});
			const login = await auth.api.signInEmail({
				body: { email: userId + "@example.test", password },
				asResponse: true,
			});
			expect(login.status).toBe(200);
			return login.headers
				.getSetCookie()
				.map((line) => line.split(";")[0])
				.join("; ");
		}
		const ownerCookie = await cookie(actor),
			adminCookie = await cookie(admin);
		const body = new FormData();
		body.set(
			"file",
			new Blob([bytes], { type: "application/pdf" }),
			"合同.pdf",
		);
		const uploaded = await fetch(base + "/api/pdf-tools/upload", {
			method: "POST",
			headers: { cookie: ownerCookie },
			body,
		});
		expect(uploaded.status).toBe(201);
		const { id, sha256 } = (await uploaded.json()) as {
			id: string;
			sha256: string;
		};
		const renamed = await fetch(base + "/api/trpc/pdfTools.rename?batch=1", {
			method: "POST",
			headers: { cookie: ownerCookie, "content-type": "application/json" },
			body: JSON.stringify({ 0: { fileId: id, name: "新合同.pdf" } }),
		});
		expect(await renamed.json()).toMatchObject([
			{ result: { data: { id, name: "新合同.pdf" } } },
		]);
		const download = base + "/api/pdf-tools/files/" + id;
		const preview = await fetch(download + "?preview=1", {
			headers: { cookie: ownerCookie },
		});
		expect(preview.headers.get("content-disposition")).toStartWith("inline;");
		expect(preview.headers.get("x-content-type-options")).toBe("nosniff");
		expect(await preview.text()).toBe(bytes.toString());
		const forbidden = await fetch(download, {
			headers: { cookie: adminCookie },
		});
		expect(forbidden.status).toBe(404);
		expect(await forbidden.json()).toMatchObject({ code: "FILE_NOT_FOUND" });
		const sessionUrl =
			base +
			"/api/trpc/pdfTools.getEditSession?input=" +
			encodeURIComponent(JSON.stringify({ fileId: id }));
		const session = await fetch(sessionUrl, {
			headers: { cookie: ownerCookie },
		});
		expect(await session.json()).toMatchObject({
			result: { data: { fileId: id, elements: [] } },
		});
		const large = edits(id, sha256);
		large.edits.elements = Array.from({ length: 100 }, (_, i) => ({
			kind: "text",
			id: "text-" + i,
			page: 0,
			x: 0,
			y: 0,
			width: 10,
			height: 10,
			text: "测".repeat(1000),
			fontSize: 12,
			color: "#000000",
			lineHeight: 1,
			align: "left",
		}));
		const saved = await fetch(base + "/api/trpc/pdfTools.saveEdits", {
			method: "POST",
			headers: { cookie: ownerCookie, "content-type": "application/json" },
			body: JSON.stringify(large),
		});
		expect(await saved.json()).toMatchObject({
			result: { data: { parentId: id, sourceKind: "edit" } },
		});
		const denied = await fetch(sessionUrl, {
			headers: { cookie: adminCookie },
		});
		expect(await denied.json()).toMatchObject({
			error: { message: "FILE_NOT_FOUND" },
		});
	} finally {
		await app.close();
	}
});
