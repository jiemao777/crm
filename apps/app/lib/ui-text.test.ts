import { expect, test } from "bun:test";
import {
	customerAnnualPurchaseOptions,
	customerPurchaseIntentOptions,
} from "@crm/db/customer-field-options";
import { localizeUiText } from "./ui-text";

test("static customer and mail labels select the requested Chinese writing system", () => {
	expect(localizeUiText("zh", "客户名称", "Customer name")).toBe("客户名称");
	expect(localizeUiText("zh-Hant", "客户名称", "Customer name")).toBe(
		"客戶名稱",
	);
	expect(localizeUiText("en", "客户名称", "Customer name")).toBe(
		"Customer name",
	);
	expect(localizeUiText("zh-Hant", "邮件设置", "Mail settings")).toBe(
		"郵件設置",
	);
});

test("interpolated customer names and mail content remain literal even when they equal catalog keys", () => {
	const customer = "客户名称";
	const content = "<p>邮件设置，客户名称，附件.pdf</p>";
	expect(
		localizeUiText("zh-Hant", {
			parts: ["客户名称", "邮件设置", ""],
			values: [customer, content],
		}),
	).toBe(`客戶名稱${customer}郵件設置${content}`);
	expect(customer).toBe("客户名称");
	expect(content).toBe("<p>邮件设置，客户名称，附件.pdf</p>");
});

test("unknown dynamic messages are preserved and English uses its own complete template", () => {
	const unknown = "客户名称：未知外部服务 418";
	expect(localizeUiText("zh-Hant", unknown)).toBe(unknown);
	expect(
		localizeUiText(
			"en",
			{ parts: ["客户名称", ""], values: [unknown] },
			`Customer: ${unknown}`,
		),
	).toBe(`Customer: ${unknown}`);
	expect(localizeUiText("zh-Hant", "constructor")).toBe("constructor");
});

test("structured UI messages retain interpolation order, empty parts and numeric zero", () => {
	expect(
		localizeUiText("zh-Hant", {
			parts: ["", "个会话", ""],
			values: [0, "客户名称"],
		}),
	).toBe("0個會話客户名称");
});

test("customer choice values remain stable while their display labels localize", () => {
	for (const options of [
		customerAnnualPurchaseOptions,
		customerPurchaseIntentOptions,
	]) {
		expect(options("zh-Hant").map((row) => row.value)).toEqual(
			options("zh").map((row) => row.value),
		);
		expect(options("en").map((row) => row.value)).toEqual(
			options("zh").map((row) => row.value),
		);
	}
	expect(customerAnnualPurchaseOptions("zh-Hant")[0]?.label).toBe("無採購額");
});
