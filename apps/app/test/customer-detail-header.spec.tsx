import { expect, test } from "bun:test";
import {
	CustomerRecordPageHeader,
	CustomerRecordProfileCard,
} from "@crm/ui/components/customer-record-page-header";
import { renderToStaticMarkup } from "react-dom/server";

const longName =
	"超长公司名称测试股份有限公司华东区进出口事业部与全球供应链中心";

test("a long customer name wraps in the page header instead of overflowing", () => {
	const html = renderToStaticMarkup(
		<CustomerRecordPageHeader
			title={longName}
			actions={<button type="button">编辑</button>}
		/>,
	);
	expect(html).toContain("wrap-anywhere");
	expect(html).toContain(longName);
	expect(html).toContain("min-w-0");
});

test("the profile card title wraps and the header keeps its actions", () => {
	const html = renderToStaticMarkup(
		<CustomerRecordProfileCard
			title={longName}
			titleAction={<button type="button">更多</button>}
			meta={[{ id: "country", content: "美国" }]}
		>
			<p>资料</p>
		</CustomerRecordProfileCard>,
	);
	expect(html).toContain("break-words");
	expect(html).toContain("更多");
	expect(html).toContain("美国");
});
