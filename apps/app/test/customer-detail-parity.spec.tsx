import { describe, expect, test } from "bun:test";
import {
	CustomerDetailLayout,
	CustomerDetailTabBody,
} from "@crm/ui/components/customer-workspace";
import { renderToStaticMarkup } from "react-dom/server";
import { orderCustomerDetailTabs } from "@/lib/customer-detail-tabs";

describe("customer detail navigation", () => {
	test("puts activity first without renaming deep-link identities", () => {
		const tabs = [
			"overview",
			"contacts",
			"deals",
			"activity",
			"agent",
			"research",
			"documents",
			"tips",
			"custom-fields",
			"history",
			"analytics",
		].map((value) => ({ value, content: value }));
		const ordered = orderCustomerDetailTabs(tabs);
		expect(ordered.map((tab) => tab.value)).toEqual([
			"activity",
			"overview",
			"deals",
			"tips",
			"research",
			"analytics",
			"documents",
			"history",
			"agent",
			"contacts",
			"custom-fields",
		]);
		expect(tabs[0]?.value).toBe("overview");
		for (const tab of tabs)
			expect(ordered.find((item) => item.value === tab.value)).toBe(tab);
	});

	test("retains additional capabilities after the reference tabs", () => {
		expect(
			orderCustomerDetailTabs([
				{ value: "extra" },
				{ value: "history" },
				{ value: "other" },
			]).map((tab) => tab.value),
		).toEqual(["history", "extra", "other"]);
	});
});

describe("customer detail surfaces", () => {
	test("gives Tips one outer gutter and a scrollable spaced body", () => {
		const html = renderToStaticMarkup(
			<CustomerDetailTabBody>
				<section>资料</section>
				<section>Tips</section>
			</CustomerDetailTabBody>,
		);
		expect(html).toContain('data-slot="customer-detail-tab-body"');
		expect(html).toContain("p-4");
		expect(html).toContain("gap-4");
		expect(html).toContain("overflow-y-auto");
		expect(html).toContain("[&amp;&gt;*]:shrink-0");
	});
	test("widens desktop profile to the supplied reference without shrinking the tablet column", () => {
		const html = renderToStaticMarkup(
			<CustomerDetailLayout
				surface="page"
				summaryLabel="Summary"
				profile={<p>Profile</p>}
				sidebar={<p>Contacts</p>}
			>
				<p>Activity</p>
			</CustomerDetailLayout>,
		);
		expect(html).toContain(
			"lg:grid-cols-[minmax(20rem,26.5rem)_minmax(0,1fr)]",
		);
		expect(html).not.toContain("xl:grid-cols");
		expect(html.indexOf("Profile")).toBeLessThan(html.indexOf("Contacts"));
		expect(html.indexOf("Contacts")).toBeLessThan(html.indexOf("Activity"));
	});

	test("keeps the cross-record sheet compact and expandable on phones", () => {
		const html = renderToStaticMarkup(
			<CustomerDetailLayout summaryLabel="Summary" sidebar={<p>Contacts</p>}>
				<p>Activity</p>
			</CustomerDetailLayout>,
		);
		expect(html).not.toContain("xl:grid-cols");
		expect(html).toContain("<summary");
		expect(html).toContain("lg:w-72");
	});
});
