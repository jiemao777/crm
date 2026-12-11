import { describe, expect, test } from "bun:test";
import type { AccessGrant } from "@crm/db/access-policy";
import {
	OPERATIONS_OWNER_EMAIL,
	operationsAccess,
} from "../lib/operations/model";

const grants: AccessGrant[] = [
	{ resource: "website_inquiry", action: "read", scope: "all" },
	{ resource: "website_inquiry", action: "assign", scope: "all" },
];
const operator = { roles: [{ id: "access-inquiry-operations" }], grants };

describe("运营动态访问范围", () => {
	test("Peter 可以使用，邮箱大小写不影响", () => {
		expect(
			operationsAccess("pangoo", OPERATIONS_OWNER_EMAIL, { roles: [], grants }),
		).toEqual({ eligible: true, defaultOperations: false });
		expect(
			operationsAccess("pangoo", "Peter@PangooGroup.com", operator),
		).toEqual({ eligible: true, defaultOperations: true });
	});

	test("其他人即使有运营角色和全部询盘权限也不能使用", () => {
		expect(
			operationsAccess("pangoo", "other@pangoogroup.com", operator),
		).toEqual({ eligible: false, defaultOperations: false });
	});

	test("权限缺失、询盘权限不足或非 Pangoo 时关闭", () => {
		expect(
			operationsAccess("pangoo", OPERATIONS_OWNER_EMAIL, undefined).eligible,
		).toBe(false);
		expect(
			operationsAccess("pangoo", OPERATIONS_OWNER_EMAIL, {
				roles: [],
				grants: grants.slice(0, 1),
			}).eligible,
		).toBe(false);
		expect(
			operationsAccess("ingcho", OPERATIONS_OWNER_EMAIL, operator).eligible,
		).toBe(false);
	});
});
