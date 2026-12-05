import type { Language } from "./i18n-core";

const tasks = [
	[
		"reply",
		"辅助回复",
		"輔助回覆",
		"Reply assistance",
		"请根据以下客户来信起草回复，保留真实事实，不直接发送邮件：",
		"Draft a reply to the following customer message using verified facts. Do not send it:",
	],
	[
		"advice",
		"沟通建议",
		"溝通建議",
		"Communication advice",
		"请根据以下客户情况和沟通记录，给出下一步沟通建议并注明依据：",
		"Suggest next steps based on the following customer context and communication, citing evidence:",
	],
	[
		"polish",
		"沟通润色",
		"溝通潤色",
		"Polish text",
		"请润色以下沟通内容，保留原意，不添加未经确认的承诺：",
		"Polish the following message without changing its meaning or adding unconfirmed commitments:",
	],
	[
		"customer",
		"AI 新建客户",
		"AI 新建客戶",
		"Create customer with AI",
		"请从以下资料提取客户信息，先展示建档建议和来源，待我确认后再创建：",
		"Extract customer details from the following information. Show a proposed record and sources, and wait for my confirmation before creating it:",
	],
	[
		"followup",
		"写跟进",
		"寫跟進",
		"Write follow-up",
		"请将以下沟通内容整理为客户跟进记录草稿，区分事实、待办和待确认事项：",
		"Turn the following communication into a follow-up draft, separating facts, next actions and unconfirmed details:",
	],
	[
		"mail",
		"邮件创作",
		"郵件創作",
		"Compose email",
		"请根据以下需求起草邮件主题与正文，仅生成草稿，不发送：",
		"Draft an email subject and body based on these requirements. Do not send:",
	],
	["usage", "AI 使用效果", "AI 使用效果", "AI usage", "", ""],
	[
		"settings",
		"智能配置",
		"智慧配置",
		"Smart setup",
		"请根据当前工作区资料提出 CRM 配置建议，说明依据，未经确认不要修改任何配置：",
		"Recommend CRM configuration based on the workspace information, explain your evidence, and do not change settings without confirmation:",
	],
] as const;

export type AssistantTaskId = (typeof tasks)[number][0];

export function assistantTasks(language: Language) {
	return tasks.map(([id, zh, hant, en, promptZh, promptEn]) => ({
		id,
		label: language === "en" ? en : language === "zh-Hant" ? hant : zh,
		prompt: language === "en" ? promptEn : promptZh,
	}));
}

export function assistantText(
	language: Language,
	zh: string,
	en: string,
	hant = zh,
) {
	return language === "en" ? en : language === "zh-Hant" ? hant : zh;
}

export const ASSISTANT_FILE_LIMIT = 5 * 1024 * 1024;
export const ASSISTANT_FILE_COUNT = 5;

export function assistantFileError(
	files: readonly Pick<File, "size" | "type">[],
) {
	if (files.length > ASSISTANT_FILE_COUNT) return "count";
	if (files.reduce((size, file) => size + file.size, 0) > ASSISTANT_FILE_LIMIT)
		return "size";
	if (
		files.some(
			(file) =>
				![
					"application/pdf",
					"text/plain",
					"text/csv",
					"image/png",
					"image/jpeg",
					"image/webp",
				].includes(file.type),
		)
	)
		return "type";
	return null;
}
