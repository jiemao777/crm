import { expect, test } from "bun:test";
import {
	formatByteSize,
	formatCompressionSummary,
	isPdfConvertResult,
	type PdfConvertJob,
	parsePageRanges,
	validateDecryptPassword,
	validateEncryptPasswords,
	validateOfficeFile,
} from "../phase-three-client";
import {
	PHASE_THREE_ERROR_CODES,
	phaseThreeErrorMessage,
	phaseThreeErrorMessageFromError,
} from "../phase-three-errors";

const MB = 1024 * 1024;

test("页码范围留空代表全部页，并解析为去重排序的 0-based 页码", () => {
	expect(parsePageRanges("", 5)).toEqual({ pages: [0, 1, 2, 3, 4] });
	expect(parsePageRanges("   ", 3)).toEqual({ pages: [0, 1, 2] });
	expect(parsePageRanges("1-3, 5, 8-10", 10)).toEqual({
		pages: [0, 1, 2, 4, 7, 8, 9],
	});
	expect(parsePageRanges("5, 1-2, 2", 10)).toEqual({ pages: [0, 1, 4] });
	expect(parsePageRanges("1 - 3", 5)).toEqual({ pages: [0, 1, 2] });
	expect(parsePageRanges("1，3", 5)).toEqual({ pages: [0, 2] });
	expect(parsePageRanges("10", 10)).toEqual({ pages: [9] });
});

test("页码范围拒绝越界、倒序、零页码和无效格式", () => {
	expect(parsePageRanges("0", 10)).toEqual({
		error: "页码必须是大于 0 的整数。",
	});
	expect(parsePageRanges("4-2", 10)).toEqual({
		error: "起始页码不能大于结束页码。",
	});
	expect(parsePageRanges("11", 10)).toEqual({
		error: "页码超出文件范围（共 10 页）。",
	});
	expect(parsePageRanges("1-11", 10)).toEqual({
		error: "页码超出文件范围（共 10 页）。",
	});
	for (const input of ["abc", "1,,2", "1-3-5", "-1", "1 2"])
		expect("error" in parsePageRanges(input, 10)).toBe(true);
	expect("error" in parsePageRanges("1", 0)).toBe(true);
});

test("字节大小按 B、KB、MB、GB 显示并保留合理小数", () => {
	expect(formatByteSize(0)).toBe("0 B");
	expect(formatByteSize(512)).toBe("512 B");
	expect(formatByteSize(1023)).toBe("1023 B");
	expect(formatByteSize(1024)).toBe("1 KB");
	expect(formatByteSize(1536)).toBe("1.5 KB");
	expect(formatByteSize(MB)).toBe("1 MB");
	expect(formatByteSize(1.25 * MB)).toBe("1.3 MB");
	expect(formatByteSize(12.5 * MB)).toBe("12.5 MB");
	expect(formatByteSize(1024 * MB)).toBe("1 GB");
	expect(formatByteSize(-1)).toBe("0 B");
	expect(formatByteSize(Number.NaN)).toBe("0 B");
	expect(formatByteSize(Number.POSITIVE_INFINITY)).toBe("0 B");
});

test("压缩摘要同时给出前后体积、节省量和节省比例", () => {
	expect(formatCompressionSummary(10 * MB, 6 * MB)).toBe(
		"原始大小 10 MB，压缩后 6 MB，节省 4 MB（40%）",
	);
	expect(formatCompressionSummary(3 * MB, 2 * MB)).toBe(
		"原始大小 3 MB，压缩后 2 MB，节省 1 MB（33.3%）",
	);
	expect(formatCompressionSummary(10 * MB, 10 * MB)).toBe(
		"原始大小 10 MB，压缩后 10 MB，体积未减小。",
	);
	expect(formatCompressionSummary(2 * MB, 3 * MB)).toBe(
		"原始大小 2 MB，压缩后 3 MB，体积未减小。",
	);
	expect(formatCompressionSummary(0, 100)).toBe("暂无法计算压缩效果。");
	expect(formatCompressionSummary(100, -1)).toBe("暂无法计算压缩效果。");
});

test("Office 上传校验扩展名、空文件和 30 MB 上限", () => {
	for (const extension of [".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt"])
		expect(
			validateOfficeFile({ name: `报价单${extension}`, size: 1024 }),
		).toBeNull();
	expect(validateOfficeFile({ name: "REPORT.PPTX", size: 1024 })).toBeNull();
	expect(validateOfficeFile({ name: "report.pdf", size: 1024 })).toContain(
		"仅支持",
	);
	expect(validateOfficeFile({ name: "report.docx.exe", size: 1024 })).toContain(
		"仅支持",
	);
	expect(validateOfficeFile({ name: "", size: 1024 })).toBe(
		"请选择要转换的文件。",
	);
	expect(validateOfficeFile({ name: "empty.docx", size: 0 })).toBe(
		"文件内容为空，请重新选择。",
	);
	expect(validateOfficeFile({ name: "large.docx", size: 30 * MB })).toBeNull();
	expect(
		validateOfficeFile({ name: "large.docx", size: 30 * MB + 1 }),
	).toContain("30 MB");
});

test("加密密码要求打开密码必填、确认一致且不超过长度上限", () => {
	expect(
		validateEncryptPasswords({
			openPassword: "secret",
			permissionsPassword: "owner",
			confirmPassword: "secret",
		}),
	).toBeNull();
	expect(
		validateEncryptPasswords({
			openPassword: "secret",
			confirmPassword: "secret",
		}),
	).toBeNull();
	expect(
		validateEncryptPasswords({
			openPassword: "",
			confirmPassword: "",
		}),
	).toBe("请输入打开密码。");
	expect(
		validateEncryptPasswords({
			openPassword: "secret",
			confirmPassword: "different",
		}),
	).toBe("两次输入的打开密码不一致。");
	expect(
		validateEncryptPasswords({
			openPassword: "a".repeat(129),
			confirmPassword: "a".repeat(129),
		}),
	).toContain("128");
	expect(
		validateEncryptPasswords({
			openPassword: "secret",
			permissionsPassword: "b".repeat(129),
			confirmPassword: "secret",
		}),
	).toContain("权限密码");
});

test("解密密码允许留空，但拒绝超长输入", () => {
	expect(validateDecryptPassword("")).toBeNull();
	expect(validateDecryptPassword("secret")).toBeNull();
	expect(validateDecryptPassword("a".repeat(128))).toBeNull();
	expect(validateDecryptPassword("a".repeat(129))).toContain("128");
});

test("所有第 3 期错误码都有独立的中文提示并提供回退", () => {
	const messages = PHASE_THREE_ERROR_CODES.map((code) =>
		phaseThreeErrorMessage(code),
	);
	expect(new Set(messages).size).toBe(PHASE_THREE_ERROR_CODES.length);
	for (const message of messages) {
		expect(message.length).toBeGreaterThan(0);
		expect(message).not.toBe(phaseThreeErrorMessage("UNKNOWN"));
	}
	expect(phaseThreeErrorMessage("PDF_WRONG_PASSWORD")).toContain("密码不正确");
	expect(phaseThreeErrorMessage("CONVERT_BUSY")).toContain("稍后再试");
	expect(phaseThreeErrorMessage(undefined)).toBe("操作失败，请重试。");
	expect(phaseThreeErrorMessage("SOMETHING_ELSE")).toBe("操作失败，请重试。");
	expect(
		phaseThreeErrorMessageFromError(new Error("PDF_WRONG_PASSWORD")),
	).toContain("密码不正确");
	expect(
		phaseThreeErrorMessageFromError({ data: { code: "FILE_CHANGED" } }),
	).toContain("文件内容已变化");
	expect(
		phaseThreeErrorMessageFromError(new Error("TRPCError: PAGE_RANGE_INVALID")),
	).toContain("页码范围");
	expect(phaseThreeErrorMessageFromError(null)).toBe("操作失败，请重试。");
});

test("PDF 结果判定结合类型、文件名和内容类型", () => {
	const base: PdfConvertJob = {
		jobId: "job",
		kind: "compress",
		status: "completed",
		sourceName: "合同.pdf",
		createdAt: "2026-01-01T00:00:00.000Z",
	};
	expect(isPdfConvertResult(base)).toBe(true);
	expect(
		isPdfConvertResult({
			...base,
			kind: "exportImages",
			artifactContentType: "application/pdf",
		}),
	).toBe(true);
	expect(
		isPdfConvertResult({
			...base,
			kind: "exportImages",
			artifactName: "页面.zip",
			artifactContentType: "application/zip",
		}),
	).toBe(false);
	expect(
		isPdfConvertResult({
			...base,
			kind: "pdfToDocx",
			resultFileName: "合同.docx",
			artifactContentType:
				"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		}),
	).toBe(false);
	expect(
		isPdfConvertResult({
			...base,
			kind: "officeToPdf",
			artifactName: "报价单.pdf",
		}),
	).toBe(true);
});
