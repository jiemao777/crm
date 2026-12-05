import { expect, test } from "bun:test";
import { SheetHeader } from "@crm/ui/components/sheet";
import { renderToStaticMarkup } from "react-dom/server";

test("customer drawer header grows with wrapped actions without clipping its title", () => {
	const html = renderToStaticMarkup(
		<SheetHeader expanded>
			<h2>客户详情</h2>
			<div>编辑 写邮件 打开完整详情</div>
		</SheetHeader>,
	);
	expect(html).toContain("h-auto");
	expect(html).toContain("shrink-0");
	expect(html).not.toContain("h-14");
	expect(html).not.toContain("expanded=");
});

test("other sheet headers retain the existing fixed height", () => {
	expect(renderToStaticMarkup(<SheetHeader>标题</SheetHeader>)).toContain(
		"h-14",
	);
});
