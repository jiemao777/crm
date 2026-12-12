import { expect, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import type { Db } from "@crm/db";
import ExcelJS from "exceljs";
import { SalesOrderDocumentTemplatesService } from "../src/deals/sales-order-document-templates.service";
import * as xlsx from "../src/deals/sales-order-document-xlsx";

const bindings = { sheet: "PI", cells: { B3: "order.number" } };
const input = {
	templateId: "template",
	expectedVersion: 1,
	requestId: crypto.randomUUID(),
	name: "PI",
};

async function fixture() {
	const workbook = new ExcelJS.Workbook();
	workbook.addWorksheet("PI").getCell("B3").value = "Source";
	const content = Buffer.from(await workbook.xlsx.writeBuffer());
	const checks: number[] = [];
	let transaction = 0;
	const writes: [Buffer, unknown][] = [];
	const database = {
		$transaction: async (run: (tx: Db) => Promise<unknown>) => {
			transaction++;
			return run(database);
		},
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => {
				checks.push(transaction);
				return { disabledAt: null };
			},
		},
		accessPolicy: { findUnique: async () => null },
		accessMember: { findUnique: async () => null },
		accessRole: { findMany: async () => [] },
		accessAudit: { create: async () => ({}) },
		salesOrderDocumentTemplate: {
			findFirst: async () => ({ id: input.templateId }),
			updateMany: async () => ({ count: 1 }),
		},
		salesOrderDocumentTemplateVersion: {
			findFirst: async () => ({
				content,
				bindings,
				filename: "PI.xlsx",
				template: { kind: "PI" },
				byteSize: content.length,
				sha256: createHash("sha256").update(content).digest("hex"),
			}),
			findUnique: async () => null,
			create: async ({
				data,
			}: {
				data: { content: Buffer; bindings: unknown };
			}) => {
				writes.push([data.content, data.bindings]);
				return { id: input.requestId, version: 2 };
			},
		},
	} as unknown as Db;
	return {
		service: new SalesOrderDocumentTemplatesService(database),
		checks,
		writes,
	};
}

test.each(["cells", "structure"])(
	"template %s edits validate the source and saved workbook once each",
	async (mode) => {
		const { service, checks, writes } = await fixture();
		const read = spyOn(xlsx, "readSalesOrderDocumentTemplate");
		try {
			if (mode === "cells") {
				await service.editCells("owner", {
					...input,
					edits: [{ sheet: "PI", address: "B3", value: "Changed" }],
				});
			} else {
				await service.editStructure("owner", {
					...input,
					operations: [
						{
							sheet: "PI",
							axis: "ROW",
							action: "INSERT",
							position: 2,
							count: 1,
						},
					],
				});
			}
			expect(read).toHaveBeenCalledTimes(2);
			expect(writes).toHaveLength(1);
			expect(read.mock.calls[1]).toEqual(writes[0]);
			expect(checks).toEqual([0, 1, 2]);
		} finally {
			read.mockRestore();
		}
	},
);

test("template uploads still reject invalid XLSX before writing", async () => {
	const { service, writes } = await fixture();
	await expect(
		service.save(
			"owner",
			{ ...input, filename: "PI.xlsx", bindings },
			Buffer.from("invalid"),
		),
	).rejects.toThrow("订单模板无效");
	expect(writes).toHaveLength(0);
});
