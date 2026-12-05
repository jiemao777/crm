import { expect, test } from "bun:test";
import { previewCustomerImport } from "../src/companies/customer-import-preview";
import {
	contactCreateInput,
	contactUpdateArgs,
} from "../src/contacts/contacts.contracts";

test("contact import details preserve separate multiline notes and reject unsafe links and incomplete contacts", () => {
	const mapping = [
		{ field: "name", column: 0 },
		{ field: "contactFirstName", column: 1 },
		{ field: "contactFacebookUrl", column: 2 },
		{ field: "contactGender", column: 3 },
		{ field: "contactNotes", column: 4 },
	];
	const result = previewCustomerImport({
		csv: 'Name,Contact,Facebook,Gender,Notes\nFixture,Buyer,https://facebook.com/fixture,男,"First\nSecond"',
		mapping,
	});
	expect(result.valid).toBe(1);
	expect(result.rows[0]?.data?.contact).toMatchObject({
		facebookUrl: "https://facebook.com/fixture",
		gender: "男",
		notes: "First\nSecond",
	});
	for (const facebookUrl of [
		"javascript:alert(1)",
		"https://user:password@facebook.com/fixture",
		"invalid",
	])
		expect(
			contactUpdateArgs.safeParse({ id: "fixture", data: { facebookUrl } })
				.success,
		).toBe(false);
	expect(
		contactUpdateArgs.parse({
			id: "fixture",
			data: { facebookUrl: "", gender: "", notes: "" },
		}).data,
	).toMatchObject({ facebookUrl: "", gender: "", notes: "" });
	expect(
		contactUpdateArgs.safeParse({
			id: "fixture",
			data: { notes: "x".repeat(10001) },
		}).success,
	).toBe(false);
	expect(
		previewCustomerImport({
			csv: "Name,Notes\nFixture,Contact-only notes",
			mapping: [
				{ field: "name", column: 0 },
				{ field: "contactNotes", column: 1 },
			],
		}).valid,
	).toBe(0);
});

test("nickname inputs preserve unset, explicit empty and legacy-null values", () => {
	expect(
		contactCreateInput.parse({ email: "unnamed@fixture.invalid", nickname: "" })
			.firstName,
	).toBe("");
	expect(contactCreateInput.safeParse({ nickname: "Alias" }).success).toBe(
		false,
	);
	expect(
		contactCreateInput.safeParse({ firstName: "  ", email: "not-an-email" })
			.success,
	).toBe(false);
	expect(
		contactCreateInput.parse({ firstName: "Ada" }).nickname,
	).toBeUndefined();
	expect(
		contactCreateInput.parse({ firstName: "Ada", nickname: "  Alias  " })
			.nickname,
	).toBe("Alias");
	expect(
		contactUpdateArgs.parse({ id: "fixture", data: { nickname: "  " } }).data
			.nickname,
	).toBe("");
	expect(
		contactUpdateArgs.parse({ id: "fixture", data: { nickname: null } }).data
			.nickname,
	).toBeNull();
	expect(
		contactUpdateArgs.safeParse({
			id: "fixture",
			data: { nickname: "x".repeat(201) },
		}).success,
	).toBe(false);
});
