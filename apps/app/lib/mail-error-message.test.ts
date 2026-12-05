import { expect, test } from "bun:test";
import { mailErrorMessage } from "./mail-error-message";

test("Traditional known errors localize while unknown server content is preserved", () => {
	const error = new Error("Mail settings changed. Reload before saving.");
	expect(mailErrorMessage(error, "zh-Hant")).toBe(
		"郵件設置已被修改，請刷新後保存。",
	);
	expect(error.message).toBe("Mail settings changed. Reload before saving.");
	expect(mailErrorMessage(new Error("客户名称：没有读取权限"), "zh-Hant")).toBe(
		"客户名称：没有读取权限",
	);
});

test("localized mail conflicts retain their recovery instruction and original error", () => {
	const error = Object.assign(
		new Error("Mail settings changed. Reload before saving."),
		{ data: { code: "CONFLICT" } },
	);
	expect(mailErrorMessage(error, "zh")).toBe(
		"邮件设置已被修改，请刷新后保存。",
	);
	expect(mailErrorMessage(error, "en")).toBe(error.message);
	expect(error.data.code).toBe("CONFLICT");
	expect(error.message).toBe("Mail settings changed. Reload before saving.");
	expect(
		mailErrorMessage(
			{ message: "This image is still used by a saved signature or template." },
			"zh",
		),
	).toContain("请先移除引用");
});

test("unknown and already Chinese failures remain specific, with safe fallback for missing messages", () => {
	expect(
		mailErrorMessage(new Error("Unknown provider response 418"), "zh"),
	).toBe("Unknown provider response 418");
	expect(mailErrorMessage(new Error("没有读取权限"), "zh")).toBe(
		"没有读取权限",
	);
	expect(mailErrorMessage({ message: 404 }, "zh", "保存失败")).toBe("保存失败");
	expect(mailErrorMessage(null, "en")).toBe(
		"Mail operation failed. Try again.",
	);
	expect(mailErrorMessage("Quick text cannot be empty.", "zh")).toBe(
		"快速文本不能为空。",
	);
});
