import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { confirmExcelInput } from "../src/quotations/excel-quotation.contracts";
import { ExcelQuotationController } from "../src/quotations/excel-quotation.controller";
import {
	ExcelQuotationFiles,
	quotationStorage,
} from "../src/quotations/excel-quotation-files.service";
import { revisionInput } from "../src/quotations/quotations.contracts";
import { QuotationsService } from "../src/quotations/quotations.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

test("Ingcho 油醋瓶从上传确认、并发去重到改价回填及原文件取回", async () => {
	const url = new URL(process.env.DATABASE_URL ?? "");
	if (
		!(
			url.hostname === "127.0.0.1" &&
			/^\/quotation_isolated_test_[a-f0-9]{32}$/.test(url.pathname) &&
			url.pathname.slice(1) === process.env.OWNED_TEST_DATABASE
		)
	)
		requireOwnedMailDatabase();
	const root = await mkdtemp(join(tmpdir(), "ingcho-excel-test-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	const converter = process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	try {
		const actor = randomUUID(),
			outsider = randomUUID(),
			companyId = randomUUID();
		await db.organization.upsert({
			where: { id: WORKSPACE_ID },
			create: {
				id: WORKSPACE_ID,
				name: "Ingcho Demo",
				slug: "ingcho-demo",
				createdAt: new Date(),
			},
			update: {},
		});
		await db.accessPolicy.upsert({
			where: { id: WORKSPACE_ID },
			create: { id: WORKSPACE_ID, enabled: true },
			update: { enabled: true },
		});
		for (const id of [actor, outsider]) {
			await db.user.create({
				data: { id, name: id, email: `${id}@example.invalid` },
			});
			await db.member.create({
				data: {
					id,
					userId: id,
					role: "member",
					organizationId: WORKSPACE_ID,
					createdAt: new Date(),
				},
			});
			await db.accessRole.create({
				data: {
					id,
					name: id,
					grants: [
						{ resource: "company", action: "read", scope: "own" },
						{ resource: "company", action: "update", scope: "own" },
					],
				},
			});
			await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
		}
		await db.company.create({
			data: {
				id: companyId,
				name: "Ingcho bottle acceptance",
				ownerId: actor,
				poolState: "PRIVATE",
			},
		});
		const scoped = accessDatabase(db),
			files = new ExcelQuotationFiles(scoped),
			quotes = new QuotationsService(scoped),
			access = new AccessService(db),
			controller = new ExcelQuotationController(scoped, files);
		const run = async <T>(
			id: string,
			method: string,
			write: boolean,
			fn: () => Promise<T>,
		) =>
			withAccess(
				await access.requestContext(id, `quotations.${method}`, write),
				fn,
			);
		const source = await readFile(
			new URL(
				"../../../docs/plan/historical-quotation-samples/ingcho-quotation.xlsx",
				import.meta.url,
			),
		);
		const form = new FormData();
		form.append(
			"file",
			new Blob([Uint8Array.from(source)]),
			"ingcho-quotation.xlsx",
		);
		const request = new Request("http://localhost/upload", {
			method: "POST",
			body: form,
		});
		const body = Buffer.from(await request.arrayBuffer());
		const boundary = body.subarray(2, body.indexOf("\r\n")).toString();
		const incoming = Object.assign(Readable.from(body), {
			headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
		});
		const { draft, uploadToken } = await controller.upload(
			{ user: { id: actor } } as never,
			companyId,
			"1",
			incoming as never,
		);
		expect(draft.items.map((i) => i.rowIndex)).toEqual([
			16, 20, 22, 26, 28, 32, 33,
		]);
		expect(draft.items[0]?.cells.unitPrice).toBe("F16");
		expect(draft.groups.map((g) => g.address)).toEqual(["G21", "G27", "G34"]);
		expect(draft.items[0]?.specCells.length).toBeGreaterThan(1);
		expect(await db.quotation.count({ where: { companyId } })).toBe(0);
		expect(await db.customerDocument.count({ where: { companyId } })).toBe(0);
		const input = confirmExcelInput.parse({
			...draft,
			companyId,
			uploadToken,
			exchangeRate: null,
		});
		await expect(files.confirm(outsider, input)).rejects.toThrow("草稿");
		const save = () =>
			run(actor, "confirmImport", true, () => files.confirm(actor, input));
		const attempts = await Promise.allSettled([save(), save()]);
		const saved = attempts.find((x) => x.status === "fulfilled");
		if (!saved)
			throw attempts[0]?.status === "rejected"
				? attempts[0].reason
				: new Error("Missing quotation");
		const rejected = attempts.find((x) => x.status === "rejected");
		expect(rejected?.reason.message).toContain(saved.value.id);
		expect(await db.customerDocument.count({ where: { companyId } })).toBe(1);
		const first = await db.quotation.findUniqueOrThrow({
			where: { id: saved.value.id },
			include: { items: { orderBy: { sortOrder: "asc" } } },
		});
		expect(first.total.toString()).toBe("850");
		expect(first.dealId).toBeNull();
		expect(first.originalQuoteNumber).toBe("DEMO-X-001");
		expect(first.quoteNumber).not.toBe(first.originalQuoteNumber);
		const edit = revisionInput.parse({
			...first,
			parentQuotationId: first.id,
			expectedRowVersion: first.rowVersion,
			items: first.items.map((item, i) => ({
				...item,
				quantity: item.quantity.toString(),
				unitPrice: i === 0 ? "3.25" : item.unitPrice.toString(),
			})),
		});
		const second = await run(actor, "createRevision", true, () =>
			quotes.createRevision(actor, edit),
		);
		expect(second.version).toBe(2);
		const revised = await db.quotation.findUniqueOrThrow({
			where: { id: second.id },
		});
		expect(revised.total.toString()).toBe("890");
		expect(
			(
				await db.quotation.findUniqueOrThrow({ where: { id: first.id } })
			).total.toString(),
		).toBe("850");
		await expect(
			run(outsider, "detail", false, () => files.download(second.id, "source")),
		).rejects.toThrow();
		await expect(
			run(outsider, "detail", false, () =>
				files.download(second.id, "xlsx", "double-g"),
			),
		).rejects.toThrow("报价不存在或无读取权限");
		expect(
			await run(actor, "listTemplates", false, () => files.listTemplates()),
		).toEqual([]);
		await expect(
			run(actor, "detail", false, () =>
				files.download(second.id, "pdf", "double-g"),
			),
		).rejects.toThrow("当前工作区没有此报价模板");
		const untouched = await run(actor, "detail", false, () =>
			files.download(second.id, "source"),
		);
		expect(untouched.bytes.equals(source)).toBe(true);
		const filled = await run(actor, "detail", false, () =>
			files.download(second.id, "template"),
		);
		const original = new ExcelJS.Workbook(),
			result = new ExcelJS.Workbook();
		await original.xlsx.load(Uint8Array.from(source).buffer);
		await result.xlsx.load(Uint8Array.from(filled.bytes).buffer);
		expect(result.worksheets.map((s) => s.name)).toEqual(
			original.worksheets.map((s) => s.name),
		);
		const sheet = result.getWorksheet("Quotation")!,
			originalSheet = original.getWorksheet("Quotation")!;
		expect(sheet.getCell("C6").value).toBe(second.quoteNumber);
		expect(sheet.getCell("F16").value).toBe(3.25);
		expect(sheet.getCell("G16").formula).toBe(
			originalSheet.getCell("G16").formula,
		);
		expect(sheet.getCell("G16").result).toBe(130);
		expect(["G21", "G27", "G34"].map((c) => sheet.getCell(c).value)).toEqual([
			140, 260, 490,
		]);
		expect(sheet.model.merges).toEqual(originalSheet.model.merges);
		expect(sheet.getImages()).toHaveLength(8);
		const a = await JSZip.loadAsync(source),
			b = await JSZip.loadAsync(filled.bytes);
		const objects = (z: JSZip) =>
			Object.keys(z.files)
				.filter((k) => /^xl\/(?:media|drawings)\//.test(k) && !z.files[k]?.dir)
				.sort();
		expect(objects(a)).toEqual(objects(b));
		for (const key of objects(a))
			expect(
				(await a.file(key)!.async("nodebuffer")).equals(
					await b.file(key)!.async("nodebuffer"),
				),
			).toBe(true);
		if (process.env.INGCHO_M2_EXPORT_FIXTURE)
			await writeFile(process.env.INGCHO_M2_EXPORT_FIXTURE, filled.bytes);
		await files.cleanup(Date.now() + 25 * 3600000);
		await expect(save()).rejects.toThrow("草稿");
		delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		expect(quotationStorage).toThrow("存储尚未配置");
		const lookup = await run(actor, "lookupItems", false, () =>
			quotes.lookupItems({ companyId, q: "TEST-B01", limit: 10 }),
		);
		expect(lookup.length).toBe(2);
		delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
		await expect(
			run(actor, "detail", false, () => files.download(second.id, "pdf")),
		).rejects.toThrow("PDF 转换器尚未配置");
	} finally {
		if (converter === undefined)
			delete process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH;
		else process.env.ORDER_DOCUMENT_PDF_CONVERTER_PATH = converter;
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		await rm(root, { recursive: true, force: true });
	}
}, 30000);
