import { createHmac, timingSafeEqual } from "node:crypto";
import { isWorkspaceAdmin } from "@crm/auth";
import type { Db } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { crmSetupValue } from "@crm/db/crm-assistant";
import {
	type CustomerDuplicatePolicy,
	customerDuplicateEmailMode,
	customerDuplicateMode,
	customerDuplicatePolicy,
} from "@crm/db/customer-duplicate-policy";
import {
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import { AccessService } from "../access/access.service";
import { MailAssistService } from "../agent/mail-assist.service";
import { CustomerDuplicateSettingsService } from "../companies/customer-duplicate-settings.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { SettingsService } from "../settings/settings.service";

export const assistantSetupInput = z.object({
	instruction: z.string().trim().max(2000),
});
export const assistantSetupApplyInput = z
	.object({
		token: z
			.string()
			.max(4096)
			.regex(/^[\w-]+\.[\w-]+$/u),
	})
	.strict();

const changeSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("duplicate"),
		scenario: z.enum(["CUSTOMER", "LEAD"]),
		field: z.string().min(1).max(40),
		version: z.number().int().nonnegative(),
		value: z.union([customerDuplicateMode, customerDuplicateEmailMode]),
	}),
	z.object({
		kind: z.literal("translation"),
		version: z.string().datetime().nullable(),
		value: z.enum(["browser", "ai"]),
	}),
]);
const receiptSchema = z.object({
	actor: z.string(),
	expires: z.number().int(),
	change: changeSchema,
});
type Change = z.infer<typeof changeSchema>;
type Value = z.infer<typeof crmSetupValue>;
type Setting = {
	key: string;
	area: string;
	path: string;
	field: string;
	current: Value;
	options: readonly Value[];
	version: number | string | null;
	canManage: boolean;
	metadata:
		| {
				kind: "duplicate";
				scenario: CustomerDuplicatePolicy["scenario"];
				field: string;
		  }
		| { kind: "translation" };
};

const duplicateFields: Record<string, string> = {
	customerNumber: "客户编号",
	name: "公司名称",
	shortName: "公司简称",
	website: "网址",
	fax: "传真",
	email: "邮箱",
	phone: "电话",
	address: "地址",
	contactPhone: "联系人电话",
	socialPlatform: "社交平台",
	emailMode: "邮箱匹配方式",
};
const valueLabels: Record<Value, string> = {
	IGNORE: "不检查",
	WARN: "提醒",
	BLOCK: "阻止",
	FULL: "完整邮箱",
	SUFFIX: "邮箱域名",
	browser: "浏览器翻译",
	machine: "机器翻译（待接入）",
	ai: "AI 翻译（Agent）",
};
const impacts: Record<Value, string> = {
	IGNORE: "新录入时跳过此字段的判重，可能放行原本可识别的重复记录。",
	WARN: "新录入若命中此字段的重复规则，会给出提醒，仍可经确认继续。其他字段的规则照常生效。",
	BLOCK:
		"新录入若命中此字段的重复规则，将被阻止，可能影响共享同一信息的不同企业。",
	FULL: "邮箱判重比较完整地址。同一域名下的不同地址可以分别通过此项检查。",
	SUFFIX: "邮箱判重只比较域名。同一域名下的不同地址也可能触发提醒或阻止。",
	browser:
		"全员手动翻译收件时使用浏览器翻译，CRM 不会为此向 Agent 提交邮件正文。",
	machine: "机器翻译服务尚未接入。",
	ai: "全员手动翻译收件时使用已配置的模型。触发翻译时邮件正文会交给 Agent，产生模型用量。",
};

function sign(payload: string) {
	const secret = process.env.BETTER_AUTH_SECRET;
	return secret
		? createHmac("sha256", secret)
				.update(`crm-assistant-setup:${payload}`)
				.digest("base64url")
		: null;
}

function createReceipt(actor: string, change: Change) {
	const expires = Date.now() + 30 * 60 * 1000;
	const payload = Buffer.from(
		JSON.stringify({ actor, expires, change }),
	).toString("base64url");
	const signature = sign(payload);
	return signature ? `${payload}.${signature}` : null;
}

function readReceipt(token: string, userId: string): Change {
	const [payload, supplied, extra] = token.split(".");
	const expected = payload ? sign(payload) : null;
	const invalid = () => new ForbiddenException("配置建议的确认凭证无效。");
	if (
		!payload ||
		!expected ||
		!supplied ||
		extra !== undefined ||
		expected.length !== Buffer.byteLength(supplied) ||
		!timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
	)
		throw invalid();
	let receipt: z.infer<typeof receiptSchema>;
	try {
		receipt = receiptSchema.parse(
			JSON.parse(Buffer.from(payload, "base64url").toString()),
		);
	} catch {
		throw invalid();
	}
	if (receipt.actor !== userId) throw invalid();
	if (receipt.expires <= Date.now())
		throw new ConflictException("配置建议已过期，请重新生成。");
	return receipt.change;
}

@Injectable()
export class CrmAssistantSetupService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
		@Inject(CustomerDuplicateSettingsService)
		private readonly duplicates: CustomerDuplicateSettingsService,
		@Inject(SettingsService) private readonly settings: SettingsService,
		@Inject(MailAssistService) private readonly assistant: MailAssistService,
	) {}

	async suggest(
		{ instruction }: z.infer<typeof assistantSetupInput>,
		userId: string,
	) {
		const admin = isWorkspaceAdmin(await requireWorkspaceRole(this.db, userId));
		const [translation, policies, access] = await Promise.all([
			this.settings.mailTranslationSnapshot(userId),
			this.duplicates.read(userId).catch((error: unknown) => {
				if (error instanceof ForbiddenException) return [];
				throw error;
			}),
			admin ? null : this.access.effective(userId),
		]);
		const canManageDuplicate =
			admin ||
			Boolean(
				access?.enabled &&
					grantScopes(access.grants, "settings", "manage_duplicate").includes(
						"all",
					),
			);
		const snapshot: Setting[] = [
			{
				key: "mailTranslation",
				area: "邮件翻译",
				path: "/settings",
				field: "翻译方式",
				current: translation.mode,
				options: ["browser", "ai"],
				version: translation.version,
				canManage: admin,
				metadata: { kind: "translation" },
			},
			...policies.flatMap((policy): Setting[] => {
				const customer = policy.scenario === "CUSTOMER";
				return [
					...Object.entries(policy.rules).map(([field, value]) => ({
						field,
						value,
						options: customerDuplicateMode.options,
					})),
					{
						field: "emailMode",
						value: policy.emailMode,
						options: customerDuplicateEmailMode.options,
					},
				].map(({ field, value, options }) => ({
					key: `${policy.scenario}.${field}`,
					area: customer ? "客户判重" : "线索判重",
					path: customer
						? "/settings/duplicate"
						: "/settings/duplicate?scenario=lead",
					field: duplicateFields[field] ?? field,
					current: value,
					options,
					version: policy.version,
					canManage: canManageDuplicate,
					metadata: { kind: "duplicate", scenario: policy.scenario, field },
				}));
			}),
		];
		const result = await this.assistant.preview({
			action: "settings",
			instruction,
			language: "zh",
			subject: "",
			body: "",
			context: JSON.stringify(
				snapshot.map(({ key, area, field, current, options }) => ({
					key,
					area,
					field,
					current,
					currentLabel: valueLabels[current],
					options: options.map((value) => ({
						value,
						label: valueLabels[value],
						impact: impacts[value],
					})),
				})),
			),
			usageUserId: userId,
		});
		if (!result.setup)
			throw new ServiceUnavailableException("AI 没有返回配置建议，请重试。");
		const seen = new Set<string>();
		const suggestions = result.setup.suggestions.flatMap(
			({ key, value, reason }) => {
				const setting = snapshot.find((item) => item.key === key);
				if (
					!setting ||
					setting.current === value ||
					!setting.options.includes(value) ||
					seen.has(key)
				)
					return [];
				const change = changeSchema.parse({
					...setting.metadata,
					version: setting.version,
					value,
				});
				seen.add(key);
				return [
					{
						key,
						area: setting.area,
						path: setting.path,
						field: setting.field,
						from: valueLabels[setting.current],
						to: valueLabels[value],
						reason,
						impact: impacts[value],
						token: setting.canManage ? createReceipt(userId, change) : null,
					},
				];
			},
		);
		return {
			areas: [...new Set(snapshot.map(({ area }) => area))],
			suggestions,
			toConfirm: result.setup.toConfirm,
		};
	}

	async apply(
		{ token }: z.infer<typeof assistantSetupApplyInput>,
		userId: string,
	) {
		const change = readReceipt(token, userId);
		if (change.kind === "translation") {
			await this.settings.saveMailTranslation({ mode: change.value }, userId, {
				version: change.version,
			});
		} else {
			const current = (await this.duplicates.read(userId)).find(
				(policy) => policy.scenario === change.scenario,
			);
			if (!current || current.version !== change.version)
				throw new ConflictException("判重设置已变化，请重新生成建议。");
			const input = customerDuplicatePolicy.parse(
				change.field === "emailMode"
					? { ...current, emailMode: change.value }
					: {
							...current,
							rules: { ...current.rules, [change.field]: change.value },
						},
			);
			await this.duplicates.save(userId, input);
		}
		return { applied: true as const };
	}
}
