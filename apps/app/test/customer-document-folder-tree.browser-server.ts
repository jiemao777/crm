import { mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { withVerifiedCustomerDocumentBundle } from "../../api/src/companies/customer-document-bundle";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../../api/src/companies/customer-document-storage";
import {
	customerDocumentBundleInput,
	customerDocumentMailArchiveInput,
	customerDocumentMoveInput,
	customerDocumentSelectionInput,
} from "../../api/src/companies/customer-documents.contracts";
import { applySalesOrderDocumentExportSteps } from "../../api/src/deals/sales-order-document-export";
import {
	salesOrderDocumentGrid,
	salesOrderDocumentGridInput,
} from "../../api/src/deals/sales-order-document-grid";
import { restructureSalesOrderDocumentTemplate } from "../../api/src/deals/sales-order-document-structure";
import {
	salesOrderDocumentStructureOperations,
	salesOrderDocumentTemplateStructureInput,
} from "../../api/src/deals/sales-order-document-structure.contracts";
import {
	type salesOrderDocumentBindings,
	salesOrderDocumentGenerateInput,
	salesOrderDocumentPreviewInput,
	salesOrderDocumentTemplateDeleteInput,
	salesOrderDocumentTemplateSaveInput,
} from "../../api/src/deals/sales-order-document-template.contracts";
import {
	editSalesOrderDocumentTemplate,
	salesOrderDocumentTemplateEditInput,
} from "../../api/src/deals/sales-order-document-template-edit";

const documentMode = process.argv.includes("--documents");
const storageAvailable = !process.argv.includes("--without-storage");
const bundleMode = process.argv.includes("--download-bundle");
const bundleRoot = bundleMode
	? await mkdtemp(join(tmpdir(), "crm-browser-bundle-"))
	: null;
const bundleFiles = bundleRoot
	? await Promise.all(
			Array.from({ length: 21 }, (_, index) =>
				writeCustomerDocument(bundleRoot, Buffer.from(`note-${index}\n`), 100),
			),
		)
	: [];
const archiveMode = process.argv.includes("--archive");
const orderGenerationMode = process.argv.includes("--order-generation");
const moveMode = process.argv.includes("--move");
const documentCount = process.argv.includes("--large") ? 250 : 21;
const movedFolders = new Map<string, string | null>();
const versions = new Map<string, number>();
const archiveRequests = new Set<string>();
const calls: unknown[] = [];
const templateSaves = new Map<string, { id: string; version: number }>();
let templateVersion = 1;
let templateDeleted = false;
const editedTemplateBytes = new Map<number, Buffer>();
const structureBindings = new Map<
	number,
	z.infer<typeof salesOrderDocumentBindings>
>();
const structureReceipts = new Map<
	string,
	{
		input: string;
		receipt: {
			id: string;
			revisionId: string;
			version: number;
			removedBindings: unknown[];
		};
	}
>();
const cellEditReceipts = new Map<
	string,
	{
		input: string;
		receipt: { id: string; revisionId: string; version: number };
	}
>();

const build = await Bun.build({
	entrypoints: [
		new URL(
			process.argv.includes("--structure-recovery")
				? "./order-document-structure-recovery.browser.tsx"
				: orderGenerationMode
					? "./order-document-generate.browser.tsx"
					: archiveMode
						? "./customer-document-mail-archive.browser.tsx"
						: documentMode
							? "./customer-documents.browser.tsx"
							: "./customer-document-folder-tree.browser.tsx",
			import.meta.url,
		).pathname.replace(/^\/([A-Z]:)/, "$1"),
	],
	target: "browser",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	minify: true,
});
if (!build.success) throw new Error(build.logs.map(String).join("\n"));
const bundle = build.outputs.find((output) => output.path.endsWith(".js"));
if (!bundle) throw new Error("Missing bundle");
const componentStyles = (
	await Promise.all(
		build.outputs
			.filter((output) => output.path.endsWith(".css"))
			.map((output) => output.text()),
	)
).join("\n");
const roots = Array.from({ length: 101 }, (_, index) => ({
	id: `folder-${index + 1}`,
	name: `目录${index + 1}`,
	parentId: null,
}));
let denied = false;
const portArgument = process.argv.find((argument) =>
	argument.startsWith("--port="),
);
const fixturePort = portArgument ? Number(portArgument.slice(7)) : 0;
if (!Number.isInteger(fixturePort) || fixturePort < 0 || fixturePort > 65535)
	throw new Error("Invalid fixture port");
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: fixturePort,
	async fetch(request) {
		const url = new URL(request.url);
		if (
			orderGenerationMode &&
			url.pathname === "/api/order-documents/fixture/capabilities" &&
			request.method === "GET"
		) {
			if (denied)
				return Response.json({ message: "订单权限已撤销" }, { status: 403 });
			return Response.json(
				{ pdf: false },
				{ headers: { "cache-control": "private, no-store" } },
			);
		}
		if (
			bundleMode &&
			url.pathname ===
				"/api/customer-documents/private/fixture/download-bundle" &&
			request.method === "POST"
		) {
			const parsed = customerDocumentBundleInput.safeParse({
				...(await request.json()),
				companyId: "fixture",
			});
			if (!parsed.success || !bundleRoot)
				return Response.json({ message: "Invalid selection" }, { status: 400 });
			calls.push({ operation: "download-bundle", ...parsed.data });
			if (denied)
				return Response.json(
					{ message: "Permission withdrawn" },
					{ status: 403 },
				);
			const rows = parsed.data.documents.map((selected) => {
				const index = Number(selected.id.replace("document-", ""));
				const stored = bundleFiles[index];
				if (!stored || selected.version !== (versions.get(selected.id) ?? 1))
					throw new Error("Fixture document changed");
				return {
					...stored,
					byteSize: BigInt(stored.byteSize),
					name: `note-${index}.txt`,
				};
			});
			const bytes = await withVerifiedCustomerDocumentBundle(
				bundleRoot,
				rows,
				async () => {},
				async (stream) => {
					const chunks: Buffer[] = [];
					for await (const chunk of stream) chunks.push(Buffer.from(chunk));
					return Buffer.concat(chunks);
				},
			);
			return new Response(bytes, {
				headers: {
					"content-type": "application/zip",
					"content-disposition": "attachment; filename=documents.zip",
					"cache-control": "no-store",
				},
			});
		}
		if (url.pathname === "/probe") return Response.json({ calls });
		const structurePreview = url.pathname.match(
			/^\/api\/order-document-templates\/template-fixture\/versions\/(\d+)\/structure-preview$/,
		);
		if (
			orderGenerationMode &&
			request.method === "POST" &&
			(structurePreview ||
				url.pathname ===
					"/api/order-document-templates/template-fixture/edit-structure")
		) {
			if (denied || templateDeleted)
				return Response.json({ message: "模板权限已撤销" }, { status: 403 });
			const raw: unknown = await request.json();
			const parsed = structurePreview
				? z
						.object({
							operations: salesOrderDocumentStructureOperations,
							grid: salesOrderDocumentGridInput
								.pick({
									sheet: true,
									rowStart: true,
									columnStart: true,
									rowCount: true,
									columnCount: true,
								})
								.default({
									rowStart: 1,
									columnStart: 1,
									rowCount: 50,
									columnCount: 20,
								}),
						})
						.strict()
						.safeParse(raw)
				: salesOrderDocumentTemplateStructureInput
						.omit({ templateId: true })
						.safeParse(raw);
			if (!parsed.success)
				return Response.json({ message: "结构操作无效" }, { status: 400 });
			const input = parsed.data;
			const version = structurePreview
				? Number(structurePreview[1])
				: "expectedVersion" in input
					? input.expectedVersion
					: 0;
			calls.push({
				procedure: structurePreview
					? "previewTemplateStructure"
					: "editTemplateStructure",
				input,
			});
			if ("requestId" in input) {
				const previous = structureReceipts.get(input.requestId);
				if (previous)
					return previous.input === JSON.stringify(input)
						? Response.json(previous.receipt, { status: 201 })
						: Response.json({ message: "保存请求已变更" }, { status: 409 });
				if (version !== templateVersion)
					return Response.json({ message: "模板版本已变更" }, { status: 409 });
			}
			const source =
				editedTemplateBytes.get(version) ??
				(version === 1
					? Buffer.from(
							await Bun.file(
								new URL(
									"../../../.scratch/order-template-fixture.xlsx",
									import.meta.url,
								),
							).arrayBuffer(),
						)
					: null);
			if (!source)
				return Response.json({ message: "模板版本不存在" }, { status: 404 });
			try {
				const result = await restructureSalesOrderDocumentTemplate(
					source,
					structureBindings.get(version) ?? {
						sheet: "Sheet1",
						cells: { A1: "order.number" },
					},
					input.operations,
				);
				if ("grid" in input)
					return Response.json(
						{
							...(await salesOrderDocumentGrid(result.content, input.grid)),
							filename: "PI.xlsx",
							version,
							removedBindings: result.removed,
						},
						{ headers: { "cache-control": "private, no-store" } },
					);
				if (
					result.removed.length &&
					"confirmRemovedBindings" in input &&
					!input.confirmRemovedBindings
				)
					return Response.json(
						{
							message: "删除字段映射需要确认",
							removedBindings: result.removed,
						},
						{ status: 400 },
					);
				if (!("requestId" in input))
					throw new Error("Missing structure request");
				templateVersion++;
				editedTemplateBytes.set(templateVersion, result.content);
				structureBindings.set(templateVersion, result.bindings);
				const receipt = {
					id: "template-fixture",
					revisionId: input.requestId,
					version: templateVersion,
					removedBindings: result.removed,
				};
				structureReceipts.set(input.requestId, {
					input: JSON.stringify(input),
					receipt,
				});
				return process.argv.includes("--structure-drop")
					? Response.json(
							{ message: "测试保存响应丢失，请重试" },
							{ status: 502 },
						)
					: Response.json(receipt, { status: 201 });
			} catch (cause) {
				return Response.json(
					{ message: cause instanceof Error ? cause.message : "结构操作失败" },
					{ status: 400 },
				);
			}
		}
		if (
			orderGenerationMode &&
			request.method === "POST" &&
			url.pathname ===
				"/api/order-document-templates/template-fixture/edit-cells"
		) {
			const parsed = salesOrderDocumentTemplateEditInput.safeParse({
				...(await request.json()),
				templateId: "template-fixture",
			});
			if (!parsed.success)
				return Response.json({ message: "单元格修改无效" }, { status: 400 });
			calls.push({ procedure: "editTemplateCells", input: parsed.data });
			if (denied || templateDeleted)
				return Response.json({ message: "模板权限已撤销" }, { status: 403 });
			const previous = cellEditReceipts.get(parsed.data.requestId);
			if (previous)
				return previous.input === JSON.stringify(parsed.data)
					? Response.json(previous.receipt, { status: 201 })
					: Response.json({ message: "保存请求已变更" }, { status: 409 });
			if (parsed.data.expectedVersion !== templateVersion)
				return Response.json({ message: "模板版本已变更" }, { status: 409 });
			const source =
				editedTemplateBytes.get(templateVersion) ??
				Buffer.from(
					await Bun.file(
						new URL(
							process.argv.includes("--cell-selection")
								? "../../../.scratch/order-template-selection-fixture.xlsx"
								: "../../../.scratch/order-template-fixture.xlsx",
							import.meta.url,
						),
					).arrayBuffer(),
				);
			editedTemplateBytes.set(templateVersion, source);
			const bytes = await editSalesOrderDocumentTemplate(
				source,
				{ sheet: "Sheet1", cells: { A1: "order.number" } },
				parsed.data.edits,
			);
			templateVersion++;
			editedTemplateBytes.set(templateVersion, bytes);
			const receipt = {
				id: "template-fixture",
				revisionId: parsed.data.requestId,
				version: templateVersion,
			};
			cellEditReceipts.set(parsed.data.requestId, {
				input: JSON.stringify(parsed.data),
				receipt,
			});
			if (process.argv.includes("--cell-edit-drop"))
				return Response.json(
					{ message: "测试保存响应失败，请重试恢复原结果" },
					{ status: 502 },
				);
			return Response.json(receipt, { status: 201 });
		}
		const templateGrid = url.pathname.match(
			/^\/api\/order-document-templates\/template-fixture\/versions\/(\d+)\/grid$/,
		);
		if (orderGenerationMode && templateGrid && request.method === "POST") {
			const parsed = salesOrderDocumentGridInput
				.pick({
					sheet: true,
					rowStart: true,
					columnStart: true,
					rowCount: true,
					columnCount: true,
				})
				.safeParse(await request.json());
			if (!parsed.success)
				return Response.json({ message: "读取范围无效" }, { status: 400 });
			if (denied || templateDeleted)
				return Response.json({ message: "模板权限已撤销" }, { status: 403 });
			const version = Number(templateGrid[1]);
			const bytes =
				editedTemplateBytes.get(version) ??
				(version === 1
					? Buffer.from(
							await Bun.file(
								new URL(
									process.argv.includes("--cell-selection")
										? "../../../.scratch/order-template-selection-fixture.xlsx"
										: "../../../.scratch/order-template-fixture.xlsx",
									import.meta.url,
								),
							).arrayBuffer(),
						)
					: null);
			if (!bytes)
				return Response.json({ message: "模板版本不存在" }, { status: 404 });
			const grid = await salesOrderDocumentGrid(bytes, parsed.data);
			return Response.json(
				{ ...grid, filename: "PI.xlsx", version },
				{ headers: { "cache-control": "private, no-store" } },
			);
		}
		if (
			orderGenerationMode &&
			url.pathname === "/api/order-documents/fixture/preview-grid" &&
			request.method === "POST"
		) {
			const parsed = salesOrderDocumentGridInput.safeParse({
				...(await request.json()),
				companyId: "fixture",
			});
			if (!parsed.success)
				return Response.json({ message: "预览参数无效" }, { status: 400 });
			calls.push({ procedure: "previewOrderGrid", input: parsed.data });
			if (denied)
				return Response.json({ message: "订单权限已撤销" }, { status: 403 });
			try {
				const bytes = await Bun.file(
					new URL(
						process.argv.includes("--grid-hidden")
							? "../../../.scratch/order-grid-hidden-fixture.xlsx"
							: process.argv.includes("--grid-format")
								? "../../../.scratch/order-grid-format-fixture.xlsx"
								: process.argv.includes("--grid-large")
									? "../../../.scratch/order-grid-large-fixture.xlsx"
									: "../../../.scratch/order-file-preview-fixture.xlsx",
						import.meta.url,
					),
				).arrayBuffer();
				const printed = await applySalesOrderDocumentExportSteps(
					Buffer.from(bytes),
					{ sheet: "PI", cells: { A1: "order.number" } },
					parsed.data,
				);
				const grid = await salesOrderDocumentGrid(printed, parsed.data);
				return Response.json(
					{ ...grid, filename: "SO-FIXTURE-PI.xlsx" },
					{
						headers: { "cache-control": "private, no-store" },
					},
				);
			} catch {
				return Response.json({ message: "工作表或区域无效" }, { status: 400 });
			}
		}
		if (
			orderGenerationMode &&
			request.method === "DELETE" &&
			url.pathname === "/api/order-document-templates/template-fixture"
		) {
			const parsed = salesOrderDocumentTemplateDeleteInput.safeParse({
				...(await request.json()),
				templateId: "template-fixture",
			});
			if (!parsed.success)
				return Response.json({ message: "模板版本无效" }, { status: 400 });
			calls.push({ procedure: "deleteOrderTemplate", input: parsed.data });
			if (denied)
				return Response.json({ message: "模板权限已撤销" }, { status: 403 });
			if (
				templateDeleted &&
				templateVersion === parsed.data.expectedVersion + 1
			)
				return Response.json({
					id: "template-fixture",
					version: templateVersion,
				});
			if (templateDeleted || templateVersion !== parsed.data.expectedVersion)
				return Response.json({ message: "模板版本已变更" }, { status: 409 });
			templateDeleted = true;
			templateVersion++;
			return Response.json({
				id: "template-fixture",
				version: templateVersion,
			});
		}
		if (
			orderGenerationMode &&
			url.pathname === "/api/order-documents/fixture/preview-file" &&
			request.method === "POST"
		) {
			const parsed = salesOrderDocumentPreviewInput.safeParse({
				...(await request.json()),
				companyId: "fixture",
			});
			if (!parsed.success)
				return Response.json({ message: "预览参数无效" }, { status: 400 });
			calls.push({ procedure: "previewOrderFile", input: parsed.data });
			if (denied)
				return Response.json({ message: "订单权限已撤销" }, { status: 403 });
			return new Response(
				Bun.file(
					new URL(
						"../../../.scratch/order-file-preview-fixture.xlsx",
						import.meta.url,
					),
				),
				{
					headers: {
						"content-type":
							"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
						"content-disposition":
							"attachment; filename*=UTF-8''SO-FIXTURE-PI.xlsx",
					},
				},
			);
		}
		if (
			orderGenerationMode &&
			url.pathname === "/api/order-document-templates" &&
			request.method === "POST"
		) {
			const upload = await request.formData();
			const file = upload.get("file");
			const metadata = upload.get("metadata");
			if (!(file instanceof File) || typeof metadata !== "string")
				return Response.json({ message: "模板上传无效" }, { status: 400 });
			const input = salesOrderDocumentTemplateSaveInput.safeParse({
				...JSON.parse(metadata),
				filename: file.name,
			});
			if (!input.success)
				return Response.json({ message: "模板配置无效" }, { status: 400 });
			calls.push({
				procedure: "saveOrderTemplate",
				input: input.data,
				byteSize: file.size,
			});
			if (denied)
				return Response.json({ message: "模板权限已撤销" }, { status: 403 });
			const existing = templateSaves.get(input.data.requestId);
			if (existing) return Response.json(existing, { status: 201 });
			if (
				input.data.templateId &&
				input.data.expectedVersion !== templateVersion
			)
				return Response.json({ message: "模板版本已变更" }, { status: 409 });
			templateVersion += 1;
			const result = { id: "template-fixture", version: templateVersion };
			templateSaves.set(input.data.requestId, result);
			return process.argv.includes("--template-save-loss")
				? Response.json(
						{ message: "保存结果不明确，请重试相同操作" },
						{ status: 503 },
					)
				: Response.json(result, { status: 201 });
		}
		if (
			orderGenerationMode &&
			/^\/api\/order-document-templates\/template-fixture\/versions\/\d+\/metadata$/.test(
				url.pathname,
			)
		)
			return Response.json({
				filename: "order-template-fixture.xlsx",
				bindings: {
					sheet: "Sheet1",
					cells: { A1: "order.number" },
					items: {
						startRow: 5,
						capacity: 20,
						columns: {
							A: "description",
							B: "quantity",
							C: "unitPrice",
							D: "totalPrice",
						},
					},
				},
			});
		if (
			orderGenerationMode &&
			/^\/api\/order-document-templates\/template-fixture\/versions\/\d+$/.test(
				url.pathname,
			)
		)
			return new Response(
				Bun.file(
					new URL(
						"../../../.scratch/order-template-fixture.xlsx",
						import.meta.url,
					),
				),
				{
					headers: {
						"content-type":
							"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
					},
				},
			);
		if (orderGenerationMode && url.pathname === "/api/order-document-templates")
			return denied
				? Response.json({ message: "模板权限已撤销" }, { status: 403 })
				: Response.json(
						templateDeleted
							? []
							: [
									{
										id: "template-fixture",
										name: "PI test",
										version: templateVersion,
									},
								],
					);
		if (
			orderGenerationMode &&
			url.pathname ===
				"/api/order-documents/fixture/orders/order-fixture/preview"
		)
			return denied
				? Response.json({ message: "订单权限已撤销" }, { status: 403 })
				: Response.json({
						sha256: "a".repeat(64),
						snapshot: {
							order: {
								number: "SO-FIXTURE",
								currency: "USD",
								totalAmount: "10.00",
							},
						},
					});
		if (
			orderGenerationMode &&
			url.pathname === "/api/order-documents/fixture/generate" &&
			request.method === "POST"
		) {
			const parsed = salesOrderDocumentGenerateInput.safeParse({
				...(await request.json()),
				companyId: "fixture",
			});
			if (!parsed.success)
				return Response.json({ message: "生成参数无效" }, { status: 400 });
			calls.push({ procedure: "generateOrderDocument", input: parsed.data });
			if (denied)
				return Response.json({ message: "订单权限已撤销" }, { status: 403 });
			if (
				process.argv.includes("--order-response-loss") &&
				!archiveRequests.has(parsed.data.requestId)
			) {
				archiveRequests.add(parsed.data.requestId);
				return Response.json(
					{ message: "生成结果不明确，请重试相同操作" },
					{ status: 503 },
				);
			}
			return Response.json(
				{ id: "generated-document", name: "SO-FIXTURE-PI.xlsx", version: 1 },
				{ status: 201 },
			);
		}
		if (
			archiveMode &&
			url.pathname === "/api/customer-documents/private/fixture/archive-mail" &&
			request.method === "POST"
		) {
			const input = customerDocumentMailArchiveInput.safeParse({
				...(await request.json()),
				companyId: "fixture",
			});
			if (!input.success)
				return Response.json({ message: "归档参数错误" }, { status: 400 });
			calls.push({ procedure: "archiveMail", input: input.data });
			if (denied)
				return Response.json({ message: "附件权限已撤销" }, { status: 403 });
			if (
				process.argv.includes("--archive-response-loss") &&
				!archiveRequests.has(input.data.requestId)
			) {
				archiveRequests.add(input.data.requestId);
				return Response.json(
					{ message: "返回结果不明确，请重试相同操作" },
					{ status: 503 },
				);
			}
			return Response.json(
				{ id: "archived-document", name: "archive.txt", version: 1 },
				{ status: 201 },
			);
		}
		if (
			moveMode &&
			url.pathname === "/fixture/version" &&
			request.method === "POST"
		) {
			versions.set("document-0", (versions.get("document-0") ?? 1) + 1);
			return Response.json({ version: versions.get("document-0") });
		}
		if (url.pathname === "/fixture/permission" && request.method === "POST") {
			denied = !denied;
			return Response.json({ denied });
		}
		if (url.pathname === "/shutdown" && request.method === "POST") {
			if (bundleRoot) {
				for (const file of bundleFiles)
					await deleteCustomerDocumentStorage(bundleRoot, file.storageKey);
				await rmdir(bundleRoot);
			}
			setTimeout(() => {
				server.stop(true);
				process.exit(0);
			}, 25);
			return Response.json({ stopped: true });
		}
		if (url.pathname === "/bundle.js")
			return new Response(bundle, {
				headers: { "content-type": "application/javascript" },
			});
		if (url.pathname === "/styles.css")
			return new Response(
				(await Bun.file(
					new URL("../../../.scratch/customer-group-ui.css", import.meta.url),
				).text()) +
					"\n" +
					componentStyles,
				{ headers: { "content-type": "text/css" } },
			);
		if (url.pathname.startsWith("/api/trpc/")) {
			const inputs =
				request.method === "POST"
					? await request.json()
					: JSON.parse(url.searchParams.get("input") ?? "{}");
			return Response.json(
				url.pathname
					.slice("/api/trpc/".length)
					.split(",")
					.map((procedure, index) => {
						if ((archiveMode || orderGenerationMode) && denied)
							return {
								error: {
									message: "权限已撤销",
									code: -32003,
									data: { code: "FORBIDDEN", httpStatus: 403 },
								},
							};
						if (documentMode && procedure === "access.me")
							return {
								result: {
									data: {
										enabled: false,
										systemRole: "owner",
										userId: "fixture",
										grants: [],
									},
								},
							};
						if (documentMode && procedure === "access.recordPermissions")
							return {
								result: {
									data: {
										read: true,
										update: moveMode || archiveMode || orderGenerationMode,
										delete_document: false,
										download: bundleMode,
									},
								},
							};
						if (denied)
							return {
								error: {
									message: "目录读取权限已撤销",
									code: -32003,
									data: { code: "FORBIDDEN", httpStatus: 403 },
								},
							};
						if (moveMode && procedure === "companies.documentSelection") {
							const parsed = customerDocumentSelectionInput.safeParse(
								inputs[index],
							);
							if (!parsed.success)
								return {
									error: {
										message: "无效选择",
										code: -32600,
										data: { code: "BAD_REQUEST", httpStatus: 400 },
									},
								};
							calls.push({ procedure, input: parsed.data });
							return {
								result: {
									data: parsed.data.documentIds.map((id) => ({
										id,
										name:
											id === "document-20"
												? "image.png"
												: `note-${id.slice(9)}.txt`,
										version: versions.get(id) ?? 1,
									})),
								},
							};
						}
						if (moveMode && procedure === "companies.documentMove") {
							const parsed = customerDocumentMoveInput.safeParse(inputs[index]);
							if (
								!parsed.success ||
								parsed.data.companyId !== "fixture" ||
								parsed.data.documents.some(
									(row) =>
										!/^document-(?:[0-9]|1[0-9]|20)$/.test(row.id) ||
										row.version !== (versions.get(row.id) ?? 1),
								)
							)
								return {
									error: {
										message: "文档已变更",
										code: -32009,
										data: { code: "CONFLICT", httpStatus: 409 },
									},
								};
							const input = parsed.data;
							calls.push({ procedure, input });
							let moved = 0;
							for (const row of input.documents) {
								if ((movedFolders.get(row.id) ?? null) !== input.folderId) {
									moved++;
									movedFolders.set(row.id, input.folderId);
									versions.set(row.id, row.version + 1);
								}
							}
							return {
								result: {
									data: {
										moved,
										documents: input.documents.map((row) => ({
											id: row.id,
											folderId: input.folderId,
											version: versions.get(row.id) ?? row.version,
										})),
									},
								},
							};
						}
						if (procedure !== "companies.documentList")
							return {
								error: {
									message: "Unknown fixture procedure",
									code: -32601,
									data: { code: "NOT_FOUND", httpStatus: 404 },
								},
							};
						const input = inputs[index] ?? {};
						if (documentMode) calls.push(input);
						const documents = documentMode
							? Array.from({ length: documentCount }, (_, i) => ({
									id: `document-${i}`,
									name: i === 20 ? "image.png" : `note-${i}.txt`,
									folder: movedFolders.get(`document-${i}`)
										? {
												id: movedFolders.get(`document-${i}`),
												name: "目标目录",
											}
										: null,
									contentType: i === 20 ? "image/png" : "text/plain",
									source: i === 20 ? "MAIL" : "MANUAL",
									byteSize: "7",
									version: versions.get(`document-${i}`) ?? 1,
									createdAt: "2030-01-01T00:00:00Z",
									updatedAt: "2030-01-01T00:00:00Z",
								})).filter(
									(row) =>
										(!input.source || row.source === input.source) &&
										(input.folderId === undefined ||
											(row.folder?.id ?? null) === input.folderId) &&
										(!input.fileType ||
											(input.fileType === "IMAGE"
												? row.contentType === "image/png"
												: input.fileType === "DOCUMENT" &&
													row.contentType === "text/plain")) &&
										(!input.createdFrom ||
											Date.parse(row.createdAt) >=
												Date.parse(input.createdFrom)) &&
										(!input.createdBefore ||
											Date.parse(row.createdAt) <
												Date.parse(input.createdBefore)) &&
										(!input.q || row.name.includes(input.q)),
								)
							: [];
						const folders =
							input.folderId === "folder-1"
								? [{ id: "nested", name: "子目录", parentId: "folder-1" }]
								: input.folderId
									? []
									: roots;
						const page = input.folderPage ?? 1;
						return {
							result: {
								data: {
									storageAvailable,
									folder: null,
									folderPath: [],
									folders: folders.slice((page - 1) * 100, page * 100),
									folderTotal: folders.length,
									folderPage: page,
									folderPageSize: 100,
									rows: documents.slice(
										((input.page ?? 1) - 1) * (input.pageSize ?? 20),
										(input.page ?? 1) * (input.pageSize ?? 20),
									),
									total: documents.length,
									page: input.page ?? 1,
									pageSize: input.pageSize ?? 20,
								},
							},
						};
					}),
			);
		}
		return new Response(
			'<!doctype html><html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><title>Isolated document folder tree</title><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
			{ headers: { "content-type": "text/html" } },
		);
	},
});
process.stdout.write(
	`${JSON.stringify({ url: server.url.toString(), database: "none" })}\n`,
);
