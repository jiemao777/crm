import { expect, test } from "bun:test";
import { CustomerTipItem } from "@crm/ui/components/customer-tip-item";
import { renderToStaticMarkup } from "react-dom/server";

test("tip messages preserve literal business text, metadata and the real action", () => {
	const html = renderToStaticMarkup(
		<ul>
			<CustomerTipItem
				label="待回复"
				title="<script>报价</script>"
				time="2026-10-18"
				action={<a href="/mail?thread=actual">查看邮件</a>}
			>
				客户 &amp; A
			</CustomerTipItem>
		</ul>,
	);
	expect(html).toContain('data-slot="customer-tip-item"');
	expect(html).toContain("&lt;script&gt;报价&lt;/script&gt;");
	expect(html).not.toContain("<script>");
	expect(html).toContain("2026-10-18");
	expect(html).toContain("/mail?thread=actual");
});
