import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	mock,
	spyOn,
	test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { WORKSPACE_ID } from "@crm/auth";
import { db } from "@crm/db";
import { isOwnedTestDatabase } from "@crm/db/owned-test-database";
import ExcelJS from "exceljs";
import { utils, write } from "xlsx";
import { AccessService } from "../src/access/access.service";
import { SalesGuideService } from "../src/mail-library/sales-guide.service";
import { guideImportTemplate } from "../src/mail-library/sales-guide-import";
import { createOwnedCustomerWorkspace } from "./support/owned-customer-workspace";

let restoreWorkspace: (() => Promise<void>) | undefined;
const enabled =
	isOwnedTestDatabase() || process.env.RUN_MAIL_SALES_INTEGRATION === "1";
const suffix = randomUUID();
const owner = `sales-guide-owner-${suffix}`;
const other = `sales-guide-other-${suffix}`;
const service = new SalesGuideService(db, new AccessService(db));
const input = {
	kind: "script" as const,
	stage: "询盘",
	step: "初步介绍",
	title: "Guide fixture",
	body: "Please confirm the specifications.",
	scope: "PERSONAL" as const,
};

describe.skipIf(!enabled)("sales guide persistence and permissions", () => {
	beforeAll(async () => {
		if (
			!isOwnedTestDatabase() &&
			new URL(process.env.DATABASE_URL ?? "").pathname !==
				"/crm_ingcho_preview_view_86b1264bc6b281e0"
		)
			throw Error("Isolated preview required");
		if (isOwnedTestDatabase())
			restoreWorkspace = await createOwnedCustomerWorkspace();
		for (const userId of [owner, other]) {
			await db.user.create({
				data: {
					id: userId,
					name: "Sales guide fixture",
					email: `${userId}@example.test`,
				},
			});
			await db.member.create({
				data: {
					id: randomUUID(),
					userId,
					organizationId: WORKSPACE_ID,
					role: "member",
					createdAt: new Date(),
				},
			});
		}
	});
	afterEach(() => mock.restore());
	afterAll(async () => {
		await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
		await restoreWorkspace?.();
	});
	function allow() {
		spyOn(AccessService.prototype, "assert").mockResolvedValue({
			enabled: true,
		} as never);
	}
	test("personal entries survive reload and stay private", async () => {
		allow();
		const row = await service.save(input, owner);
		expect(
			(await service.list(owner)).rows.some((entry) => entry.id === row.id),
		).toBe(true);
		expect(
			(await service.list(other)).rows.some((entry) => entry.id === row.id),
		).toBe(false);
		await expect(
			service.save({ ...input, id: row.id, expectedVersion: 0 }, other),
		).rejects.toThrow();
	});
	test("concurrent edits use version checks", async () => {
		allow();
		const row = await service.save(input, owner);
		await service.save(
			{ ...input, id: row.id, expectedVersion: 0, body: "Updated" },
			owner,
		);
		await expect(
			service.save({ ...input, id: row.id, expectedVersion: 0 }, owner),
		).rejects.toThrow();
		expect(
			(await service.list(owner)).rows.find((entry) => entry.id === row.id)
				?.body,
		).toBe("Updated");
	});
	test("rich text survives saving without trusting a separate text body", async () => {
		allow();
		const document = {
			type: "doc",
			content: [
				{
					type: "paragraph",
					content: [
						{
							type: "text",
							text: "Confirmed details",
							marks: [{ type: "bold" }],
						},
					],
				},
			],
		};
		const row = await service.save(
			{ ...input, document, body: "stale text" },
			owner,
		);
		const saved = (await service.list(owner)).rows.find(
			(entry) => entry.id === row.id,
		);
		expect(saved?.body).toBe("Confirmed details");
		expect(saved?.document).toEqual(document);
	});
	test("company content requires admin and is visible to members", async () => {
		allow();
		await expect(
			service.save({ ...input, scope: "TEAM" }, owner),
		).rejects.toThrow();
		await db.member.updateMany({
			where: { userId: owner },
			data: { role: "admin" },
		});
		const row = await service.save({ ...input, scope: "TEAM" }, owner);
		expect(
			(await service.list(other)).rows.find((entry) => entry.id === row.id)
				?.canEdit,
		).toBe(false);
		await expect(
			service.remove({ id: row.id, expectedVersion: 0 }, other),
		).rejects.toThrow();
	});
	test("uploaded and template documents download exact saved content", async () => {
		allow();
		const bytes = Buffer.from("guide fixture\n真实下载验证", "utf8");
		const row = await service.save(
			{
				...input,
				kind: "document",
				file: {
					filename: "guide.txt",
					contentBase64: bytes.toString("base64"),
				},
			},
			owner,
		);
		expect(
			Buffer.from((await service.download(row.id, owner)).content).equals(
				bytes,
			),
		).toBe(true);
		await expect(service.download(row.id, other)).rejects.toThrow();
		const text = await service.save({ ...input, kind: "document" }, owner);
		expect(
			Buffer.from((await service.download(text.id, owner)).content).toString(),
		).toBe(input.body);
	});
	test("soft deletion hides content and download", async () => {
		allow();
		const row = await service.save({ ...input, kind: "document" }, owner);
		await service.remove({ id: row.id, expectedVersion: 0 }, owner);
		expect(
			(await service.list(owner)).rows.some((entry) => entry.id === row.id),
		).toBe(false);
		await expect(service.download(row.id, owner)).rejects.toThrow();
		expect(
			(await db.salesGuideItem.findUnique({ where: { id: row.id } }))
				?.deletedAt,
		).not.toBeNull();
	});
	test("invalid uploads and revoked mail access are rejected", async () => {
		allow();
		await expect(
			service.save(
				{
					...input,
					kind: "document",
					file: { filename: "unsafe.html", contentBase64: "aGk=" },
				},
				owner,
			),
		).rejects.toThrow();
		mock.restore();
		spyOn(AccessService.prototype, "assert").mockRejectedValue(Error("denied"));
		await expect(service.list(owner)).rejects.toThrow("denied");
		await expect(service.save(input, owner)).rejects.toThrow("denied");
	});
	test("CSV and XLS preserve multiline text and multiple links", async () => {
		allow();
		const csv =
			'\uFEFF话术标题,话术内容,话术分类,销售环节\r\nCSV验收,"Hello, buyer\nPlease confirm.",个人话术,"初步介绍,产品信息"';
		const result = await service.inspectImport(
			{
				filename: "test.csv",
				contentBase64: Buffer.from(csv).toString("base64"),
			},
			other,
		);
		expect(result.valid).toBe(1);
		expect(result.rows[0]?.links).toHaveLength(2);
		const workbook = utils.book_new();
		utils.book_append_sheet(
			workbook,
			utils.aoa_to_sheet([
				["话术标题", "话术内容", "话术分类", "销售环节"],
				["XLS验收", "Please confirm.\nThanks", "个人话术", "初步介绍,产品信息"],
			]),
			"模版",
		);
		const bytes = write(workbook, { type: "buffer", bookType: "biff8" });
		const xls = await service.inspectImport(
			{
				filename: "test.xls",
				contentBase64: Buffer.from(bytes).toString("base64"),
			},
			other,
		);
		expect(xls.valid).toBe(1);
		expect(xls.rows[0]?.links).toHaveLength(2);
		expect(xls.rows[0]?.warnings[0]).toContain("纯文本");
	});
	test("multi-step associations share one item and can be removed independently", async () => {
		allow();
		const links = [
			{ stage: "询盘", step: "初步介绍" },
			{ stage: "报价", step: "初步报价" },
		];
		const saved = await service.save({ ...input, links }, owner);
		for (const link of links)
			expect(
				(await service.list(owner, { link })).rows.some(
					(row) => row.id === saved.id,
				),
			).toBe(true);
		await service.save(
			{
				...input,
				id: saved.id,
				expectedVersion: 0,
				body: "shared edit",
				links: links.slice(1),
			},
			owner,
		);
		expect(
			(await service.list(owner, { link: links[0] })).rows.some(
				(row) => row.id === saved.id,
			),
		).toBe(false);
		expect(
			(await service.list(owner, { link: links[1] })).rows.find(
				(row) => row.id === saved.id,
			)?.body,
		).toBe("shared edit");
		await service.save(
			{ ...input, id: saved.id, expectedVersion: 1, links: [] },
			owner,
		);
		expect(
			(await service.list(owner, { unlinked: true })).rows.some(
				(row) => row.id === saved.id,
			),
		).toBe(true);
		await expect(
			service.save(
				{ ...input, links: [{ stage: "询盘", step: "未知" }] },
				owner,
			),
		).rejects.toThrow();
	});
	test("custom workflows keep stable associations on rename and reorder, detach safely on deletion", async () => {
		allow();
		const before = await service.configuration(owner);
		const base = before.flows.filter((flow) => flow.id !== "standard");
		const flow = {
			id: randomUUID(),
			name: `流程-${suffix}`,
			stages: [
				{
					id: randomUUID(),
					name: "沟通",
					steps: [
						{ id: randomUUID(), name: "需求确认" },
						{ id: randomUUID(), name: "报价沟通" },
					],
				},
				{ id: randomUUID(), name: "成交", steps: [] },
			],
		};
		try {
			await expect(
				service.saveConfiguration(
					{ expectedVersion: before.version, flows: [...base, flow] },
					other,
				),
			).rejects.toThrow();
			await service.saveConfiguration(
				{ expectedVersion: before.version, flows: [...base, flow] },
				owner,
			);
			const link = {
				flowId: flow.id,
				stageId: flow.stages[0]!.id,
				stepId: flow.stages[0]!.steps[0]!.id,
				stage: "沟通",
				step: "需求确认",
			};
			const records = await Promise.all(
				(["script", "document", "advice"] as const).map((kind) =>
					service.save(
						{
							...input,
							kind,
							links: [link, { stage: "询盘", step: "初步介绍" }],
						},
						owner,
					),
				),
			);
			flow.name = `改名-${suffix}`;
			flow.stages[0]!.name = "新阶段名";
			flow.stages[0]!.steps[0]!.name = "新环节名";
			flow.stages[0]!.steps.reverse();
			flow.stages.reverse();
			const first = await service.configuration(owner);
			await service.saveConfiguration(
				{ expectedVersion: first.version, flows: [...base, flow] },
				owner,
			);
			const renamed = (await service.list(owner, { link })).rows;
			expect(
				renamed.filter((entry) =>
					records.some((record) => record.id === entry.id),
				),
			).toHaveLength(3);
			expect(renamed[0]?.links?.[0]?.step).toBe("新环节名");
			expect(renamed[0]?.links?.[0]?.stage).toBe("新阶段名");
			const second = await service.configuration(owner);
			expect(
				second.flows.find((entry) => entry.id === flow.id)?.stages[0]?.name,
			).toBe("成交");
			await expect(
				service.saveConfiguration(
					{ expectedVersion: first.version, flows: [...base, flow] },
					owner,
				),
			).rejects.toThrow();
			await service.saveConfiguration(
				{ expectedVersion: second.version, flows: base },
				owner,
			);
			const kept = (await service.list(owner)).rows.filter((entry) =>
				records.some((record) => record.id === entry.id),
			);
			expect(kept).toHaveLength(3);
			expect(
				kept.every(
					(entry) =>
						entry.links?.length === 1 && entry.links[0]?.flowId === "standard",
				),
			).toBe(true);
			await expect(
				service.save({ ...input, links: [link] }, owner),
			).rejects.toThrow();
			const stale = records[0]!;
			await expect(
				service.save(
					{ ...input, id: stale.id, expectedVersion: 0, links: [] },
					owner,
				),
			).rejects.toThrow();
		} finally {
			const current = await service.configuration(owner);
			if (current.flows.some((entry) => entry.id === flow.id))
				await service.saveConfiguration(
					{ expectedVersion: current.version, flows: base },
					owner,
				);
		}
	});
	test("custom imports resolve qualified paths and reject ambiguous names", async () => {
		allow();
		const before = await service.configuration(owner);
		const base = before.flows.filter((flow) => flow.id !== "standard");
		const flow = {
			id: randomUUID(),
			name: `导入流程-${suffix}`,
			stages: [
				{
					id: randomUUID(),
					name: "需求阶段",
					steps: [{ id: randomUUID(), name: "初步介绍" }],
				},
			],
		};
		try {
			await service.saveConfiguration(
				{ expectedVersion: before.version, flows: [...base, flow] },
				owner,
			);
			const csv = `话术标题,话术内容,话术分类,销售环节\n重名,body,个人话术,初步介绍\n限定,body,个人话术,${flow.name}/需求阶段/初步介绍`;
			const result = await service.inspectImport(
				{
					filename: "custom.csv",
					contentBase64: Buffer.from(csv).toString("base64"),
				},
				other,
			);
			expect(result.valid).toBe(1);
			expect(result.invalid).toBe(1);
			expect(result.rows[1]?.links[0]?.flowId).toBe(flow.id);
			await expect(
				service.saveConfiguration(
					{ expectedVersion: before.version, flows: [...base, flow, flow] },
					owner,
				),
			).rejects.toThrow();
		} finally {
			const current = await service.configuration(owner);
			await service.saveConfiguration(
				{ expectedVersion: current.version, flows: base },
				owner,
			);
		}
	});
	test("real XLSX imports preserve formatting and links, reject invalid rows, persist history and deduplicate retries", async () => {
		allow();
		const workbook = new ExcelJS.Workbook();
		const sheet = workbook.addWorksheet("模版");
		sheet.addRow(["话术标题", "话术内容", "话术分类", "销售环节"]);
		sheet.addRow([
			`import-${suffix}`,
			{ richText: [{ text: "Bold sample", font: { bold: true } }] },
			"个人话术",
			"初步介绍,初步报价",
		]);
		sheet.addRow([`unlinked-${suffix}`, "unlinked", "错误分类", ""]);
		sheet.addRow(["missing", "", "个人话术", ""]);
		sheet.addRow(["bad step", "body", "个人话术", "不存在"]);
		sheet.addRow(["formula", { formula: "1+1", result: 2 }, "个人话术", ""]);
		sheet.addRow(["company forbidden", "body", "公司话术", "初步介绍"]);
		const upload = {
			filename: "test.xlsx",
			contentBase64: Buffer.from(await workbook.xlsx.writeBuffer()).toString(
				"base64",
			),
			requestId: randomUUID(),
		};
		const preview = await service.inspectImport(upload, other);
		expect([preview.valid, preview.invalid]).toEqual([2, 4]);
		expect(preview.rows[1]?.warnings).toHaveLength(2);
		const [first, retry] = await Promise.all([
			service.startImport(upload, other),
			service.startImport(upload, other),
		]);
		expect(first.id).toBe(retry.id);
		expect(first.succeeded).toBe(2);
		expect(
			await db.salesGuideItem.count({
				where: { userId: other, title: `import-${suffix}` },
			}),
		).toBe(1);
		const imported = (await service.list(other)).rows.find(
			(row) => row.title === `import-${suffix}`,
		);
		expect(imported?.links).toHaveLength(2);
		expect(JSON.stringify(imported?.document)).toContain('"bold"');
		expect(
			(await service.list(other, { unlinked: true })).rows.some(
				(row) => row.title === `unlinked-${suffix}`,
			),
		).toBe(true);
		expect(
			(await service.importHistory(other)).some(
				(row) => row.id === first.id && row.failed === 4,
			),
		).toBe(true);
		expect(
			(await service.importHistory(owner)).some((row) => row.id === first.id),
		).toBe(false);
		await expect(
			service.startImport({ ...upload, filename: "different.xlsx" }, other),
		).rejects.toThrow();
		const template = await service.inspectImport(
			{
				filename: "template.xlsx",
				contentBase64: (await guideImportTemplate()).toString("base64"),
			},
			other,
		);
		expect(template.invalid).toBe(1);
		await expect(
			service.inspectImport(
				{ filename: "bad.xlsx", contentBase64: "aGk=" },
				other,
			),
		).rejects.toThrow();
	});
});
