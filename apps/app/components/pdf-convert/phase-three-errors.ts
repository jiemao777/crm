export const PHASE_THREE_ERROR_CODES = [
	"CONVERT_UNAVAILABLE",
	"CONVERT_BUSY",
	"CONVERT_FAILED",
	"CONVERT_TIMEOUT",
	"CONVERT_JOB_NOT_FOUND",
	"CONVERT_CANCELLED",
	"OFFICE_UNSUPPORTED_TYPE",
	"OFFICE_TOO_LARGE",
	"PDF_WRONG_PASSWORD",
	"PASSWORD_REQUIRED",
	"PAGE_RANGE_INVALID",
	"ARTIFACT_NOT_FOUND",
	"ARTIFACT_EXPIRED",
	"FILE_CHANGED",
	"FILE_NOT_FOUND",
	"NOT_A_PDF",
	"PDF_ENCRYPTED",
	"PDF_DAMAGED",
	"PDF_TOO_LARGE",
	"TOO_MANY_PAGES",
	"PDF_TOOL_DISABLED",
	"SOURCE_FORBIDDEN",
] as const;

export type PhaseThreeErrorCode = (typeof PHASE_THREE_ERROR_CODES)[number];

const FALLBACK_MESSAGE = "操作失败，请重试。";

const PHASE_THREE_ERROR_MESSAGES: Record<PhaseThreeErrorCode, string> = {
	CONVERT_UNAVAILABLE: "格式转换服务当前不可用，请稍后再试。",
	CONVERT_BUSY: "转换任务较多，请稍后再试。",
	CONVERT_FAILED: "转换失败，请重试或更换文件。",
	CONVERT_TIMEOUT: "转换超时，请稍后重试。",
	CONVERT_JOB_NOT_FOUND: "找不到该转换任务，可能已过期。",
	CONVERT_CANCELLED: "转换任务已取消。",
	OFFICE_UNSUPPORTED_TYPE:
		"仅支持 Word、Excel 和 PowerPoint 文件（.docx/.doc/.xlsx/.xls/.pptx/.ppt）。",
	OFFICE_TOO_LARGE: "Office 文件不能超过 30 MB，请压缩后重试。",
	PDF_WRONG_PASSWORD: "密码不正确，请重新输入。",
	PASSWORD_REQUIRED: "请输入密码。",
	PAGE_RANGE_INVALID: "页码范围无效，请检查后重试。",
	ARTIFACT_NOT_FOUND: "转换结果不存在，可能已过期。",
	ARTIFACT_EXPIRED: "转换结果已超过 30 分钟保留期，请重新转换。",
	FILE_CHANGED: "文件内容已变化，请重新选择文件。",
	FILE_NOT_FOUND: "文件不存在或已被删除。",
	NOT_A_PDF: "文件不是有效的 PDF。",
	PDF_ENCRYPTED: "该 PDF 已加密，请先移除密码。",
	PDF_DAMAGED: "PDF 文件已损坏，无法处理。",
	PDF_TOO_LARGE: "文件超过大小上限，请压缩后重试。",
	TOO_MANY_PAGES: "PDF 页数超过处理上限。",
	PDF_TOOL_DISABLED: "PDF 工具当前不可用，请联系管理员。",
	SOURCE_FORBIDDEN: "无权访问该文件。",
};

export function phaseThreeErrorMessage(
	code: PhaseThreeErrorCode | string | null | undefined,
): string {
	if (!code) return FALLBACK_MESSAGE;
	if (Object.hasOwn(PHASE_THREE_ERROR_MESSAGES, code))
		return PHASE_THREE_ERROR_MESSAGES[code as PhaseThreeErrorCode];
	return FALLBACK_MESSAGE;
}

function errorCodeIn(error: unknown, depth = 0): PhaseThreeErrorCode | null {
	if (!error || typeof error !== "object" || depth > 3) return null;
	if ("code" in error) {
		const value = error.code;
		if (typeof value === "string") {
			const code = PHASE_THREE_ERROR_CODES.find((item) => item === value);
			if (code) return code;
		}
	}
	for (const key of ["data", "cause", "shape"] as const) {
		if (!(key in error)) continue;
		const code = errorCodeIn(
			(error as Record<string, unknown>)[key],
			depth + 1,
		);
		if (code) return code;
	}
	return null;
}

export function phaseThreeErrorMessageFromError(error: unknown): string {
	const code = errorCodeIn(error);
	if (code) return phaseThreeErrorMessage(code);
	const message =
		error instanceof Error
			? error.message
			: typeof error === "string"
				? error
				: error &&
						typeof error === "object" &&
						"message" in error &&
						typeof error.message === "string"
					? error.message
					: "";
	const exact = PHASE_THREE_ERROR_CODES.find((value) => value === message);
	if (exact) return phaseThreeErrorMessage(exact);
	const embedded = PHASE_THREE_ERROR_CODES.find((value) =>
		message.includes(value),
	);
	return embedded ? phaseThreeErrorMessage(embedded) : FALLBACK_MESSAGE;
}
