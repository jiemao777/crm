import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { AgentTriggerService } from "../src/agent/agent-trigger.service";
import { CustomerExportService } from "../src/companies/customer-export.service";
import { CustomerExportArtifactService } from "../src/companies/customer-export-artifact.service";
import { CustomerExportJobsService } from "../src/companies/customer-export-jobs.service";
import { CustomerExportLeaseService } from "../src/companies/customer-export-lease.service";
import { CustomerExportRunnerService } from "../src/companies/customer-export-runner.service";
import { customerImportStartInput } from "../src/companies/customer-import.contracts";
import { CustomerImportService } from "../src/companies/customer-import.service";
import { parseCustomerCsv } from "../src/companies/customer-import-csv";
import { CustomerImportRunnerService } from "../src/companies/customer-import-runner.service";
import { CustomerImportWriterService } from "../src/companies/customer-import-writer.service";
import { useEmptyCustomerFieldCatalog } from "./support/empty-customer-field-catalog";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

test("custom fields survive real immediate/queued CSV and versioned import, without leaking hidden or revoked values", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-custom-transfer-"));
	try {
		await useEmptyCustomerFieldCatalog(db);
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Transfer fixture",
				slug: "transfer-fixture",
				createdAt: new Date(),
			},
		});
		for (const [id, role] of [
			["owner", "owner"],
			["member", "member"],
		] as const) {
			await db.user.create({
				data: { id, name: id, email: `${id}@example.invalid` },
			});
			await db.member.create({
				data: {
					id,
					userId: id,
					organizationId: WORKSPACE_ID,
					role,
					createdAt: new Date(),
				},
			});
		}
		await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
		await db.accessRole.create({
			data: {
				id: "read",
				name: "Read only",
				grants: [{ resource: "company", action: "read", scope: "all" }],
			},
		});
		await db.accessMember.create({
			data: { userId: "member", roleIds: ["read"] },
		});
		for (const [id, name, type, required, visible] of [
			["tier", "等级 Tier", "TEXT", true, true],
			["seats", "数量", "NUMBER", false, true],
			["renewal", "日期", "DATE", false, true],
			["hidden", "秘密字段", "TEXT", false, false],
		] as const)
			await db.customerFieldDefinition.create({
				data: {
					id,
					name,
					normalizedName: id,
					type,
					required,
					visible,
					createdById: "owner",
				},
			});
		const company = await db.company.create({
			data: {
				name: "原始客户",
				ownerId: "owner",
				customFields: {
					tier: 'gold, "quoted"',
					seats: 0,
					renewal: "2028-02-29",
					hidden: "must not export",
				},
			},
		});
		const exporter = new CustomerExportService(db);
		const columns = ["name", "custom_tier", "custom_seats", "custom_renewal"];
		const immediate = await exporter.selected("owner", {
			ids: [company.id],
			columns,
		});
		expect(parseCustomerCsv(immediate.csv).headers).toEqual([
			"客户名称",
			"等级 Tier",
			"数量",
			"日期",
		]);
		expect(parseCustomerCsv(immediate.csv).rows[0]?.values).toEqual([
			"原始客户",
			'gold, "quoted"',
			"0",
			"2028-02-29",
		]);
		expect(immediate.csv).not.toContain("must not export");
		await expect(
			exporter.selected("owner", {
				ids: [company.id],
				columns: ["custom_hidden"],
			}),
		).rejects.toThrow("已隐藏");
		await expect(
			exporter.selected("member", { ids: [company.id], columns }),
		).rejects.toThrow("权限");
		const jobs = new CustomerExportJobsService(db);
		const artifacts = new CustomerExportArtifactService(db);
		const runner = new CustomerExportRunnerService(
			db,
			new CustomerExportLeaseService(db),
			exporter,
			artifacts,
		);
		const request = {
			requestId: randomUUID(),
			name: "Custom export",
			ids: [company.id],
			columns,
		};
		const job = await jobs.start("owner", request);
		expect((await jobs.start("owner", request)).id).toBe(job.id);
		expect(await runner.run(job.id, root)).toBe("COMPLETED");
		const bytes = await artifacts.download(
			root,
			"owner",
			job.id,
			async (stream) => {
				const parts: Buffer[] = [];
				for await (const chunk of stream) parts.push(Buffer.from(chunk));
				return Buffer.concat(parts);
			},
		);
		expect(parseCustomerCsv(bytes.toString("utf8")).rows[0]?.values).toEqual(
			parseCustomerCsv(immediate.csv).rows[0]?.values,
		);
		await writeFile(join(root, "checked-custom-fields.csv"), bytes);
		await db.customerFieldDefinition.update({
			where: { id: "tier" },
			data: { name: "Renamed", version: { increment: 1 } },
		});
		await expect(
			artifacts.download(root, "owner", job.id, async () => "must not read"),
		).rejects.toThrow("已变更");
		await db.customerFieldDefinition.update({
			where: { id: "tier" },
			data: { name: "等级 Tier", version: { increment: 1 } },
		});
		const access = new AccessService(db);
		const imports = new CustomerImportService(db, access);
		const triggers: AgentTriggerService = Object.create(
			AgentTriggerService.prototype,
		);
		triggers.companyCreated = async () => undefined;
		triggers.contactCreated = async () => undefined;
		const importer = new CustomerImportRunnerService(
			db,
			access,
			new CustomerImportWriterService(db, access),
			triggers,
		);
		const input = {
			csv: "Name,Tier,Seats,Renewal\nImported,gold,42,2028-02-29\nInvalid,gold,NaN,2026-01-01",
			mapping: [
				{ column: 0, field: "name" },
				{ column: 1, field: "custom_tier" },
				{ column: 2, field: "custom_seats" },
				{ column: 3, field: "custom_renewal" },
			],
		};
		const preview = await imports.preview("owner", input);
		expect(preview.valid).toBe(1);
		expect(preview.rows[1]?.errors.join()).toContain("数字");
		const start = customerImportStartInput.parse({
			...input,
			requestId: randomUUID(),
			expectedValidRecordNumbers: [2],
			expectedCustomFieldDefinitions: preview.customFieldDefinitions,
		});
		const imported = await imports.start("owner", start);
		expect((await imports.start("owner", start)).id).toBe(imported.id);
		await importer.run("owner", imported.id);
		expect(
			(await db.company.findFirstOrThrow({ where: { name: "Imported" } }))
				.customFields,
		).toEqual({ tier: "gold", seats: 42, renewal: "2028-02-29" });
		expect(await db.company.count({ where: { name: "Invalid" } })).toBe(0);
		await expect(imports.preview("member", input)).rejects.toThrow("权限");
		const changedInput = {
			...input,
			csv: "Name,Tier,Seats,Renewal\nChanged,gold,2,2028-02-29",
		};
		const changedPreview = await imports.preview("owner", changedInput);
		const changedStart = customerImportStartInput.parse({
			...changedInput,
			requestId: randomUUID(),
			expectedValidRecordNumbers: [2],
			expectedCustomFieldDefinitions: changedPreview.customFieldDefinitions,
		});
		const changedJob = await imports.start("owner", changedStart);
		await db.customerFieldDefinition.update({
			where: { id: "seats" },
			data: { visible: false, version: { increment: 1 } },
		});
		await importer.run("owner", changedJob.id);
		expect(await db.company.count({ where: { name: "Changed" } })).toBe(0);
		expect(
			(
				await db.customerImportRow.findFirstOrThrow({
					where: { jobId: changedJob.id },
				})
			).errors.join(),
		).toContain("配置已变化");
		await expect(
			imports.start("owner", { ...changedStart, requestId: randomUUID() }),
		).rejects.toThrow();
		expect(await db.mailboxAccount.count()).toBe(0);
		expect(await db.agentTask.count()).toBe(0);
	} finally {
		for (const file of await readdir(root)) await unlink(join(root, file));
		await rmdir(root);
	}
}, 60000);
