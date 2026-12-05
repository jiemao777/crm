import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { CompaniesService } from "../src/companies/companies.service";
import { CustomerBulkFollowUpService } from "../src/companies/customer-bulk-follow-up.service";
import { CustomerOwnerTargetsService } from "../src/companies/customer-owner-targets.service";
import { CustomerOwnerTransferService } from "../src/companies/customer-owner-transfer.service";
import { CustomerSchedulesService } from "../src/companies/customer-schedules.service";
import { ActivityStampService } from "../src/crm/activity-stamp.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");

const grants = (scope: string) =>
	["read", "update", "assign", "bulk_followup", "merge"]
		.map((action) => ({ resource: "company", action, scope }))
		.concat([
			{ resource: "followup", action: "create", scope: "own" },
			{ resource: "followup", action: "read", scope: "own" },
		]);

test("department scopes are evaluated per request across moves, disabling, revocation and cross-department writes", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned departments",
			slug: "owned-departments",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessTeam.create({ data: { id: "sales", name: "Sales" } });
	await db.accessTeam.create({
		data: { id: "east", name: "Sales East", parentId: "sales" },
	});
	await db.accessTeam.create({ data: { id: "support", name: "Support" } });
	for (const scope of [
		"own",
		"department",
		"department_tree",
		"managed_department_tree",
	])
		await db.accessRole.create({
			data: { id: `${scope}-role`, name: scope, grants: grants(scope) },
		});
	const people = [
		["manager", "managed_department_tree", ["sales"], ["sales"]],
		["peer", "own", ["sales"], []],
		["lead", "department_tree", ["sales"], []],
		["rep", "department", ["east"], []],
		["outsider", "own", ["support"], []],
	] as const;
	for (const [id, scope, teamIds, managedTeamIds] of people) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: {
				userId: id,
				roleIds: [`${scope}-role`],
				teamIds: [...teamIds],
				managedTeamIds: [...managedTeamIds],
			},
		});
	}
	const companies: Record<string, string> = {};
	for (const owner of ["manager", "peer", "lead", "rep", "outsider"])
		companies[owner] = (
			await db.company.create({
				data: { name: `${owner} customer`, ownerId: owner },
			})
		).id;
	companies.followed = (
		await db.company.create({
			data: {
				name: "followed customer",
				ownerId: "outsider",
				followingMembers: { create: { userId: "rep" } },
			},
		})
	).id;
	const name = Object.fromEntries(
		Object.entries(companies).map(([key, id]) => [id, key]),
	);
	const access = new AccessService(db);
	const visible = async (userId: string, action: "read" | "update" = "read") =>
		(
			await db.company.findMany({
				where: { AND: [await access.scope(userId, "company", action)] },
				select: { id: true },
			})
		)
			.map((row) => name[row.id])
			.sort();
	const tree = ["followed", "lead", "manager", "peer", "rep"];

	expect(await visible("peer")).toEqual(["peer"]);
	expect(await visible("rep")).toEqual(["followed", "rep"]);
	expect(await visible("rep", "update")).toEqual(["followed", "rep"]);
	expect(await visible("lead")).toEqual(tree);
	expect(await visible("manager")).toEqual(tree);
	expect(await visible("outsider")).toEqual(["followed", "outsider"]);

	await db.accessMember.update({
		where: { userId: "lead" },
		data: { teamIds: ["east"] },
	});
	expect(await visible("lead")).toEqual(["followed", "lead", "rep"]);
	await db.accessMember.update({
		where: { userId: "lead" },
		data: { teamIds: ["sales"] },
	});

	await db.accessMember.update({
		where: { userId: "rep" },
		data: { teamIds: ["support"] },
	});
	expect(await visible("manager")).toEqual(["lead", "manager", "peer"]);
	expect(await visible("lead")).toEqual(["lead", "manager", "peer"]);
	expect(await visible("rep")).toEqual(["followed", "outsider", "rep"]);
	await db.accessMember.update({
		where: { userId: "rep" },
		data: { teamIds: ["east"] },
	});
	expect(await visible("manager")).toEqual(tree);

	await db.accessMember.update({
		where: { userId: "manager" },
		data: { managedTeamIds: ["east"] },
	});
	expect(await visible("manager")).toEqual(["followed", "rep"]);
	await db.accessMember.update({
		where: { userId: "manager" },
		data: { managedTeamIds: [] },
	});
	expect(await visible("manager")).toEqual([]);
	await db.accessMember.update({
		where: { userId: "manager" },
		data: { managedTeamIds: ["sales"] },
	});

	const transfer = new CustomerOwnerTransferService(accessDatabase(db));
	const targets = new CustomerOwnerTargetsService(accessDatabase(db));
	const targetIds = async (userId: string) =>
		(await targets.list(userId, {})).rows.map((row) => row.id).sort();
	expect(await targetIds("manager")).toEqual([
		"lead",
		"manager",
		"peer",
		"rep",
	]);
	expect(await targetIds("rep")).toEqual(["rep"]);
	expect(
		(await transfer.prepare("manager", { companyIds: [companies.rep ?? ""] }))
			.length,
	).toBe(1);
	await expect(
		transfer.prepare("manager", {
			companyIds: [companies.rep ?? "", companies.outsider ?? ""],
		}),
	).rejects.toThrow("所选客户不存在或没有读取／分配权限");
	await expect(
		transfer.prepare("rep", { companyIds: [companies.lead ?? ""] }),
	).rejects.toThrow("所选客户不存在或没有读取／分配权限");

	await db.user.update({
		where: { id: "rep" },
		data: { disabledAt: new Date() },
	});
	expect(await visible("manager")).toEqual(tree);
	expect(await targetIds("manager")).toEqual(["lead", "manager", "peer"]);
	await expect(visible("rep")).rejects.toThrow("该账号已停用");
	await db.user.update({ where: { id: "rep" }, data: { disabledAt: null } });

	const merging = new CompaniesService(
		db,
		{ companyCreated: async () => {}, contactCreated: async () => {} } as never,
		{} as never,
		{ backfill: async () => {} } as never,
		{} as never,
		{} as never,
	);
	expect(
		(
			await merging.mergePreview(
				companies.peer ?? "",
				companies.rep ?? "",
				"manager",
			)
		).merge.name,
	).toBe("rep customer");
	await expect(
		merging.mergePreview(
			companies.peer ?? "",
			companies.outsider ?? "",
			"manager",
		),
	).rejects.toThrow("没有合并所选客户的权限");
	await expect(
		merging.mergePreview(companies.rep ?? "", companies.lead ?? "", "rep"),
	).rejects.toThrow("没有合并所选客户的权限");

	const scoped = accessDatabase(db);
	const bulk = new CustomerBulkFollowUpService(
		scoped,
		new ActivityStampService(scoped),
		new CustomerSchedulesService(scoped),
	);
	const run = async (userId: string, companyIds: string[]) => {
		const context = await access.requestContext(
			userId,
			"companies.bulkFollowUp",
			true,
		);
		if (!context) throw Error("Scoped context required");
		return withAccess(context, () =>
			bulk.create(userId, {
				requestId: randomUUID(),
				companyIds,
				body: "Department follow-up",
			}),
		);
	};
	const notes = () => db.activity.count({ where: { type: "NOTE" } });
	expect(
		(await run("manager", [companies.peer ?? "", companies.rep ?? ""]))
			.activityCount,
	).toBe(2);
	await expect(
		run("manager", [companies.peer ?? "", companies.outsider ?? ""]),
	).rejects.toThrow("所选客户不存在或没有批量写跟进权限");
	await expect(run("rep", [companies.lead ?? ""])).rejects.toThrow(
		"所选客户不存在或没有批量写跟进权限",
	);
	expect(await notes()).toBe(2);

	await db.accessRole.update({
		where: { id: "managed_department_tree-role" },
		data: {
			grants: grants("managed_department_tree").filter(
				(grant) => grant.action !== "bulk_followup",
			),
			version: { increment: 1 },
		},
	});
	await expect(run("manager", [companies.peer ?? ""])).rejects.toThrow(
		"没有执行此操作的权限",
	);
	await db.accessRole.update({
		where: { id: "managed_department_tree-role" },
		data: { grants: [], version: { increment: 1 } },
	});
	expect(await visible("manager")).toEqual([]);
	await expect(
		transfer.prepare("manager", { companyIds: [companies.rep ?? ""] }),
	).rejects.toThrow();
	expect(await notes()).toBe(2);
});
