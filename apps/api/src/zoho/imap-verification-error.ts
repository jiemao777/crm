import { BadRequestException } from "@nestjs/common";
import { imapTransientConnectionReason } from "../mail/imap-connection";

export type ImapVerificationStage = "connect" | "list" | "open";

export function imapVerificationError(
	error: unknown,
	stage: ImapVerificationStage,
) {
	if (error instanceof BadRequestException) return error;
	const field = (key: string) =>
		error && typeof error === "object" ? Reflect.get(error, key) : undefined;
	const code = field("code");
	const networkReason = imapTransientConnectionReason(code);
	const response = field("responseText");
	const text = typeof response === "string" ? response : "";
	let message: string;
	if (
		/imap.*(?:disabled|not enabled|not allowed)|(?:enable|disabled).*imap/i.test(
			text,
		)
	) {
		message =
			"IMAP 访问未启用或被邮箱服务商限制。请在邮箱服务商的账户设置中检查 IMAP 权限及套餐支持。";
	} else if (
		field("authenticationFailed") === true ||
		field("serverResponseCode") === "AUTHENTICATIONFAILED"
	) {
		message =
			"IMAP 登录被拒绝。请核对完整邮箱地址、应用专用密码和数据中心，并确认邮箱已开启 IMAP；这不一定是密码错误。";
	} else if (networkReason === "network_timeout") {
		message = "连接 IMAP 服务器超时。请检查服务器地址、端口及网络后重试。";
	} else if (
		networkReason === "network_error" ||
		["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ESOCKET"].includes(String(code))
	) {
		message =
			"无法连接 IMAP 服务器。请检查服务器地址、端口、加密方式及网络后重试。";
	} else if (
		[
			"CERT_HAS_EXPIRED",
			"DEPTH_ZERO_SELF_SIGNED_CERT",
			"ERR_TLS_CERT_ALTNAME_INVALID",
			"UNABLE_TO_VERIFY_LEAF_SIGNATURE",
		].includes(String(code))
	) {
		message =
			"IMAP 服务器证书验证失败。请核对服务器地址或联系邮箱服务商处理证书问题。";
	} else if (stage === "list") {
		message =
			"读取 IMAP 文件夹列表失败。服务器连接已通过，请检查邮箱的 IMAP 文件夹访问权限。";
	} else if (stage === "open") {
		message =
			"读取 IMAP 文件夹失败。邮箱登录和目录读取已通过，但服务器拒绝打开文件夹，请检查文件夹访问权限后重试。";
	} else {
		message =
			"IMAP 连接或登录未通过。请核对数据中心、应用专用密码和 IMAP 访问权限后重试。";
	}
	return new BadRequestException(message);
}
