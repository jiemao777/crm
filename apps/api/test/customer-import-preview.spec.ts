import { describe, expect, it } from "bun:test";
import { previewCustomerImport } from "../src/companies/customer-import-preview";

describe("customer import preview", () => {
	it("normalizes public template country names and codes and rejects unknown values", () => {
		const result = previewCustomerImport({
			csv: "Name,Country\nChinese,中国\nEnglish,China\nCode,chn\nKosovo,XKS\nTaiwan,TWN\nInvalid,unknown fixture",
			mapping: [
				{ field: "name", column: 0 },
				{ field: "country", column: 1 },
			],
		});
		expect(result.valid).toBe(5);
		expect(result.rows.map((row) => row.data?.country)).toEqual([
			"中国",
			"中国",
			"中国",
			"科索沃",
			"中国台湾",
			undefined,
		]);
		expect(
			result.rows[5]?.errors.some((error) => error.includes("国家地区")),
		).toBe(true);
	});
	it("preserves mapped company and contact details and rejects incompatible websites", () => {
		const mapping = [
			"name",
			"website",
			"country",
			"phone",
			"description",
			"contactFirstName",
			"contactTitle",
			"contactLinkedinUrl",
			"contactTwitterUrl",
		].map((field, column) => ({ field, column }));
		const result = previewCustomerImport({
			csv: 'Name,Website,Country,Phone,Notes,Contact,Title,LinkedIn,Twitter\nExample,example.test/path,中国,00123,"First\nSecond",Buyer,Manager,https://linkedin.com/in/fixture,https://twitter.com/fixture',
			mapping,
		});
		expect(result.valid).toBe(1);
		expect(result.rows[0]?.data).toMatchObject({
			domain: "example.test",
			website: "https://example.test/path",
			country: "中国",
			phone: "00123",
			description: "First\nSecond",
			contact: {
				firstName: "Buyer",
				title: "Manager",
				linkedinUrl: "https://linkedin.com/in/fixture",
				twitterUrl: "https://twitter.com/fixture",
			},
		});
		for (const website of [
			"javascript:alert(1)",
			"https://user:password@example.test",
			"https://other.test",
		]) {
			const invalid = previewCustomerImport({
				csv: `Name,Domain,Website\nExample,example.test,${website}`,
				mapping: [
					{ column: 0, field: "name" },
					{ column: 1, field: "domain" },
					{ column: 2, field: "website" },
				],
			});
			expect(invalid.valid).toBe(0);
		}
	});
	it("normalizes valid records and retains record numbers after blank records", () => {
		const result = previewCustomerImport({
			csv: "Name,Domain\n\nExample,https://www.example.test/path\n",
			mapping: [
				{ column: 0, field: "name" },
				{ column: 1, field: "domain" },
			],
		});
		expect(result.valid).toBe(1);
		expect(result.rows[0]).toMatchObject({
			recordNumber: 3,
			valid: true,
			data: { name: "Example", domain: "example.test", customerType: "LEAD" },
		});
	});
	it("reports malformed rows and leaves repeated identities for execution rules", () => {
		const result = previewCustomerImport({
			csv: "Name,Domain\nExample,example.test\nDuplicate,www.example.test\nMissing\nInvalid,invalid\n",
			mapping: [
				{ column: 0, field: "name" },
				{ column: 1, field: "domain" },
			],
		});
		expect(result.valid).toBe(2);
		expect(result.rows.slice(1).map((row) => row.valid)).toEqual([
			true,
			false,
			false,
		]);
		expect(result.rows[1]?.errors).toEqual([]);
		expect(result.rows[1]?.data?.domain).toBe("example.test");
	});
	it("requires a contact first name when contact fields are imported", () => {
		const result = previewCustomerImport({
			csv: "Name,Email\nExample,buyer@example.test\n",
			mapping: [
				{ column: 0, field: "name" },
				{ column: 1, field: "contactEmail" },
			],
		});
		expect(result.valid).toBe(0);
		expect(
			result.rows[0]?.errors.some((error) =>
				error.startsWith("contact.firstName:"),
			),
		).toBe(true);
	});
});
