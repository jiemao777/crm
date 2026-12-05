import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { type Db, db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { CustomerExportService } from "../src/companies/customer-export.service";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
	database.hostname !== "127.0.0.1" ||
	database.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(database.pathname)
)
	throw new Error("Dedicated customer export database required");

test("customer export intersects real SQL scopes and records only accepted exports", async () => {
	const columns = await db.$queryRaw<
		Array<{ present: boolean }>
	>`SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='company' AND column_name='mainProductCategoryIds') AS present`;
	if (!columns[0]?.present)
		await db.$executeRawUnsafe(
			await readFile(
				new URL(
					"../../../packages/db/prisma/migrations/20261012130000_customer_main_product_categories/migration.sql",
					import.meta.url,
				),
				"utf8",
			),
		);
	const actor = `export-sql-${randomUUID()}`;
	const rollback = new Error("rollback customer export fixture");
	try {
		await db.$transaction(
			async (tx) => {
				await tx.organization.upsert({
					where: { id: WORKSPACE_ID },
					create: {
						id: WORKSPACE_ID,
						name: actor,
						slug: actor,
						createdAt: new Date(),
					},
					update: {},
				});
				await tx.user.create({
					data: { id: actor, name: actor, email: `${actor}@example.test` },
				});
				await tx.member.create({
					data: {
						id: actor,
						userId: actor,
						organizationId: WORKSPACE_ID,
						role: "member",
						createdAt: new Date(),
					},
				});
				await tx.accessPolicy.upsert({
					where: { id: WORKSPACE_ID },
					create: { id: WORKSPACE_ID, enabled: true },
					update: { enabled: true },
				});
				const grants = [
					{ resource: "company", action: "read", scope: "all" },
					{ resource: "company", action: "export", scope: "own" },
				];
				await tx.accessRole.create({
					data: { id: actor, name: actor, grants },
				});
				await tx.accessMember.create({
					data: { userId: actor, roleIds: [actor] },
				});
				await tx.customerStage.create({
					data: { id: actor, name: "已报价", color: "#0A6AFF" },
				});
				await tx.customerBusinessType.create({
					data: { id: actor, name: "零售客户" },
				});
				await tx.company.create({
					data: {
						id: actor,
						name: "=isolated",
						ownerId: actor,
						customerStageId: actor,
						businessTypeId: actor,
						customerStarRating: 4,
						purchaseIntent: "UNKNOWN",
						annualPurchaseBand: "NONE",
						customerType: "CUSTOMER",
						createdAt: new Date("2026-10-10T01:02:03Z"),
						updatedAt: new Date("2026-10-10T02:03:04Z"),
						email: "export@example.test",
						fax: "+86 020 001234",
						city: "Paris",
						customerLevel: "A",
						leadSource: "展会",
						productInterest: "parts, tools",
						mainProductCategoryIds: ["32", "2/190001525", "2/190001524", "1"],
						language: "fr",
						timezone: "Europe/Paris",
						description: "line one\nline two",
					},
				});
				await tx.company.create({
					data: { id: `${actor}-other`, name: "hidden export", ownerId: null },
				});
				const scoped = {
					$transaction: async (
						callback: (value: typeof tx) => Promise<unknown>,
					) => callback(tx),
				} as unknown as Db;
				const service = new CustomerExportService(scoped);
				const result = await service.selected(actor, {
					ids: [actor],
					columns: [
						"email",
						"city",
						"customerLevel",
						"leadSource",
						"productInterest",
						"language",
						"timezone",
						"description",
						"name",
						"fax",
					],
				});
				expect(result.count).toBe(1);
				expect("sources" in result).toBe(false);
				expect(result.csv).toContain("'=isolated");
				expect(result.csv).toBe(
					'\uFEFF"邮箱","城市","客户等级","客户来源","产品兴趣","语言","时区","客户描述","客户名称","传真"\r\n"export@example.test","Paris","A","展会","parts, tools","fr","Europe/Paris","line one\nline two","\'=isolated","\'+86 020 001234"\r\n',
				);
				expect(result.csv).not.toContain(actor);
				const audits = await tx.accessAudit.findMany({
					where: { actorId: actor, action: "customer.export" },
				});
				expect(audits).toHaveLength(1);
				expect(audits[0]?.after).toEqual({ count: 1, format: "CSV" });
				expect(audits[0]?.targetId).toBe(WORKSPACE_ID);
				await expect(
					service.selected(actor, {
						ids: [actor, `${actor}-other`],
						columns: ["email"],
					}),
				).rejects.toThrow("导出权限");
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					1,
				);
				await tx.accessRole.update({
					where: { id: actor },
					data: { grants: grants.filter((grant) => grant.action === "read") },
				});
				await expect(service.selected(actor, { ids: [actor] })).rejects.toThrow(
					"权限",
				);
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					1,
				);
				await tx.accessRole.update({ where: { id: actor }, data: { grants } });
				const failedAudit = new CustomerExportService({
					$transaction: async (
						callback: (value: unknown) => Promise<unknown>,
					) =>
						callback(
							new Proxy(tx, {
								get(target, key, receiver) {
									if (key === "accessAudit")
										return {
											create: async () => {
												throw new Error("isolated audit unavailable");
											},
										};
									return Reflect.get(target, key, receiver);
								},
							}),
						),
				} as unknown as Db);
				await expect(
					failedAudit.selected(actor, { ids: [actor] }),
				).rejects.toThrow("isolated audit unavailable");
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					1,
				);
				const manyIds = Array.from(
					{ length: 1000 },
					(_, index) => `${actor}-batch-${index}`,
				);
				await tx.company.createMany({
					data: manyIds.map((id, index) => ({
						id,
						name: `customer ${index}`,
						ownerId: actor,
						email: `customer-${index}@example.test`,
					})),
				});
				const many = await service.selected(actor, {
					ids: [...manyIds].reverse(),
					columns: ["email"],
				});
				expect(many.count).toBe(1000);
				expect(many.csv.split("\r\n")).toHaveLength(1002);
				expect(many.csv.split("\r\n")[1]).toBe('"customer-999@example.test"');
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					2,
				);
				await expect(
					service.selected(actor, {
						ids: [...manyIds.slice(0, 999), `${actor}-other`],
						columns: ["email"],
					}),
				).rejects.toThrow("导出权限");
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					2,
				);
				const details = await service.selected(actor, {
					ids: [actor],
					columns: [
						"customerStage",
						"businessType",
						"customerStarRating",
						"createdAt",
						"updatedAt",
					],
				});
				expect(details.csv).toBe(
					'\uFEFF"客户阶段","业务类型","客户星级","创建时间（UTC）","更新时间（UTC）"\r\n"已报价","零售客户","4","2026-10-10T01:02:03.000Z","2026-10-10T02:03:04.000Z"\r\n',
				);
				expect(details.csv).not.toContain(actor);
				const enums = await service.selected(actor, {
					ids: [actor, `${actor}-batch-0`],
					columns: ["purchaseIntent", "annualPurchaseBand", "customerType"],
				});
				expect(enums.csv).toBe(
					'\uFEFF"购买意向","年度采购额","客户类型"\r\n"未知","无采购额","客户"\r\n"","","潜在客户"\r\n',
				);
				await tx.customerTag.createMany({
					data: [
						{
							id: `${actor}-company-tag`,
							name: "公司标签",
							scope: "COMPANY",
							ownerId: null,
							createdById: actor,
							color: "#0A6AFF",
						},
						{
							id: `${actor}-own-tag`,
							name: "本人标签",
							scope: "PRIVATE",
							ownerId: actor,
							createdById: actor,
							color: "#0A6AFF",
						},
						{
							id: `${actor}-other-tag`,
							name: "其他成员秘密标签",
							scope: "PRIVATE",
							ownerId: `${actor}-other-member`,
							createdById: actor,
							color: "#0A6AFF",
						},
					],
				});
				await tx.customerTagAssignment.createMany({
					data: ["company", "own", "other"].map((kind) => ({
						companyId: actor,
						tagId: `${actor}-${kind}-tag`,
						createdById: actor,
					})),
				});
				await tx.customerGroup.createMany({
					data: ["B", "A"].map((name) => ({
						id: `${actor}-group-${name}`,
						name,
						createdById: actor,
					})),
				});
				await tx.customerGroupMembership.createMany({
					data: ["B", "A"].map((name) => ({
						companyId: actor,
						groupId: `${actor}-group-${name}`,
						createdById: actor,
					})),
				});
				const categorized = await service.selected(actor, {
					ids: [actor],
					columns: ["customerGroups", "companyTags", "personalTags"],
				});
				expect(categorized.csv).toBe(
					'\uFEFF"客户分组","公司标签","我的标签"\r\n"A\nB","公司标签","本人标签"\r\n',
				);
				expect(categorized.csv).not.toContain("其他成员秘密标签");
				await tx.customerGroup.update({
					where: { id: `${actor}-group-A` },
					data: { parentId: `${actor}-group-B` },
				});
				const paths = await service.selected(actor, {
					ids: [actor],
					columns: ["customerGroups"],
				});
				expect(paths.csv).toBe('\uFEFF"客户分组"\r\n"B\nB / A"\r\n');
				const english = await service.selected(actor, {
					ids: [actor],
					language: "en",
					columns: [
						"purchaseIntent",
						"annualPurchaseBand",
						"customerType",
						"customerStage",
						"companyTags",
					],
				});
				expect(english.csv).toBe(
					'\uFEFF"Purchase intent","Annual purchases","Customer type","Customer stage","Company tags"\r\n"Unknown","No purchases","Customer","已报价","公司标签"\r\n',
				);
				const products = await service.selected(actor, {
					ids: [actor],
					columns: ["mainProducts", "productInterest"],
				});
				expect(products.csv).toBe(
					'\uFEFF"主营产品","产品兴趣"\r\n"过剩库存\n食品及饮料 / 豆制品\n食品及饮料 / 豆制品\n农业","parts, tools"\r\n',
				);
				expect(products.csv).not.toContain("190001524");
				const auditBeforeInvalid = await tx.accessAudit.count({
					where: { actorId: actor },
				});
				await tx.company.update({
					where: { id: actor },
					data: { mainProductCategoryIds: ["unknown"] },
				});
				await expect(
					service.selected(actor, { ids: [actor], columns: ["mainProducts"] }),
				).rejects.toThrow("分类无效");
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					auditBeforeInvalid,
				);
				await tx.company.update({
					where: { id: actor },
					data: { mainProductCategoryIds: [] },
				});
				expect(
					(
						await service.selected(actor, {
							ids: [actor],
							columns: ["mainProducts", "productInterest"],
							language: "en",
						})
					).csv,
				).toBe(
					'\uFEFF"Main products","Product interest"\r\n"","parts, tools"\r\n',
				);
				const priorAudits = await tx.accessAudit.count({
					where: { actorId: actor },
				});
				await expect(
					service.selected(actor, {
						ids: [actor],
						columns: ["primaryContactEmail"],
					}),
				).rejects.toThrow("权限");
				await tx.contact.create({
					data: {
						id: `${actor}-contact`,
						firstName: "Alice",
						lastName: "Test",
						email: `${actor}-contact@example.test`,
						phone: "+123",
						ownerId: actor,
						companyId: actor,
					},
				});
				await tx.company.update({
					where: { id: actor },
					data: { primaryContactId: `${actor}-contact` },
				});
				await tx.accessRole.update({
					where: { id: actor },
					data: {
						grants: [
							...grants,
							{ resource: "contact", action: "read", scope: "all" },
							{ resource: "contact", action: "export", scope: "own" },
						],
					},
				});
				const people = await service.render(actor, {
					ids: [actor],
					columns: [
						"ownerName",
						"primaryContactName",
						"primaryContactEmail",
						"primaryContactPhone",
					],
				});
				expect(people.csv).toContain('"Alice Test"');
				expect(people.sources).toEqual([
					{ companyId: actor, primaryContactId: `${actor}-contact` },
				]);
				expect(people.csv).toContain(`"${actor}-contact@example.test"`);
				expect(people.csv).toContain('"\'+123"');
				expect(people.csv).toContain(`"${actor}"`);
				await tx.contact.update({
					where: { id: `${actor}-contact` },
					data: { nickname: "Export alias" },
				});
				expect(
					(
						await service.selected(actor, {
							ids: [actor],
							columns: ["primaryContactName"],
						})
					).csv,
				).toBe('\uFEFF"主要联系人"\r\n"Export alias"\r\n');
				await tx.contact.update({
					where: { id: `${actor}-contact` },
					data: { nickname: "" },
				});
				expect(
					(
						await service.selected(actor, {
							ids: [actor],
							columns: ["primaryContactName"],
						})
					).csv,
				).toBe('\uFEFF"主要联系人"\r\n""\r\n');
				await tx.contact.update({
					where: { id: `${actor}-contact` },
					data: { nickname: "=SUM(1,2)" },
				});
				expect(
					(
						await service.selected(actor, {
							ids: [actor],
							columns: ["primaryContactName"],
						})
					).csv,
				).toBe('\uFEFF"主要联系人"\r\n"\'=SUM(1,2)"\r\n');
				expect(
					await tx.contact.findUniqueOrThrow({
						where: { id: `${actor}-contact` },
						select: { firstName: true, lastName: true },
					}),
				).toEqual({ firstName: "Alice", lastName: "Test" });
				await tx.contact.update({
					where: { id: `${actor}-contact` },
					data: { ownerId: null },
				});
				await expect(
					service.selected(actor, {
						ids: [actor],
						columns: ["primaryContactEmail"],
					}),
				).rejects.toThrow("主要联系人");
				expect(await tx.accessAudit.count({ where: { actorId: actor } })).toBe(
					priorAudits + 4,
				);
				throw rollback;
			},
			{ timeout: 20000 },
		);
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(await db.user.count({ where: { id: actor } })).toBe(0);
	expect(await db.company.count({ where: { id: { startsWith: actor } } })).toBe(
		0,
	);
	expect(await db.accessAudit.count({ where: { actorId: actor } })).toBe(0);
	expect(await db.customerStage.count({ where: { id: actor } })).toBe(0);
	expect(await db.customerBusinessType.count({ where: { id: actor } })).toBe(0);
	expect(await db.customerTag.count({ where: { createdById: actor } })).toBe(0);
	expect(await db.customerGroup.count({ where: { createdById: actor } })).toBe(
		0,
	);
});
