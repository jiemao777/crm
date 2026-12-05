import { expect, test } from "bun:test";
import { CustomerMailHistoryItem } from "@crm/ui/components/customer-mail-history";
import { renderToStaticMarkup } from "react-dom/server";

test("historical mail starts collapsed without mounting body or attachment images", () => {
	const html = renderToStaticMarkup(
		<CustomerMailHistoryItem
			time="2026年10月2日"
			direction="收到"
			summary="询价回复"
		>
			<p>完整正文</p>
			<img src="/private-attachment" alt="附件" />
		</CustomerMailHistoryItem>,
	);
	expect(html).toContain('aria-expanded="false"');
	expect(html).toContain("aria-controls=");
	expect(html).toContain("询价回复");
	expect(html).not.toContain("完整正文");
	expect(html).not.toContain("/private-attachment");
});

test("history summaries escape mail content and retain full accessible text", () => {
	const html = renderToStaticMarkup(
		<CustomerMailHistoryItem
			time="2026"
			direction="发送"
			summary="<script>邮件摘要</script>"
		>
			正文
		</CustomerMailHistoryItem>,
	);
	expect(html).toContain("&lt;script&gt;邮件摘要&lt;/script&gt;");
	expect(html).not.toContain("<script>");
	expect(html).toContain('type="button"');
});
