import { createRequire } from "node:module";
import fontkit from "@pdf-lib/fontkit";
import * as ocrBridge from "../src/pdf-tools/pdf-ocr-bridge";
import { inlineFixture } from "./fixtures/pdf-tools/inline-fixture";
import { spyOn, afterAll, beforeAll, expect, test } from "bun:test";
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
import { SharedRedactionContentError } from "../src/pdf-tools/engine/errors";
import * as pdfEngine from "../src/pdf-tools/engine";
import {
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	type PDFRawStream,
} from "pdf-lib";
import { PNG } from "pngjs";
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
	PDF_TOOL_MAX_SEALS,
	pdfToolPagePlanInput,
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
	...pdfEngine,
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
	await db.pdfToolSignature.deleteMany({ where: { ownerId: actor } });
	await db.emailThread.deleteMany({ where: { id: actor } });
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
		input.redactDpi = 100;
		input.edits.elements.push({
			kind: "redact",
			id: "masked",
			page: 0,
			x: 10,
			y: 10,
			width: 120,
			height: 30,
			color: "#ffffff",
		});
		const edited = await tools.saveEdits(actor, input);
		const rasterized = await PDFDocument.load(
			(await tools.download(actor, edited.id)).bytes,
		);
		const images = rasterized
			.getPage(0)
			.node.Resources()!
			.lookup(PDFName.of("XObject"), PDFDict);
		const stream = images.lookup(images.keys()[0]!) as PDFRawStream;
		expect(stream.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber()).toBe(
			Math.floor((300 * 100) / 72),
		);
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
			edits: { ...input.edits, elements: changed },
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
test("signatures enforce ownership, concurrent quota, PNG integrity and separate retention", async () => {
	const png = PNG.sync.write(new PNG({ width: 4, height: 3 }));
	const input = {
		name: "签名",
		dataUrl: "data:image/png;base64," + png.toString("base64"),
	};
	for (const invalid of [
		Buffer.from("JPEG"),
		png.subarray(0, 24),
		PNG.sync.write(new PNG({ width: 2001, height: 1 })),
	]) {
		await expect(
			service.createSignature(actor, {
				...input,
				dataUrl: "data:image/png;base64," + invalid.toString("base64"),
			}),
		).rejects.toMatchObject({ code: "IMAGE_INVALID" });
	}
	for (let i = 0; i < 9; i++) await service.createSignature(actor, input);
	const race = await Promise.allSettled([
		service.createSignature(actor, input),
		service.createSignature(actor, input),
	]);
	expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect(race.find((r) => r.status === "rejected")).toMatchObject({
		reason: { code: "SIGNATURE_LIMIT" },
	});
	const rows = await service.listSignatures(actor);
	expect(rows).toHaveLength(10);
	const row = rows[0]!;
	for (const user of [admin, other]) {
		expect(await service.listSignatures(user)).toEqual([]);
		await expect(service.signaturePng(user, row.id)).rejects.toMatchObject({
			code: "FILE_NOT_FOUND",
		});
		await expect(service.deleteSignature(user, row.id)).rejects.toMatchObject({
			code: "FILE_NOT_FOUND",
		});
	}
	await db.pdfToolSignature.update({
		where: { id: row.id },
		data: { lastUsedAt: new Date("2000-01-01") },
	});
	await service.cleanup();
	expect((await service.signaturePng(actor, row.id)).bytes.equals(png)).toBe(
		true,
	);
	for (const r of rows) await service.deleteSignature(actor, r.id);
	expect(await readdir(join(files, "signatures"))).toEqual([]);
});

test("mail copies use per-message read access at inspection and commit and cannot be saved back", async () => {
	const now = new Date();
	await db.emailThread.create({
		data: {
			id: actor,
			rootMessageId: actor,
			firstMessageAt: now,
			lastMessageAt: now,
		},
	});
	const doc = await PDFDocument.create();
	doc.addPage();
	const content = await doc.save();
	const message = await db.emailMessage.create({
		data: {
			threadId: actor,
			rfcMessageId: actor,
			direction: "INBOUND",
			fromEmail: "from@example.test",
			recipients: [],
			sentAt: now,
			syncedByUserId: actor,
			subject: "合同确认",
		},
	});
	const file = await db.emailAttachment.create({
		data: {
			messageId: message.id,
			filename: "合同.pdf",
			content: Uint8Array.from(content),
			size: content.length,
			mimeType: "application/pdf",
		},
	});
	const input = { kind: "emailAttachment" as const, documentId: file.id };
	const tools = new PdfToolsService(db, pdfEngine);
	for (const user of [admin, other])
		await expect(tools.sendToToolbox(user, input)).rejects.toMatchObject({
			code: "SOURCE_FORBIDDEN",
		});
	const copy = await tools.sendToToolbox(actor, input);
	expect(copy).toMatchObject({
		sourceKind: "emailAttachment",
		attachmentKind: "emailAttachment",
		sourceLabel: "合同确认 · 合同.pdf",
		sourceDocumentId: file.id,
	});
	expect((await tools.download(actor, copy.id)).bytes).toEqual(
		Buffer.from(content),
	);
	await expect(tools.saveBack(actor, copy.id)).rejects.toMatchObject({
		code: "SOURCE_FORBIDDEN",
	});
	const result = await service.saveEdits(actor, edits(copy.id, copy.sha256));
	await expect(tools.saveBack(actor, result.id)).rejects.toMatchObject({
		code: "SOURCE_FORBIDDEN",
	});
	const stale = new PdfToolsService(db, {
		...pdfEngine,
		inspectPdf: async (bytes) => {
			await db.emailMessage.update({
				where: { id: message.id },
				data: { syncedByUserId: other },
			});
			return pdfEngine.inspectPdf(bytes);
		},
	});
	const before = (await readdir(files)).sort();
	await expect(stale.sendToToolbox(actor, input)).rejects.toMatchObject({
		code: "SOURCE_FORBIDDEN",
	});
	expect((await readdir(files)).sort()).toEqual(before);
	await db.emailAttachment.update({
		where: { id: file.id },
		data: { content: Buffer.from("fake pdf"), size: 8 },
	});
	await expect(tools.sendToToolbox(other, input)).rejects.toMatchObject({
		code: "NOT_A_PDF",
	});
});

test("reopening a flattened form restores the parent and editable values", async () => {
	const tools = new PdfToolsService(db, pdfEngine),
		doc = await PDFDocument.create();
	doc.getForm().createTextField("name").addToPage(doc.addPage());
	const data = await doc.save();
	const source = await tools.upload(actor, {
		...(await writeCustomerDocument(files, data, PDF_TOOL_MAX_BYTES)),
		name: "表单.pdf",
	});
	const formValues = { name: "Test" };
	const copy = await tools.saveEdits(
		actor,
		pdfToolSaveEditsInput.parse({
			fileId: source.id,
			baseSha256: source.sha256,
			edits: { version: 1, formValues, flattenForm: true },
		}),
	);
	expect(await tools.formFields(actor, copy.id)).toMatchObject({
		reason: "none",
	});
	expect(await tools.getEditSession(actor, copy.id)).toEqual({
		fileId: source.id,
		sha256: source.sha256,
		elements: [],
		formValues,
		flattenForm: true,
	});
	expect(await tools.formFields(actor, source.id)).toMatchObject({
		fields: [{ name: "name", value: null }],
	});
	expect(await tools.pageImages(actor, source.id)).toEqual({
		pages: [{ page: 0, images: [] }],
	});
});

test("seal uploads validate PNGs and serialize concurrent uploads at the workspace quota", async () => {
	const name = randomUUID();
	const input = {
		name,
		dataUrl:
			"data:image/png;base64," +
			PNG.sync.write(new PNG({ width: 1, height: 1 })).toString("base64"),
	};
	const seals = service.seals;
	try {
		await expect(
			seals.create(admin, { ...input, dataUrl: "data:image/png;base64,YQ==" }),
		).rejects.toMatchObject({ code: "IMAGE_INVALID" });
		const count = (await seals.list(admin)).length;
		for (let i = count; i < PDF_TOOL_MAX_SEALS - 1; i++)
			await seals.create(admin, input);
		const race = await Promise.allSettled([
			seals.create(admin, input),
			seals.create(admin, input),
		]);
		expect(race.filter((result) => result.status === "fulfilled")).toHaveLength(
			1,
		);
		expect(race.find((result) => result.status === "rejected")).toMatchObject({
			reason: { code: "SEAL_LIMIT" },
		});
	} finally {
		for (const row of (await seals.list(admin)).filter(
			(row) => row.name === name,
		))
			await seals.remove(admin, row.id);
		await db.pdfToolSeal.deleteMany({
			where: { name, organizationId: WORKSPACE_ID },
		});
	}
});
test("workspace seals enforce current grants, isolate organizations and retain placement history", async () => {
	const png = new PNG({ width: 20, height: 10 });
	png.data.fill(255);
	const bytes = PNG.sync.write(png);
	const input = {
		name: "合同专用章",
		dataUrl: "data:image/png;base64," + bytes.toString("base64"),
	};
	const org = await db.organization.create({
		data: {
			id: randomUUID(),
			name: "其他工作区",
			slug: randomUUID(),
			createdAt: new Date(),
		},
	});
	const foreign = await db.pdfToolSeal.create({
		data: {
			organizationId: org.id,
			name: "其他印章",
			width: 20,
			height: 10,
			storageKey: randomUUID(),
			byteSize: bytes.length,
			sha256: "0".repeat(64),
		},
	});
	const seals = service.seals;
	const seal = await seals.create(admin, input);
	const denied = { code: "SEAL_FORBIDDEN" };
	const missing = { code: "SEAL_NOT_FOUND" };
	const engineWithFont = {
		...pdfEngine,
		loadCjkFont: async () => new Uint8Array([1]),
	};
	const tools = new PdfToolsService(db, engineWithFont);
	try {
		await grants([]);
		await expect(seals.list(actor)).rejects.toMatchObject(denied);
		await expect(seals.read(actor, seal.id)).rejects.toMatchObject(denied);
		expect(await tools.capabilities(actor)).toMatchObject({
			seals: false,
			manageSeals: false,
		});
		await db.member.update({ where: { id: other }, data: { role: "owner" } });
		for (const user of [other, admin]) {
			expect(await tools.capabilities(user)).toMatchObject({
				seals: true,
				manageSeals: true,
			});
			expect((await seals.list(user)).map((row) => row.id)).toContain(seal.id);
			expect((await seals.read(user, seal.id)).bytes).toEqual(
				Buffer.from(bytes),
			);
			await seals.rename(user, seal.id, "财务章");
		}
		await grants(["settings.use_company_seal"]);
		expect(await tools.capabilities(actor)).toMatchObject({
			seals: true,
			manageSeals: false,
		});
		expect((await seals.list(actor)).map((row) => row.id)).toContain(seal.id);
		expect((await seals.list(actor)).map((row) => row.id)).not.toContain(
			foreign.id,
		);
		expect((await seals.read(actor, seal.id)).bytes).toEqual(
			Buffer.from(bytes),
		);
		for (const call of [
			() => seals.create(actor, input),
			() => seals.rename(actor, seal.id, "伪造"),
			() => seals.remove(actor, seal.id),
			() => seals.logs(actor, { limit: 1 }),
		])
			await expect(call()).rejects.toMatchObject(denied);
		for (const call of [
			() => seals.read(admin, foreign.id),
			() => seals.rename(other, foreign.id, "伪造"),
			() => seals.remove(admin, foreign.id),
		])
			await expect(call()).rejects.toMatchObject(missing);

		const pdf = await PDFDocument.create();
		pdf.addPage([200, 300]);
		pdf.addPage([200, 300]);
		const base = await tools.upload(actor, {
			...(await writeCustomerDocument(
				files,
				await pdf.save(),
				PDF_TOOL_MAX_BYTES,
			)),
			name: "盖章合同.pdf",
		});
		const placement = {
			id: "s1",
			kind: "seal",
			sealId: seal.id,
			page: 0,
			x: 10,
			y: 20,
			width: 40,
			height: 20,
			rotation: 90,
			opacity: 0.6,
		};
		const save = pdfToolSaveEditsInput.parse({
			fileId: base.id,
			baseSha256: base.sha256,
			edits: {
				version: 1,
				elements: [placement, { ...placement, id: "s2", page: 1 }],
			},
		});
		for (const sealId of [foreign.id, randomUUID()]) {
			await expect(
				tools.saveEdits(actor, {
					...save,
					edits: {
						...save.edits,
						elements: [{ ...placement, kind: "seal", sealId }],
					},
				}),
			).rejects.toMatchObject(missing);
		}
		expect(
			pdfToolSaveEditsInput.safeParse({
				...save,
				edits: {
					version: 1,
					elements: [{ ...placement, dataUrl: input.dataUrl }],
				},
			}).success,
		).toBe(false);
		const outside = { ...placement, kind: "seal" as const, x: -39, y: 0 };
		await expect(
			tools.saveEdits(actor, {
				...save,
				edits: { ...save.edits, elements: [outside] },
			}),
		).rejects.toMatchObject({ code: "ELEMENT_OUT_OF_PAGE" });
		const saved = await tools.saveEdits(actor, save);
		const rendered = await tools.pageImages(actor, saved.id);
		expect(rendered.pages[0]?.images[0]).toMatchObject({
			x: 20,
			y: 10,
			width: 20,
			height: 40,
		});
		expect((await tools.getEditSession(actor, saved.id)).elements).toEqual(
			save.edits.elements,
		);
		const first = await seals.logs(admin, { limit: 1 });
		expect(first.nextCursor).toBeTruthy();
		const second = await seals.logs(other, {
			limit: 1,
			cursor: first.nextCursor!,
		});
		const entries = [...first.items, ...second.items];
		expect(entries.map((row) => row.pageNumber).sort()).toEqual([1, 2]);
		for (const row of entries)
			expect(row).toMatchObject({
				actorId: actor,
				sealId: seal.id,
				sealName: "财务章",
				sourceFileId: base.id,
				sourceFileName: base.name,
				outputFileId: saved.id,
				outputFileName: saved.name,
			});
		const revokeDuringSave = new PdfToolsService(db, {
			...engineWithFont,
			loadCjkFont: async () => {
				await grants([]);
				return new Uint8Array([1]);
			},
		});
		await expect(revokeDuringSave.saveEdits(actor, save)).rejects.toMatchObject(
			denied,
		);
		await expect(seals.read(actor, seal.id)).rejects.toMatchObject(denied);
		await expect(seals.list(actor)).rejects.toMatchObject(denied);
		await expect(tools.saveEdits(actor, save)).rejects.toMatchObject(denied);
		expect(await tools.getEditSession(actor, saved.id)).toMatchObject({
			fileId: saved.id,
			elements: [],
		});
		await seals.rename(other, seal.id, "新名称");
		await seals.remove(admin, seal.id);
		await expect(seals.read(other, seal.id)).rejects.toMatchObject(missing);
		await grants(["settings.use_company_seal"]);
		await expect(tools.saveEdits(actor, save)).rejects.toMatchObject(missing);
		await tools.delete(actor, saved.id);
		expect((await seals.logs(admin, { limit: 20 })).items).toEqual(entries);
	} finally {
		await grants([]);
		await db.member.update({ where: { id: other }, data: { role: "member" } });
		await db.pdfToolSealLog.deleteMany({ where: { actorId: actor } });
		await seals.remove(admin, seal.id);
		await db.pdfToolSeal.delete({ where: { id: seal.id } });
		await db.organization.delete({ where: { id: org.id } });
	}
});
test("a region OCR callback returns only the selected line to its owner without creating a document", async () => {
	const file = await upload(),
		now = new Date();
	const task = await db.agentTask.create({
		data: {
			pdfFileId: file.id,
			userId: actor,
			ocrRequest: {
				fileId: file.id,
				baseSha256: file.sha256,
				start: 0,
				end: 0,
				force: true,
				region: { x: 2, y: 2, width: 45, height: 20 },
			},
			kind: "pdf-ocr",
			reason: "PDF 扫描文字预填",
			dueAt: now,
			startedAt: now,
			attempts: 1,
			leasedUntil: new Date(Date.now() + 60000),
		},
	});
	const before = await db.pdfToolFile.count({ where: { parentId: file.id } });
	try {
		await service.finishOcr(task.id, 1, [
			{
				page: 0,
				lines: [
					{ text: "中文", x: 3, y: 4, width: 20, height: 15 },
					{ text: "其他行", x: 3, y: 50, width: 20, height: 15 },
				],
			},
		]);
		expect(await service.ocrStatus(actor, file.id, task.id)).toMatchObject({
			state: "completed",
			prefill: "中文",
		});
		await expect(
			service.ocrStatus(other, file.id, task.id),
		).rejects.toMatchObject({ code: "FILE_NOT_FOUND" });
		expect(await db.pdfToolFile.count({ where: { parentId: file.id } })).toBe(
			before,
		);
	} finally {
		await db.agentTask.delete({ where: { id: task.id } });
	}
});
test("removal preview rechecks ownership and version even after a successful render and creates no file", async () => {
	const { scanFixture } = await import("./fixtures/pdf-tools/object-fixtures");
	const source = await scanFixture([0], false, true);
	const tools = new PdfToolsService(db, pdfEngine);
	const file = await tools.upload(actor, {
		...(await writeCustomerDocument(
			files,
			Buffer.from(source),
			PDF_TOOL_MAX_BYTES,
		)),
		name: "预览.pdf",
	});
	const ad = (await tools.pageImages(actor, file.id)).pages[0]!.images[1]!;
	const input = {
		fileId: file.id,
		baseSha256: file.sha256,
		page: 0,
		removals: [{ ...ad, kind: "removeImage" as const, page: 0, id: "ad" }],
	};
	expect(await tools.removalPreview(actor, input)).toStartWith(
		"data:image/png",
	);
	for (const user of [other, admin])
		await expect(tools.removalPreview(user, input)).rejects.toMatchObject({
			status: 404,
		});
	await expect(
		tools.removalPreview(actor, { ...input, baseSha256: "0".repeat(64) }),
	).rejects.toMatchObject({ code: "FILE_CHANGED" });
	expect(await db.pdfToolFile.count({ where: { parentId: file.id } })).toBe(0);
	expect((await tools.download(actor, file.id)).bytes).toEqual(
		Buffer.from(source),
	);
});
test("line OCR checks ownership and version before returning even a cached scan result", async () => {
	const tools = new PdfToolsService(db, pdfEngine);
	const source = await tools.upload(actor, {
		...(await writeCustomerDocument(
			files,
			Buffer.from(await inlineFixture()),
			PDF_TOOL_MAX_BYTES,
		)),
		name: "改字.pdf",
	});
	const base = { fileId: source.id, baseSha256: source.sha256, page: 1 };
	const rows = await tools.pageObjects(actor, base);
	const line = rows.find((r) => r.kind === "scan" && r.regionType === "line");
	if (line?.kind !== "scan") throw new Error("Fixture line missing");
	expect(line.color).toBe("#171717");
	const { x, y, width, height } = line;
	const input = {
		...base,
		imageId: line.imageId,
		box: { x, y, width, height },
	};
	const inference = spyOn(ocrBridge, "recognizeScanLine").mockResolvedValue(
		"INVOICE 12345",
	);
	try {
		expect(await tools.recognizeLine(actor, input)).toBe("INVOICE 12345");
		expect(await tools.recognizeLine(actor, input)).toBe("INVOICE 12345");
		expect(inference).toHaveBeenCalledTimes(1);
		await expect(tools.recognizeLine(other, input)).rejects.toMatchObject({
			status: 404,
		});
		await expect(
			tools.recognizeLine(actor, { ...input, baseSha256: "0".repeat(64) }),
		).rejects.toMatchObject({ code: "FILE_CHANGED" });
		expect(
			await tools.recognizeLine(actor, {
				...input,
				box: { ...input.box, x: x + 1 },
			}),
		).toBeNull();
		expect(inference).toHaveBeenCalledTimes(1);
	} finally {
		inference.mockRestore();
	}
});
test("cached layout is scoped to file version and page and checked against current membership", async () => {
	const file = await upload(),
		seen: number[] = [];
	const cached = new PdfToolsService(db, {
		...engine,
		pageObjects: async (_bytes, page) => {
			seen.push(page);
			return [];
		},
	});
	const input = { fileId: file.id, baseSha256: file.sha256, page: 0 };
	await Promise.all([
		cached.pageObjects(actor, input),
		cached.pageObjects(actor, input),
	]);
	await cached.pageObjects(actor, { ...input, page: 1 });
	expect(seen).toEqual([0, 1]);
	await expect(cached.pageObjects(admin, input)).rejects.toBeDefined();
	await expect(
		cached.pageObjects(actor, { ...input, baseSha256: "0".repeat(64) }),
	).rejects.toMatchObject({ code: "FILE_CHANGED" });
	expect(seen).toEqual([0, 1]);
});

test("object analysis and save recheck the original version at read and inside publication", async () => {
	const file = await upload(),
		version = "9".repeat(64);
	await expect(
		service.pageObjects(actor, {
			fileId: file.id,
			baseSha256: version,
			page: 0,
		}),
	).rejects.toMatchObject({ code: "FILE_CHANGED" });
	const concurrent = new PdfToolsService(db, {
		...engine,
		applyPdfEdits: async (bytes) => {
			await db.pdfToolFile.update({
				where: { id: file.id },
				data: { sha256: version },
			});
			return bytes;
		},
	});
	const input = pdfToolSaveEditsInput.parse({
		fileId: file.id,
		baseSha256: file.sha256,
		edits: {
			version: 1,
			elements: [
				{
					id: "erase",
					page: 0,
					kind: "eraseRegion",
					imageId: "scan",
					x: 2,
					y: 3,
					width: 4,
					height: 5,
				},
			],
		},
	});
	await expect(concurrent.saveEdits(actor, input)).rejects.toMatchObject({
		code: "FILE_CHANGED",
	});
	expect(await db.pdfToolFile.count({ where: { parentId: file.id } })).toBe(0);
});
test("toolbox ownership applies to members and admins on every entry point", async () => {
	const file = await upload();
	for (const user of [other, admin]) {
		expect((await service.list(user, { limit: 100 })).items).toEqual([]);
		for (const call of [
			() => service.pageImages(user, file.id),
			() =>
				service.pageObjects(user, {
					fileId: file.id,
					baseSha256: file.sha256,
					page: 0,
				}),
			() => service.formFields(user, file.id),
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
test("organize and split publish private results atomically and recheck their sources", async () => {
	const tools = new PdfToolsService(db, pdfEngine);
	const original = await PDFDocument.create();
	original.addPage([200, 300]);
	original.addPage([210, 300]);
	const blob = await original.save();
	const add = async (owner: string, name: string) =>
		tools.upload(owner, {
			...(await writeCustomerDocument(
				files,
				Buffer.from(blob),
				PDF_TOOL_MAX_BYTES,
			)),
			name,
		});
	const first = await add(actor, "合同.pdf");
	const second = await add(actor, "附录.pdf");
	const make = (rows: (typeof first)[]) =>
		pdfToolPagePlanInput.parse({
			sources: rows.map((row) => ({ fileId: row.id, sha256: row.sha256 })),
			pages: rows.map((_, source) => ({ type: "source", source, page: 1 })),
		});
	const split = {
		fileId: first.id,
		baseSha256: first.sha256,
		ranges: [
			{ start: 0, end: 0 },
			{ start: 1, end: 1 },
		],
	};
	const stale = new Date("2000-01-01");
	await db.pdfToolFile.update({
		where: { id: first.id },
		data: {
			lastUsedAt: stale,
			attachmentKind: "customerDocument",
			sourceDocumentId: actor,
			sourceLabel: "客户",
			sourceSha256: first.sha256,
		},
	});
	const single = await tools.organize(actor, make([first]));
	expect(single).toMatchObject({
		name: "合同（已整理）.pdf",
		sourceKind: "organize",
		parentId: first.id,
		sourceLabel: "客户",
		sourceSha256: first.sha256,
	});
	const merged = await tools.organize(actor, make([first, second]));
	expect(merged).toMatchObject({
		name: "合并文件.pdf",
		sourceKind: "organize",
		parentId: null,
		attachmentKind: null,
		sourceLabel: null,
		pageCount: 2,
	});
	const parts = (await tools.split(actor, split)).files;
	expect(parts.map((row) => row.name)).toEqual([
		"合同（第 1–1 页）.pdf",
		"合同（第 2–2 页）.pdf",
	]);
	for (const part of parts)
		expect(part).toMatchObject({
			sourceKind: "split",
			parentId: first.id,
			pageCount: 1,
			sourceLabel: "客户",
		});
	expect(
		(
			await db.pdfToolFile.findUniqueOrThrow({ where: { id: first.id } })
		).lastUsedAt.getTime(),
	).toBeGreaterThan(stale.getTime());
	const foreign = await add(other, "他人.pdf");
	try {
		for (const user of [other, admin])
			await expect(tools.split(user, split)).rejects.toMatchObject({
				code: "FILE_NOT_FOUND",
			});
		await expect(
			tools.organize(actor, make([first, foreign])),
		).rejects.toMatchObject({ code: "FILE_NOT_FOUND" });
		const changed = make([first, second]);
		changed.sources[1]!.sha256 = "0".repeat(64);
		await expect(tools.organize(actor, changed)).rejects.toMatchObject({
			code: "FILE_CHANGED",
		});
		await expect(
			tools.split(actor, { ...split, baseSha256: "0".repeat(64) }),
		).rejects.toMatchObject({ code: "FILE_CHANGED" });
		const before = (await readdir(files)).sort();
		const count = await db.pdfToolFile.count();
		const raced = new PdfToolsService(db, {
			...pdfEngine,
			splitPdf: async function* (bytes, ranges) {
				yield* pdfEngine.splitPdf(bytes, ranges);
				await db.pdfToolFile.update({
					where: { id: first.id },
					data: { sha256: "0".repeat(64) },
				});
			},
		});
		await expect(raced.split(actor, split)).rejects.toMatchObject({
			code: "FILE_CHANGED",
		});
		expect((await readdir(files)).sort()).toEqual(before);
		expect(await db.pdfToolFile.count()).toBe(count);
	} finally {
		await tools.delete(other, foreign.id);
	}
});
test("missing renderer disables redaction and returns its contract code", async () => {
	const file = await upload();
	const tools = new PdfToolsService(db, {
		...engine,
		redactionAvailable: async () => false,
	});
	expect(await tools.capabilities()).toMatchObject({
		organize: true,
		redaction: false,
		editingEnabled: true,
	});
	const input = edits(file.id, file.sha256);
	input.edits.elements = [
		{
			kind: "redact",
			id: "mask",
			page: 0,
			x: 0,
			y: 0,
			width: 1,
			height: 1,
			color: "#ffffff",
		},
	];
	await expect(tools.saveEdits(actor, input)).rejects.toMatchObject({
		code: "REDACTION_UNAVAILABLE",
	});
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
		await grants([]);
		const adminHeaders = {
			cookie: adminCookie,
			"content-type": "application/json",
		};
		const result = await fetch(base + "/api/trpc/pdfTools.seals.create", {
			method: "POST",
			headers: adminHeaders,
			body: JSON.stringify({
				name: "公章",
				dataUrl:
					"data:image/png;base64," +
					PNG.sync.write(new PNG({ width: 3, height: 4 })).toString("base64"),
			}),
		});
		expect(result.status).toBe(200);
		const sealId = (await result.json()).result.data.id as string;
		try {
			const endpoint = base + "/api/pdf-tools/seals/" + sealId;
			expect(
				(await fetch(endpoint, { headers: { cookie: ownerCookie } })).status,
			).toBe(403);
			const denied = await fetch(base + "/api/trpc/pdfTools.seals.list", {
				headers: { cookie: ownerCookie },
			});
			expect(await denied.json()).toMatchObject({
				error: { message: "SEAL_FORBIDDEN", data: { httpStatus: 403 } },
			});
			await grants(["settings.use_company_seal"]);
			const image = await fetch(endpoint, { headers: { cookie: ownerCookie } });
			expect(image.status).toBe(200);
			expect(image.headers.get("cache-control")).toContain("no-store");
			expect(image.headers.get("content-type")).toBe("image/png");
			await grants([]);
			expect(
				(await fetch(endpoint, { headers: { cookie: ownerCookie } })).status,
			).toBe(403);
		} finally {
			await service.seals.remove(admin, sealId);
			await db.pdfToolSeal.delete({ where: { id: sealId } });
		}

		const png = PNG.sync.write(new PNG({ width: 12, height: 6 }));
		const input = {
			name: "手写签名",
			dataUrl: "data:image/png;base64," + png.toString("base64"),
		};
		const signature = await fetch(
			base + "/api/trpc/pdfTools.signatures.create",
			{
				method: "POST",
				headers: { cookie: ownerCookie, "content-type": "application/json" },
				body: JSON.stringify(input),
			},
		);
		const created = (await signature.json()) as {
			result: { data: { id: string } };
		};
		expect(created).toMatchObject({
			result: { data: { name: input.name, width: 12, height: 6 } },
		});
		const signatureUrl =
			base + "/api/pdf-tools/signatures/" + created.result.data.id;
		const ownPng = await fetch(signatureUrl, {
			headers: { cookie: ownerCookie },
		});
		expect(ownPng.headers.get("content-type")).toContain("image/png");
		expect(Buffer.from(await ownPng.arrayBuffer()).equals(png)).toBe(true);
		expect(
			(await fetch(signatureUrl, { headers: { cookie: adminCookie } })).status,
		).toBe(404);
		const hidden = await fetch(base + "/api/trpc/pdfTools.signatures.list", {
			headers: { cookie: adminCookie },
		});
		expect(await hidden.json()).toMatchObject({ result: { data: [] } });
		const deleted = await fetch(base + "/api/trpc/pdfTools.signatures.delete", {
			method: "POST",
			headers: { cookie: ownerCookie, "content-type": "application/json" },
			body: JSON.stringify({ signatureId: created.result.data.id }),
		});
		expect(await deleted.json()).toMatchObject({
			result: { data: { id: created.result.data.id } },
		});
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
		for (const [method, input] of [
			["organize", { sources: [{ fileId: id, sha256 }], pages: [] }],
			[
				"split",
				{ fileId: id, baseSha256: sha256, ranges: [{ start: -1, end: 0 }] },
			],
		] as const) {
			const result = await fetch(base + "/api/trpc/pdfTools." + method, {
				method: "POST",
				headers: { cookie: ownerCookie, "content-type": "application/json" },
				body: JSON.stringify(input),
			});
			expect(await result.json()).toMatchObject({
				error: { message: "PAGE_PLAN_INVALID" },
			});
		}
		const realDoc = await PDFDocument.create();
		const faceBytes = await readFile(
			createRequire(import.meta.url).resolve(
				"pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf",
			),
		);
		realDoc.registerFontkit(fontkit);
		const face = await realDoc.embedFont(faceBytes, {
			subset: false,
			customName: "LiberationSans",
		});
		realDoc
			.addPage([200, 300])
			.drawText("Contract", { font: face, size: 12, x: 10, y: 100 });
		const real = await service.upload(actor, {
			...(await writeCustomerDocument(
				files,
				Buffer.from(await realDoc.save()),
				PDF_TOOL_MAX_BYTES,
			)),
			name: "原始.pdf",
		});
		const row = (await pdfEngine.pageObjects(await realDoc.save(), 0)).find(
			(o) => o.kind === "text",
		)!;
		const fontUrl =
			base +
			"/api/pdf-tools/files/" +
			real.id +
			"/font?page=0&key=" +
			encodeURIComponent(row.sourceFont!);
		const fontResponse = await fetch(fontUrl, {
			headers: { cookie: ownerCookie },
		});
		expect(fontResponse.status).toBe(200);
		expect(fontResponse.headers.get("cache-control")).toContain("no-store");
		expect(Buffer.from((await fontResponse.json()).data, "base64")).toEqual(
			faceBytes,
		);
		expect(
			(await fetch(fontUrl, { headers: { cookie: adminCookie } })).status,
		).toBe(404);
		const mutate = async (name: string, input: unknown) =>
			(
				await fetch(base + "/api/trpc/pdfTools." + name, {
					method: "POST",
					headers: { cookie: ownerCookie, "content-type": "application/json" },
					body: JSON.stringify(input),
				})
			).json();
		expect(
			await mutate("organize", {
				sources: [{ fileId: real.id, sha256: real.sha256 }],
				pages: [{ type: "source", page: 0, source: 0 }],
				name: "自定义.pdf",
			}),
		).toMatchObject({
			result: {
				data: { parentId: real.id, sourceKind: "organize", name: "自定义.pdf" },
			},
		});
		expect(
			await mutate("split", {
				fileId: real.id,
				baseSha256: real.sha256,
				ranges: [{ start: 0, end: 0 }],
			}),
		).toMatchObject({
			result: { data: { files: [{ parentId: real.id, sourceKind: "split" }] } },
		});
		const originalApply = engine.applyPdfEdits;
		try {
			engine.applyPdfEdits = async () => {
				throw new SharedRedactionContentError([2, 4]);
			};
			expect(await mutate("saveEdits", edits(id, sha256))).toMatchObject({
				error: {
					message: "REDACTION_SHARED_CONTENT",
					data: { relatedPages: [2, 4], httpStatus: 409 },
				},
			});
		} finally {
			engine.applyPdfEdits = originalApply;
		}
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
