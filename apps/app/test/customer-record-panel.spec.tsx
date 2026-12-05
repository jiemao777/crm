import { expect, test } from "bun:test";
import { CustomerRecordPanel } from "@crm/ui/components/customer-record-panel";
import { renderToStaticMarkup } from "react-dom/server";
import { DetailSheetSection } from "@/components/detail-sheet";

test("profile sections use initially open native disclosures without losing their fields", () => {
	const html = renderToStaticMarkup(
		<DetailSheetSection collapsible title="系统信息">
			<span>创建时间</span>
		</DetailSheetSection>,
	);
	expect(html).toContain("<details");
	expect(html).toContain('open=""');
	expect(html).toContain('data-slot="record-section-summary"');
	expect(html).toContain("创建时间");
});

for (const kind of [
	"profile",
	"business",
	"tips",
	"documents",
	"history",
	"research",
] as const) {
	test(`customer ${kind} panel has an explicit styling boundary and preserves children`, () => {
		const html = renderToStaticMarkup(
			<CustomerRecordPanel kind={kind}>
				<button type="button">真实操作</button>
			</CustomerRecordPanel>,
		);
		expect(html).toContain('data-slot="customer-record-panel"');
		expect(html).toContain(`data-kind="${kind}"`);
		expect(html).toContain("真实操作");
	});
}
