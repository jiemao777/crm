import { localizeUiText } from "@/lib/ui-text";
import type { Language } from "./i18n-core";

const chineseMessages: Record<string, string> = {
	"Template not found.": "模板不存在或无法读取。",
	"The signature changed. Reopen it before saving.":
		"签名已被修改，请重新打开后保存。",
	"The signature changed. Refresh before removing it.":
		"签名已被修改，请刷新后删除。",
	"Signatures support only the senderName placeholder.":
		"签名仅支持 senderName 发件人姓名占位符。",
	"Only an owner or admin can maintain team templates.":
		"仅工作区所有者或管理员可以维护团队模板。",
	"Confirm that this template and its images will be readable by all workspace members.":
		"请确认允许工作区所有成员读取此模板及其图片。",
	"The template changed. Reopen it before saving.":
		"模板已被修改，请重新打开后保存。",
	"Only an owner or admin can remove team templates.":
		"仅工作区所有者或管理员可以删除团队模板。",
	"The template changed. Refresh before removing it.":
		"模板已被修改，请刷新后删除。",
	"Signature and template images must be 2 MiB or smaller.":
		"签名和模板中的每张图片不能超过 2 MiB。",
	"Team images require admin permission and explicit sharing confirmation.":
		"团队图片需要管理员权限，并明确确认共享。",
	"Library image not found.": "素材库图片不存在或无法读取。",
	"Only an owner or admin can remove team images.":
		"仅工作区所有者或管理员可以删除团队图片。",
	"This image is still used by a saved signature or template.":
		"此图片仍被已保存的签名或模板使用，请先移除引用。",
	"Signatures and templates may reference at most 100 images.":
		"签名和模板最多可以引用 100 张图片。",
	"A template or signature image is unavailable.":
		"模板或签名中的图片已不可用。",
	"A template or signature image is unavailable or not readable.":
		"模板或签名中的图片不可用或没有读取权限。",
	"Mail library image storage exceeds 20 MiB or 100 images. Remove unused images before uploading more.":
		"邮件素材库图片超过 20 MiB 或 100 张的上限，请先删除未使用的图片。",
	"Invalid mail library content.": "邮件素材库内容无效，请检查后重试。",
	"Invalid new mail notification window.":
		"新邮件提醒的时间范围无效，请刷新后重试。",
	"Invalid desktop notification window.":
		"桌面通知的时间范围无效，请刷新后重试。",
	"Mail preference values are invalid.": "邮件偏好设置无效，请检查输入。",
	"Remove an unused mailbox preference before adding another.":
		"请先移除未使用的邮箱偏好，再添加新的偏好。",
	"Quick text not found.": "快速文本不存在或无法读取。",
	"Quick text cannot be empty.": "快速文本不能为空。",
	"Remove an unused quick text before adding another.":
		"请先删除未使用的快速文本，再添加新的文本。",
	"Quick text changed. Reopen it before removing it.":
		"快速文本已被修改，请重新打开后删除。",
	"Saved mail preferences are invalid. Contact the workspace administrator.":
		"已保存的邮件偏好无效，请联系工作区管理员。",
	"Mailbox account not found.": "邮箱账户不存在或无法读取。",
	"Mail settings changed. Reload before saving.":
		"邮件设置已被修改，请刷新后保存。",
	"Choose your own connected mailbox that can send mail.":
		"请选择你自己已连接且具备发信能力的邮箱。",
};

export function mailErrorMessage(
	error: unknown,
	language: Language,
	fallback?: string,
) {
	const message =
		typeof error === "string"
			? error
			: error &&
					typeof error === "object" &&
					"message" in error &&
					typeof error.message === "string"
				? error.message
				: (fallback ??
					(language !== "en"
						? localizeUiText(language, "邮件操作失败，请重试。")
						: "Mail operation failed. Try again."));
	const known = chineseMessages[message];
	return language !== "en" && known ? localizeUiText(language, known) : message;
}
