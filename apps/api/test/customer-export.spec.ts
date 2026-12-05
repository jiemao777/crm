import { describe, expect, test } from "bun:test";
import type { Db } from "@crm/db";
import {
	customerExportCsv,
	customerExportInput,
} from "../src/companies/customer-export.contracts";
import { CustomerExportService } from "../src/companies/customer-export.service";

describe("selected customer export", () => {
	function fixture(
		exportAllowed: boolean,
		disabled = false,
		missing = false,
		mainProductCategoryIds = ["32", "2/190001525", "2/190001524", "1"],
	) {
		let reads = 0;
		const audits: unknown[] = [];
		const tx = {
			accessAudit: {
				create: async (input: unknown) => {
					audits.push(input);
					return { id: "audit" };
				},
			},
			member: { findUnique: async () => ({ role: "member" }) },
			user: {
				findUnique: async () => ({ disabledAt: disabled ? new Date() : null }),
			},
			accessPolicy: { findUnique: async () => ({ enabled: true }) },
			accessMember: {
				findUnique: async () => ({
					roleIds: ["role"],
					teamIds: [],
					managedTeamIds: [],
				}),
			},
			accessRole: {
				findMany: async () => [
					{
						grants: [
							{ resource: "company", action: "read", scope: "all" },
							...(exportAllowed
								? [{ resource: "company", action: "export", scope: "own" }]
								: []),
						],
					},
				],
			},
			company: {
				findMany: async (args: { where: { AND: unknown[] } }) => {
					reads++;
					expect(args.where.AND).toContainEqual({
						AND: [
							{ poolState: "PRIVATE" },
							{
								OR: [
									{ ownerId: { in: ["actor"] } },
									{ followingMembers: { some: { userId: { in: ["actor"] } } } },
									{ id: { in: [] } },
								],
							},
						],
					});
					expect(args.where.AND).toContainEqual({ poolState: "PRIVATE" });
					return missing
						? []
						: [
								{
									id: "a",
									name: "A",
									country: null,
									industry: null,
									website: null,
									phone: null,
									mainProductCategoryIds,
									productInterest: "independent free text",
								},
							];
				},
			},
		};
		const db = {
			$transaction: async (
				callback: (database: typeof tx) => Promise<unknown>,
			) => callback(tx),
		} as unknown as Db;
		return {
			service: new CustomerExportService(db),
			reads: () => reads,
			audits,
		};
	}

	test("exports classification paths and independent product interest with duplicate identities and parent order intact", async () => {
		const allowed = fixture(true);
		const result = await allowed.service.selected("actor", {
			ids: ["a"],
			columns: ["mainProducts", "productInterest", "name"],
		});
		expect(result.csv).toBe(
			'\uFEFF"主营产品","产品兴趣","客户名称"\r\n"过剩库存\n食品及饮料 / 豆制品\n食品及饮料 / 豆制品\n农业","independent free text","A"\r\n',
		);
		expect(result.csv).not.toContain("190001524");
		expect(allowed.audits).toHaveLength(1);
		const invalid = fixture(true, false, false, ["unknown"]);
		await expect(
			invalid.service.selected("actor", {
				ids: ["a"],
				columns: ["mainProducts"],
			}),
		).rejects.toThrow("分类无效");
		expect(invalid.audits).toHaveLength(0);
		const empty = fixture(true, false, false, []);
		expect(
			(
				await empty.service.selected("actor", {
					ids: ["a"],
					columns: ["productInterest", "mainProducts"],
					language: "en",
				})
			).csv,
		).toBe(
			'\uFEFF"Product interest","Main products"\r\n"independent free text",""\r\n',
		);
	});

	test("requires independent export permission and checks suspension before querying rows", async () => {
		const denied = fixture(false);
		await expect(
			denied.service.selected("actor", { ids: ["a"] }),
		).rejects.toThrow("权限");
		expect(denied.reads()).toBe(0);
		expect(denied.audits).toHaveLength(0);
		const suspended = fixture(true, true);
		await expect(
			suspended.service.selected("actor", { ids: ["a"] }),
		).rejects.toThrow("停用");
		expect(suspended.reads()).toBe(0);
		expect(suspended.audits).toHaveLength(0);
	});

	test("intersects read and export scopes and rejects incomplete selections", async () => {
		const allowed = fixture(true);
		expect(
			(await allowed.service.selected("actor", { ids: ["a"] })).count,
		).toBe(1);
		expect(allowed.audits).toEqual([
			{
				data: {
					actorId: "actor",
					action: "customer.export",
					targetId: "workspace",
					after: { count: 1, format: "CSV" },
				},
			},
		]);
		const missing = fixture(true, false, true);
		await expect(
			missing.service.selected("actor", { ids: ["a"] }),
		).rejects.toThrow("导出权限");
		expect(missing.audits).toHaveLength(0);
	});
	test("rejects empty, duplicate, excessive and forged selections", () => {
		for (const input of [
			{ ids: [] },
			{ ids: ["a", " a "] },
			{ ids: Array.from({ length: 1001 }, (_, i) => String(i)) },
			{ ids: ["a"], userId: "other" },
		]) {
			expect(customerExportInput.safeParse(input).success).toBe(false);
		}
		expect(customerExportInput.parse({ ids: [" b ", "a"] }).ids).toEqual([
			"b",
			"a",
		]);
		expect(
			customerExportInput.parse({
				ids: Array.from({ length: 1000 }, (_, i) => String(i)),
			}).ids,
		).toHaveLength(1000);
	});

	test("preserves quoted and multiline cells and neutralizes spreadsheet formulas", () => {
		const csv = customerExportCsv([
			{
				name: 'A,"B"\nC',
				country: null,
				industry: " =SUM(1,2)",
				website: "https://example.com",
				phone: "+123",
			},
		]);
		expect(csv.startsWith("\uFEFF")).toBe(true);
		expect(csv).toContain('"A,""B""\nC"');
		expect(csv).toContain('"\' =SUM(1,2)"');
		expect(csv).toContain('"\'+123"');
		expect(csv.endsWith("\r\n")).toBe(true);
	});

	test("selected fields preserve requested order and reject invalid or duplicate columns", () => {
		expect(
			customerExportInput.safeParse({ ids: ["a"], language: "de" }).success,
		).toBe(false);
		expect(
			customerExportCsv(
				[
					{
						name: "原始名称",
						country: null,
						industry: null,
						website: null,
						phone: null,
					},
				],
				["name"],
				"en",
			),
		).toBe('\uFEFF"Customer name"\r\n"原始名称"\r\n');
		for (const columns of [[], ["name", "name"], ["ownerSecret"]])
			expect(
				customerExportInput.safeParse({ ids: ["a"], columns }).success,
			).toBe(false);
		const csv = customerExportCsv(
			[
				{
					name: "customer",
					country: null,
					industry: null,
					website: null,
					phone: null,
					email: "=hidden()",
					city: "Paris",
				},
			],
			["city", "email", "name"],
		);
		expect(csv).toBe(
			'\uFEFF"城市","邮箱","客户名称"\r\n"Paris","\'=hidden()","customer"\r\n',
		);
	});
});
