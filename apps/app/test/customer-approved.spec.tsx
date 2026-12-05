import { expect, test } from "bun:test";
import {
	CustomerProfile,
	CustomerReminderEmpty,
	CustomerVisualSurface,
} from "@crm/ui/components/customer-approved";
import { renderToStaticMarkup } from "react-dom/server";

test("approved profile keeps semantic labels and escapes business values", () => {
	const html = renderToStaticMarkup(
		<CustomerProfile
			title="企业信息"
			source="本地资料"
			description="已保存"
			fields={[
				{ label: "客户名称", value: "<sample>" },
				{ label: "国家", value: "未填写" },
			]}
		/>,
	);
	expect(html).toContain("<dl>");
	expect(html).toContain("<dt>国家</dt>");
	expect(html).toContain("&lt;sample&gt;");
	expect(html).not.toContain("荷兰");
});

test("reminder empty states retain distinct meaning and refresh action", () => {
	const html = renderToStaticMarkup(
		<CustomerReminderEmpty
			title="邮件未读提醒"
			description="暂无未打开的追踪邮件"
			tone="unopened"
			action={<button type="button">刷新</button>}
		/>,
	);
	expect(html).toContain('data-tone="unopened"');
	expect(html).toContain("追踪邮件");
	expect(html).toContain('<button type="button">刷新</button>');
});

test("approved visual surface is opt in", () => {
	expect(
		renderToStaticMarkup(
			<CustomerVisualSurface>客户列表</CustomerVisualSurface>,
		),
	).toContain('data-customer-design="approved"');
});
