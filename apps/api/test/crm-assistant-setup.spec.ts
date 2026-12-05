import { describe, expect, it, mock } from "bun:test";
import { defaultCustomerDuplicatePolicy } from "@crm/db/customer-duplicate-policy";
import { ForbiddenException } from "@nestjs/common";
import { CrmAssistantSetupService } from "../src/google/crm-assistant-setup.service";
import { SettingsService } from "../src/settings/settings.service";

const input = { instruction: "共享官网的不同公司应可在确认后录入。" };
const version = "2026-11-19T12:00:00.000Z";

function setup(role = "owner") {
	const policy = defaultCustomerDuplicatePolicy("CUSTOMER");
	const read = mock(async () => [policy]);
	if (role === "member")
		read.mockRejectedValue(new ForbiddenException("没有访问判重设置的权限"));
	const save = mock(async () => ({ ...policy, version: policy.version + 1 }));
	const saveMailTranslation = mock(async () => ({ mode: "browser" }));
	const preview = mock(async (_request: { context: string }) => ({
		setup: {
			suggestions: [
				{
					key: "CUSTOMER.website",
					value: "WARN",
					reason: "网址重复当前会阻止录入。",
				},
				{ key: "CUSTOMER.website", value: "IGNORE", reason: "重复字段。" },
				{ key: "CUSTOMER.name", value: "BLOCK", reason: "与当前值相同。" },
				{ key: "unknown", value: "IGNORE", reason: "不存在的设置。" },
				{ key: "mailTranslation", value: "machine", reason: "当前未接入。" },
				{
					key: "mailTranslation",
					value: "browser",
					reason: "希望由浏览器处理翻译。",
				},
			],
			toConfirm: [],
		},
	}));
	const dependencies = [
		{
			member: { findUnique: async () => ({ role }) },
			user: { findUnique: async () => ({ disabledAt: null }) },
		},
		{ effective: async () => ({ enabled: false, grants: [] }) },
		{ read, save },
		{
			mailTranslationSnapshot: async () => ({ mode: "ai", version }),
			saveMailTranslation,
		},
		{ preview },
	] as unknown as ConstructorParameters<typeof CrmAssistantSetupService>;
	return {
		policy,
		service: new CrmAssistantSetupService(...dependencies),
		preview,
		save,
		saveMailTranslation,
	};
}

describe("CRM assistant smart setup", () => {
	it("grounds changes in actual settings and ignores unsupported, duplicate, and unchanged options", async () => {
		const { service, preview, save, saveMailTranslation } = setup();
		const response = await service.suggest(input, "owner");
		expect(response.suggestions.map(({ key }) => key)).toEqual([
			"CUSTOMER.website",
			"mailTranslation",
		]);
		expect(response.suggestions[0]).toMatchObject({
			area: "客户判重",
			path: "/settings/duplicate",
			field: "网址",
			from: "阻止",
			to: "提醒",
		});
		const sent = preview.mock.calls[0]?.[0];
		expect(sent?.context ?? "").toContain('"current":"BLOCK"');
		expect(sent?.context ?? "").not.toContain('"version"');
		expect(sent).toMatchObject({
			action: "settings",
			usageUserId: "owner",
		});
		expect(save).not.toHaveBeenCalled();
		expect(saveMailTranslation).not.toHaveBeenCalled();
	});

	it("shows only readable settings and withholds write receipts from members lacking permissions", async () => {
		const { service, preview } = setup("member");
		const result = await service.suggest(input, "member");
		expect(result.areas).toEqual(["邮件翻译"]);
		expect(result.suggestions).toHaveLength(1);
		expect(result.suggestions[0]?.token).toBeNull();
		expect(preview.mock.calls[0]?.[0]?.context).not.toContain("CUSTOMER");
	});

	it("binds apply to the signed actor and changes only the reviewed field, with the reviewed version", async () => {
		const { service, policy, save, saveMailTranslation } = setup();
		const { suggestions } = await service.suggest(input, "owner");
		const token = suggestions[0]?.token;
		const translationToken = suggestions[1]?.token;
		if (!token || !translationToken)
			throw new Error("Expected signed receipts");
		await expect(service.apply({ token }, "other")).rejects.toThrow(
			"确认凭证无效",
		);
		await expect(
			service.apply({ token: `${token}x` }, "owner"),
		).rejects.toThrow("确认凭证无效");
		expect(save).not.toHaveBeenCalled();
		await expect(service.apply({ token }, "owner")).resolves.toEqual({
			applied: true,
		});
		expect(save).toHaveBeenCalledWith("owner", {
			...policy,
			rules: { ...policy.rules, website: "WARN" },
		});
		await service.apply({ token: translationToken }, "owner");
		expect(saveMailTranslation).toHaveBeenCalledWith(
			{ mode: "browser" },
			"owner",
			{ version },
		);
		policy.version += 1;
		await expect(service.apply({ token }, "owner")).rejects.toThrow(
			"判重设置已变化",
		);
		expect(save).toHaveBeenCalledTimes(1);
	});

	it("rejects a concurrent translation change before writing an audit record", async () => {
		const updateMany = mock(async () => ({ count: 0 }));
		const create = mock(async () => ({}));
		const transaction = {
			member: { findUnique: async () => ({ role: "owner" }) },
			user: { findUnique: async () => ({ disabledAt: null }) },
			appSetting: {
				findUnique: async () => ({
					mailTranslationMode: "ai",
					updatedAt: new Date(version),
				}),
				updateMany,
			},
			accessAudit: { create },
		};
		const db = {
			$transaction: async (run: (tx: typeof transaction) => unknown) =>
				run(transaction),
		};
		const deps = [db, {}, {}, {}, {}] as unknown as ConstructorParameters<
			typeof SettingsService
		>;
		const service = new SettingsService(...deps);
		await expect(
			service.saveMailTranslation({ mode: "browser" }, "owner", { version }),
		).rejects.toThrow("邮件翻译设置已变化");
		expect(updateMany).toHaveBeenCalledWith({
			where: { id: "app", updatedAt: new Date(version) },
			data: { mailTranslationMode: "browser" },
		});
		expect(create).not.toHaveBeenCalled();
	});
});
