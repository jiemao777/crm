import { expect, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import JSZip from "jszip";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import {
	confirmExcelInput,
	confirmMailQuote,
} from "../src/quotations/excel-quotation.contracts";
import { ExcelQuotationController } from "../src/quotations/excel-quotation.controller";
import {
	ExcelQuotationFiles,
	quotationStorage,
} from "../src/quotations/excel-quotation-files.service";
import { MailQuotationService } from "../src/quotations/mail-quotation.service";
import { revisionInput } from "../src/quotations/quotations.contracts";
import { QuotationsService } from "../src/quotations/quotations.service";
import {
	exportWordQuotation,
	parseWordQuotation,
} from "../src/quotations/word-quotation";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

test("Pangoo 形式发票从上传确认、重复导入校验到改价回填及原文件取回", async () => {
	const url = new URL(process.env.DATABASE_URL ?? "");
	if (
		!(
			url.hostname === "127.0.0.1" &&
			/^\/quotation_isolated_test_[a-f0-9]{32}$/.test(url.pathname) &&
			url.pathname.slice(1) === process.env.OWNED_TEST_DATABASE
		)
	)
		requireOwnedMailDatabase();
	const root = await mkdtemp(join(tmpdir(), "pangoo-excel-test-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	const oldSecret = process.env.AGENT_BRIDGE_SECRET,
		oldUrl = process.env.AGENT_URL;
	const originalAi = await db.appSetting.findUnique({ where: { id: "app" } });
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	try {
		const actor = randomUUID(),
			outsider = randomUUID(),
			companyId = randomUUID();
		await db.organization.upsert({
			where: { id: WORKSPACE_ID },
			create: {
				id: WORKSPACE_ID,
				name: "Pangoo Demo",
				slug: "pangoo-demo",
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
				data: { id, name: id, email: id + "@example.invalid" },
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
						{ resource: "mail", action: "read", scope: "own" },
					],
				},
			});
			await db.accessMember.create({ data: { userId: id, roleIds: [id] } });
		}
		await db.company.create({
			data: {
				id: companyId,
				name: "Pangoo Word acceptance",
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
				await access.requestContext(id, "quotations." + method, write),
				fn,
			);
		const source = await readFile(
			new URL(
				"../../../docs/plan/historical-quotation-samples/pangoo-quotation.docx",
				import.meta.url,
			),
		);
		const form = new FormData();
		form.append(
			"file",
			new Blob([Uint8Array.from(source)]),
			"pangoo-quotation.docx",
		);
		const request = new Request("http://localhost/upload", {
			method: "POST",
			body: form,
		});
		const uploadBytes = Buffer.from(await request.arrayBuffer());
		const boundary = uploadBytes
			.subarray(2, uploadBytes.indexOf("\r\n"))
			.toString();
		const incoming = Object.assign(Readable.from(uploadBytes), {
			headers: { "content-type": "multipart/form-data; boundary=" + boundary },
		});
		const { draft, uploadToken } = await controller.upload(
			{ user: { id: actor } } as never,
			companyId,
			"1",
			incoming as never,
		);
		expect(draft.items.map((i) => [i.productName, i.lineTotal])).toEqual([
			["Sample granules", "85"],
			["Sample powder", "84"],
			["Freight", "12"],
		]);
		expect(draft.quotationDate).toBe("2026-10-16");
		expect(draft.currency).toBe("USD");
		expect(await db.quotation.count({ where: { companyId } })).toBe(0);
		const input = confirmExcelInput.parse({
			...draft,
			companyId,
			uploadToken,
			exchangeRate: null,
		});
		const saved = await run(actor, "confirmImport", true, () =>
			files.confirm(actor, input),
		);
		await expect(
			run(actor, "confirmImport", true, () => files.confirm(actor, input)),
		).rejects.toThrow("已导入");
		const rootQuote = await db.quotation.findUniqueOrThrow({
			where: { id: saved.id },
			include: { items: { orderBy: { sortOrder: "asc" } } },
		});
		expect(rootQuote.sourceType).toBe("WORD");
		expect(rootQuote.total.toString()).toBe("181");
		expect(rootQuote.dealId).toBeNull();
		expect(rootQuote.items[0]?.sourceLocation).toMatchObject({
			kind: "word",
			tableIndex: 3,
			rowIndex: 2,
			cells: { productName: 2, unitPrice: 4, lineTotal: 5 },
		});
		const edit = revisionInput.parse({
			...rootQuote,
			parentQuotationId: saved.id,
			expectedRowVersion: rootQuote.rowVersion,
			items: rootQuote.items.map((i, n) => ({
				...i,
				productName: n === 0 ? "Revised pellets" : i.productName,
				quantity: i.quantity.toString(),
				unitPrice: n === 0 ? "5.25" : i.unitPrice.toString(),
			})),
		});
		const revision = await run(actor, "createRevision", true, () =>
			quotes.createRevision(actor, edit),
		);
		const filled = await run(actor, "detail", false, () =>
			files.download(revision.id, "template"),
		);
		expect(filled.name.endsWith(".docx")).toBe(true);
		const result = await parseWordQuotation(filled.bytes);
		expect(result.originalQuoteNumber).toBe(revision.quoteNumber);
		expect(result.quotationDate).toBe(
			(await db.quotation.findUniqueOrThrow({ where: { id: revision.id } }))
				.quotationDate!.toISOString()
				.slice(0, 10),
		);
		expect(result.items.map((i) => [i.productName, i.lineTotal])).toEqual([
			["Revised pellets", "105"],
			["Sample powder", "84"],
			["Freight", "12"],
		]);
		expect(
			(
				await db.quotation.findUniqueOrThrow({ where: { id: revision.id } })
			).total.toString(),
		).toBe("201");
		const a = await JSZip.loadAsync(source),
			b = await JSZip.loadAsync(filled.bytes);
		const parts = (zip: JSZip) =>
			Object.keys(zip.files)
				.filter((p) => !zip.files[p]?.dir)
				.sort();
		expect(parts(a)).toEqual(parts(b));
		for (const k of parts(a).filter((k) => k !== "word/document.xml"))
			expect(
				(await a.file(k)!.async("nodebuffer")).equals(
					await b.file(k)!.async("nodebuffer"),
				),
			).toBe(true);
		const xml = await b.file("word/document.xml")!.async("string");
		expect(xml).toContain("TOTAL: USD 201.00");
		expect(xml).not.toContain("granules");
		expect(xml).toContain("Revised pellets");
		expect(xml).toContain("Issue Date: ");
		expect(
			(
				await run(actor, "detail", false, () =>
					files.download(revision.id, "source"),
				)
			).bytes.equals(source),
		).toBe(true);
		if (process.env.PANGOO_M3_WORD_OUTPUT)
			await writeFile(process.env.PANGOO_M3_WORD_OUTPUT, filled.bytes);
		const added = {
			...draft.items[0]!,
			location: null,
			productName: "Extra pellets",
			quantity: "2",
			unitPrice: "6",
		};
		const lines = draft.items.slice(1).map((i) => ({
			...i,
			location: { sheetName: i.sheetName, rowIndex: i.rowIndex },
		}));
		const changed = await exportWordQuotation(source, {
			currency: "USD",
			incoterm: null,
			quotationDate: draft.quotationDate,
			number: draft.originalQuoteNumber,
			items: [...lines, added],
		});
		const changes = await parseWordQuotation(changed);
		expect(changes.items.map((i) => [i.productName, i.rowIndex])).toEqual([
			["Sample powder", 3],
			["Extra pellets", 4],
			["Freight", 5],
		]);
		expect(
			await (await JSZip.loadAsync(changed))
				.file("word/document.xml")!
				.async("string"),
		).toContain("TOTAL: USD 108.00");
		const mail = new MailQuotationService(scoped, files);
		const body =
			"Pangoo sample offer. Revised pellets, 20 kg at USD 5.25/kg, FOB. Valid until 2026-12-15.";
		const thread = await db.emailThread.create({
			data: {
				rootMessageId: randomUUID(),
				companyId,
				lastMessageAt: new Date(),
				firstMessageAt: new Date(),
			},
		});
		const msg = await db.emailMessage.create({
			data: {
				rfcMessageId: randomUUID(),
				threadId: thread.id,
				syncedByUserId: actor,
				fromEmail: "sample@example.invalid",
				recipients: [],
				sentAt: new Date(),
				direction: "INBOUND",
				subject: "Pangoo test quotation",
				body,
			},
		});
		const anchor = { companyId, messageId: msg.id };
		const extract = () =>
			run(actor, "extractFromEmailBody", true, () =>
				mail.extract(actor, anchor),
			);
		expect(
			(
				await run(actor, "emailSources", false, () =>
					mail.options(actor, companyId),
				)
			).map((m) => m.id),
		).toContain(msg.id);
		const hidden = await db.emailMessage.create({
			data: {
				rfcMessageId: randomUUID(),
				threadId: thread.id,
				syncedByUserId: outsider,
				fromEmail: "hidden@example.invalid",
				recipients: [],
				sentAt: new Date(),
				direction: "INBOUND",
				body: "private independent offer",
			},
		});
		await expect(
			run(actor, "extractFromEmailBody", true, () =>
				mail.extract(actor, { companyId, messageId: hidden.id }),
			),
		).rejects.toThrow();
		const excerpt = "Revised pellets, 20 kg at USD 5.25/kg";
		const confirmation = await db.emailMessage.create({
			data: {
				rfcMessageId: randomUUID(),
				threadId: thread.id,
				syncedByUserId: actor,
				fromEmail: "confirm@example.invalid",
				recipients: [],
				direction: "INBOUND",
				sentAt: new Date(),
				body: "Please go ahead.",
				bodyHtml:
					"<p>Please go ahead.</p><blockquote>Delivery fee USD 18.</blockquote>",
			},
		});
		await db.emailMessage.create({
			data: {
				rfcMessageId: randomUUID(),
				threadId: thread.id,
				syncedByUserId: actor,
				fromEmail: "deleted@example.invalid",
				recipients: [],
				direction: "INBOUND",
				sentAt: new Date(),
				body: "withdrawn private note",
				deletedAt: new Date(),
			},
		});
		const output = {
			originalQuoteNumber: null,
			currency: "USD",
			quotationDate: null,
			validUntil: "2026-12-15",
			exchangeRate: null,
			incoterm: "FOB" as const,
			items: [
				{
					productName: "Revised pellets",
					quantity: "20",
					unitPrice: "5.25",
					sku: null,
					specification: null,
					unit: "kg",
					excerpt,
				},
			],
		};
		let calls = 0,
			fail = false;
		let threadPrompt = "";
		const provider = Bun.serve({
			port: 0,
			hostname: "127.0.0.1",
			async fetch(req) {
				calls++;
				if (fail) return new Response(null, { status: 500 });
				const data = await req.json();
				const prompt = JSON.stringify(data.messages);
				const isThread = prompt.includes("chronological correspondence");
				if (isThread) threadPrompt = prompt;
				const mapped = {
					headerRow: 1,
					columns: [
						{ field: "productName", column: "B" },
						{ field: "quantity", column: "C" },
						{ field: "unitPrice", column: "D" },
					],
				};
				return Response.json({
					id: "local",
					model: "fixture",
					created: 1,
					object: "chat.completion",
					choices: [
						{
							index: 0,
							finish_reason: "stop",
							message: {
								role: "assistant",
								content: JSON.stringify(
									prompt.includes("map only supported")
										? mapped
										: isThread
											? {
													...output,
													flatFees: [
														{
															productName: "运费",
															amount: "18",
															specification: null,
															sourceLine: Number(
																prompt.match(
																	/\[(\d+)\] Delivery fee USD 18/,
																)?.[1],
															),
															excerpt: "转述的运费金额",
														},
													],
													terms: [
														{
															kind: "other",
															description: "Unverified",
															excerpt: "private independent offer",
														},
													],
												}
											: output,
								),
							},
						},
					],
					usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
				});
			},
		});
		const key = randomUUID();
		const agent = Bun.spawn(
			[process.execPath, "test/quotation-channel.fixture.ts"],
			{
				cwd: fileURLToPath(new URL("../../agent/", import.meta.url)),
				env: {
					...process.env,
					AGENT_BRIDGE_SECRET: key,
					ZAI_API_KEY: "fixture",
					ZAI_API_BASE_URL: provider.url.origin + "/v1",
					ZAI_MODEL: "fixture",
				},
				stdout: "pipe",
				stderr: "inherit",
			},
		);
		try {
			const reader = agent.stdout.getReader();
			const { value } = await reader.read();
			reader.releaseLock();
			const endpoint = new TextDecoder().decode(value).trim();
			if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(endpoint))
				throw Error("Local Agent fixture failed to start");
			process.env.AGENT_URL = endpoint;
			delete process.env.AGENT_BRIDGE_SECRET;
			expect((await extract()).notice).toBe("AI 未配置");
			process.env.AGENT_BRIDGE_SECRET = "wrong";
			expect((await extract()).notice).toBe("AI 连接配置不一致");
			process.env.AGENT_BRIDGE_SECRET = key;
			await db.appSetting.upsert({
				where: { id: "app" },
				create: { id: "app", aiEnabled: false },
				update: { aiEnabled: false },
			});
			expect((await extract()).notice).toBe("工作区 AI 已关闭");
			expect(calls).toBe(0);
			await db.appSetting.update({
				where: { id: "app" },
				data: { aiEnabled: true },
			});
			const success = await extract();
			expect(success.result).toEqual(output);
			expect(calls).toBe(1);
			expect(success.text).toBe(body);
			const threadAnchor = {
				companyId,
				messageId: confirmation.id,
				scope: "thread" as const,
			};
			const preview = await run(actor, "extractFromEmailBody", true, () =>
				mail.extract(actor, threadAnchor),
			);
			expect(preview.messageCount).toBe(2);
			expect(preview.result?.items).toEqual([
				...output.items,
				{
					productName: "运费",
					quantity: "1",
					unit: "项",
					unitPrice: "18",
					sku: null,
					specification: null,
					excerpt: "Delivery fee USD 18.",
				},
			]);
			expect(preview.terms).toHaveLength(0);
			expect(preview.notice).toContain("部分引文");
			for (const text of [preview.text, threadPrompt]) {
				expect(text).toContain(excerpt);
				expect(text).toContain("Please go ahead.");
				expect(text).toContain("Delivery fee USD 18.");
				expect(text).not.toContain("private independent offer");
				expect(text).not.toContain("withdrawn private note");
			}
			const suggestion = await run(actor, "suggestColumns", true, () =>
				files.suggest(actor, companyId, uploadToken, "表 3"),
			);
			expect(suggestion.mapping?.columns.unitPrice).toBe("D");
			fail = true;
			expect((await extract()).notice).toBe("AI 暂不可用");
			const timed = spyOn(AbortSignal, "timeout").mockReturnValue(
				AbortSignal.abort(new DOMException("Timeout", "TimeoutError")),
			);
			try {
				expect((await extract()).notice).toBe("AI 暂不可用");
			} finally {
				timed.mockRestore();
			}
			process.env.AGENT_URL = "http://127.0.0.1:1";
			expect((await extract()).notice).toBe("AI 暂不可用");
			expect(
				await db.quotation.count({
					where: { companyId, sourceType: "EMAIL_TEXT" },
				}),
			).toBe(0);
			const manual = confirmMailQuote.parse({ ...output, ...anchor });
			const save = (input: typeof manual) =>
				run(actor, "confirmEmailImport", true, () =>
					mail.confirm(actor, input),
				);
			await expect(
				save({
					...manual,
					items: [{ ...manual.items[0]!, excerpt: "not from the message" }],
				}),
			).rejects.toThrow("引用");
			delete process.env.AGENT_BRIDGE_SECRET;
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
			const confirmed = await save(manual);
			await expect(
				save({
					...manual,
					...threadAnchor,
					items: [{ ...manual.items[0]!, excerpt: "withdrawn private note" }],
				}),
			).rejects.toThrow("引用");
			const threadSaved = await save({
				...manual,
				...threadAnchor,
				items: confirmMailQuote.parse({
					...manual,
					items: preview.result?.items,
				}).items,
				terms: preview.terms,
			});
			const full = await db.quotation.findUniqueOrThrow({
				where: { id: threadSaved.id },
				include: { items: true },
			});
			expect(
				full.items.find((i) => i.productName === "Revised pellets")
					?.sourceLocation,
			).toEqual({
				kind: "email",
				messageId: msg.id,
				excerpt,
			});
			expect(
				full.items.find((i) => i.productName === "运费")?.sourceLocation,
			).toEqual({
				kind: "email",
				messageId: confirmation.id,
				excerpt: "Delivery fee USD 18.",
			});
			expect(full.total.toString()).toBe("123");
			const stored = await db.quotation.findUniqueOrThrow({
				where: { id: confirmed.id },
				include: { items: true },
			});
			expect(stored.sourceType).toBe("EMAIL_TEXT");
			expect(stored.sourceEmailMessageId).toBe(msg.id);
			expect(stored.total.toString()).toBe("105");
			expect(stored.items[0]?.sourceLocation).toEqual({
				kind: "email",
				excerpt,
			});
		} finally {
			agent.kill();
			await agent.exited;
			await provider.stop(true);
		}
	} finally {
		if (originalAi)
			await db.appSetting.update({
				where: { id: "app" },
				data: { aiEnabled: originalAi.aiEnabled },
			});
		else await db.appSetting.deleteMany({ where: { id: "app" } });
		for (const [key, value] of [
			["AGENT_BRIDGE_SECRET", oldSecret],
			["AGENT_URL", oldUrl],
			["CUSTOMER_DOCUMENT_STORAGE_DIR", previous],
		] as const) {
			if (value === undefined) delete process.env[key];
			else process.env[key] = value;
		}
		await rm(root, { recursive: true, force: true });
	}
}, 60000);
