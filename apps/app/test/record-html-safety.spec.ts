import { expect, test } from "bun:test";
import { renderQuotationHtml } from "../components/crm/record-sheet/quotation-print-html";
import { DomainLink } from "../components/crm/record-sheet/record-parts";

test("quotation print output encodes every free-text field and preserves note line breaks", () => {
	const text = `</title><script>fixture</script>&"'`;
	const encoded =
		"&lt;/title&gt;&lt;script&gt;fixture&lt;/script&gt;&amp;&quot;&#39;";
	const html = renderQuotationHtml(
		{ name: text, inquiryNo: text, company: { name: text } },
		{
			quoteNumber: text,
			version: 1,
			currency: "USD",
			incoterm: text,
			originPort: text,
			destinationPort: text,
			paymentTerms: text,
			leadTimeDays: 5,
			validUntil: null,
			notes: `${text}\nSecond line`,
			subtotalCents: 250,
			totalCents: 250,
			items: [
				{
					id: "line",
					productName: text,
					sku: text,
					specification: text,
					quantity: 1,
					unit: text,
					unitPriceCents: 250,
				},
			],
		},
	);
	expect(html).not.toContain("<script>");
	expect(html.split(encoded)).toHaveLength(15);
	expect(html).toContain(`${encoded}<br/>Second line`);
	expect(html).toContain("$2.50");
});

test.each([
	"javascript:void(0)",
	"data:text/plain,fixture",
	"ftp://example.test",
	"/relative",
])("domain link suppresses %s", (website) =>
	expect(DomainLink({ website, domain: null })).toBeNull(),
);

test("domain link supports explicit HTTP and HTTPS and adds HTTPS to a domain", () => {
	expect(
		DomainLink({ website: "http://example.test/page", domain: null })?.props
			.href,
	).toBe("http://example.test/page");
	expect(
		DomainLink({ website: "https://example.test/page", domain: null })?.props
			.href,
	).toBe("https://example.test/page");
	expect(
		DomainLink({ website: null, domain: "example.test" })?.props.href,
	).toBe("https://example.test/");
});
