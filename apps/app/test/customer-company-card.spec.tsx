import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomerCompanyCard } from "../components/crm/customer-company-card";
import { LanguageProvider } from "../lib/i18n";
import type { Language } from "../lib/i18n-core";

function render(language: Language) {
	return renderToStaticMarkup(
		<LanguageProvider initialLanguage={language}>
			<CustomerCompanyCard
				company={{
					name: "客户名称<script>bad()</script>",
					country: "Malaysia",
					industry: "邮件设置",
					website: "javascript:alert(1)",
					address: "   ",
				}}
			/>
		</LanguageProvider>,
	);
}

test("saved profile displays literal data with escaping and no external links", () => {
	const html = render("zh-Hant");
	expect(html).toContain("客户名称&lt;script&gt;bad()&lt;/script&gt;");
	expect(html).toContain("邮件设置");
	expect(html).not.toContain("<script>");
	expect(html).not.toContain("href=");
	expect(html).toContain("Malaysia");
});

test("missing fields stay unfilled and the local data boundary is explicit", () => {
	const html = render("en");
	expect(html).not.toContain("Not provided");
	expect(html).toContain("No external company matching");
	expect(html).not.toContain("Founded");
	expect(html).not.toContain("Employees");
	expect(html).not.toContain("Sales");
	expect(html).not.toContain("Address");
});

test("simplified and traditional card labels follow the chosen language", () => {
	expect(render("zh")).toContain("本地资料");
	expect(render("zh")).toContain("网站");
	expect(render("zh-Hant")).toContain("本地資料");
	expect(render("zh-Hant")).toContain("網站");
	expect(render("zh-Hant")).toContain("僅展示已儲存的客戶資料");
});
