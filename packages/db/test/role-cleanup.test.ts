import { expect, test } from "bun:test";
import {
	expected,
	hideNames,
	reviewNames,
} from "../scripts/role-cleanup-baseline";
import { type CleanupRole, planCleanup } from "../scripts/role-cleanup-plan";

const roles = (): CleanupRole[] =>
	Object.entries(expected).map(([name, grants]) => ({
		id: name,
		name,
		grants,
		hidden: false,
		fields: null,
	}));
const catalog = { keys: ["city"], enabled: true, hidden: [] };
const person = (roleIds: string[]) => ({
	userId: "user",
	name: "成员",
	disabled: true,
	systemRole: "member",
	roleIds,
});

test("按名称合并、迁移停用销售、跳过已用岗位，重复整理无操作", () => {
	const input = roles();
	input.find((r) => r.name === "普通用户")!.fields = {
		company: { city: ["read"] },
		customer_pool: {},
	};
	const before = person([...reviewNames, "销售人员", "会计"]);
	const result = planCleanup(input, [before], {}, false, catalog);
	expect(result.errors).toEqual([]);
	expect(result.assignments[0].after).toEqual([
		"access-archive-review",
		"普通用户",
		"会计",
	]);
	expect(result.assignments[0].grants.removed).toContain("company:delete:own");
	expect(result.assignments[0].grants.removed).toContain("followup:assign:own");
	expect(result.fieldDiff).toContainEqual({
		object: "company",
		key: "city",
		removed: ["create", "update", "export"],
		added: [],
	});
	expect(result.hide.length).toBe(hideNames.length - 1);
	expect(result.skipped.join("")).toContain("会计");
	const after = result.roles.flatMap((change) =>
		change.after ? [change.after] : [],
	);
	const repeated = planCleanup(
		after,
		[person(result.assignments[0].after)],
		{},
		true,
		catalog,
	);
	expect([
		repeated.create,
		repeated.retiring.length,
		repeated.hide.length,
	]).toEqual([null, 0, 0]);
});

test("阻止权限漂移、成员提权、仍有引用及无法识别的部分整理", () => {
	const input = roles();
	input.find((role) => role.name === "销售人员")!.grants = [];
	input.find((role) => role.name === "跟单")!.fields = {
		company: {},
		customer_pool: {},
	};
	const result = planCleanup(
		input,
		[person(["供应商档案审核", "物流管理"])],
		{ 共享资料查看: ["跟进任务规则 test"], 销售主管: ["未接受的邀请 test"] },
		false,
		catalog,
	);
	for (const text of [
		"权限不符",
		"合并会改变",
		"物流管理 仍有成员",
		"跟进任务规则",
		"未接受的邀请",
	])
		expect(result.errors.join(" ")).toContain(text);
	expect(() => planCleanup(input.slice(1), [], {}, false, catalog)).toThrow(
		"缺少",
	);
	expect(() =>
		planCleanup([...input, input[0]], [], {}, false, catalog),
	).toThrow("歧义");
	expect(() => planCleanup(input, [], {}, true, catalog)).toThrow("整理记录");
});

test("审核角色合并阻止字段提权，销售换角只报告实际受影响成员", () => {
	const input = roles();
	const limited = { company: {}, customer_pool: {} };
	input.find((r) => r.name === "供应商档案审核")!.fields = limited;
	input.push({
		id: "existing",
		name: "已有审核功能",
		hidden: false,
		grants: expected.物流商档案审核,
		fields: limited,
	});
	input.find((r) => r.name === "销售人员")!.fields = limited;
	const reviewers = person(["供应商档案审核", "existing"]);
	const sales = person(["销售人员"]);
	const plan = planCleanup(
		input,
		[
			reviewers,
			sales,
			{ ...sales, systemRole: "owner" },
			person(["销售人员", "会计"]),
		],
		{},
		false,
		catalog,
	);
	expect(plan.errors.join(" ")).toContain("审核角色有效字段权限");
	expect(plan.assignments[0].reviewFieldDifferences).toHaveLength(2);
	expect(
		plan.assignments.map((row) => row.salesFieldDifferences.length),
	).toEqual([0, 2, 0, 0]);
	expect(
		planCleanup(input, [sales], {}, false, { ...catalog, hidden: ["city"] })
			.assignments[0].salesFieldDifferences,
	).toEqual([]);
});
