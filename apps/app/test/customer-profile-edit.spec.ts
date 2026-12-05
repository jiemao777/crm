import { expect, test } from "bun:test";
import {
	type CustomerProfileCompanySource,
	type CustomerProfileCustomField,
	type CustomerProfileSource,
	customerProfileCustomPatch,
	customerProfileCustomValues,
	customerProfileDraft,
	customerProfileIsDirty,
	customerProfilePatch,
	customerProfileTypeOptions,
	customerProfileUpdate,
	customerProfileValues,
	isCustomerProfileType,
} from "../lib/customer-profile-edit";

const source: CustomerProfileSource = {
	name: "真实客户",
	shortName: null,
	customerNumber: "C001",
	domain: null,
	website: "https://example.test",
	industry: null,
	phone: null,
	email: null,
	fax: null,
	linkedinUrl: null,
	description: "原简介",
};

const company: CustomerProfileCompanySource = {
	...source,
	customerType: "LEAD",
	businessType: { id: "bt-1", name: "进口商" },
	customerStage: { id: "stage-1", name: "初步接洽", color: "#0A6AFF" },
	leadSource: "展会",
	country: "美国",
	city: "洛杉矶",
	owner: { id: "user-1" },
};

test("unchanged profile sends no fields and preserves empty values", () => {
	const initial = customerProfileValues(source);
	expect(initial.shortName).toBe("");
	expect(customerProfilePatch(initial, { ...initial })).toEqual({});
	expect(source.shortName).toBeNull();
});

test("profile patch contains only edited fields and never owners or classifications", () => {
	const initial = customerProfileValues(source);
	expect(
		customerProfilePatch(initial, {
			...initial,
			name: "  新名称  ",
			description: "新简介",
		}),
	).toEqual({ name: "新名称", description: "新简介" });
	expect(initial.name).toBe("真实客户");
});

test("clearing nullable fields uses null while unchanged null fields stay omitted", () => {
	const initial = customerProfileValues(source);
	expect(
		customerProfilePatch(initial, { ...initial, customerNumber: "" }),
	).toEqual({ customerNumber: null });
});

test("company name cannot be blank and business strings remain literal", () => {
	const initial = customerProfileValues(source);
	expect(() =>
		customerProfilePatch(initial, { ...initial, name: " \t " }),
	).toThrow("NAME_REQUIRED");
	expect(
		customerProfilePatch(initial, {
			...initial,
			description: "客戶 & literal <text>",
		}),
	).toEqual({ description: "客戶 & literal <text>" });
});

test("draft reads owner, classification and region from the record", () => {
	const draft = customerProfileDraft(company);
	expect(draft.customerType).toBe("LEAD");
	expect(draft.businessTypeId).toBe("bt-1");
	expect(draft.customerStageId).toBe("stage-1");
	expect(draft.leadSource).toBe("展会");
	expect(draft.country).toBe("美国");
	expect(draft.city).toBe("洛杉矶");
	expect(draft.ownerId).toBe("user-1");
	expect(draft.industry).toBe("");
});

test("an untouched draft sends nothing even when owner and classification are present", () => {
	const initial = customerProfileDraft(company);
	expect(
		customerProfileUpdate(initial, { ...initial }, { canAssignOwner: true }),
	).toEqual({});
	expect(
		customerProfileIsDirty(initial, { ...initial }, { canAssignOwner: true }),
	).toBe(false);
});

test("classification and region changes join the same single update payload", () => {
	const initial = customerProfileDraft(company);
	const patch = customerProfileUpdate(
		initial,
		{
			...initial,
			customerType: "CUSTOMER",
			businessTypeId: "",
			customerStageId: "stage-2",
			leadSource: "  线上  ",
			country: " 加拿大 ",
			city: "",
		},
		{ canAssignOwner: true },
	);
	expect(patch).toEqual({
		customerType: "CUSTOMER",
		businessTypeId: null,
		customerStageId: "stage-2",
		leadSource: "线上",
		country: "加拿大",
		city: "",
	});
});

test("owner moves only when the record allows assignment", () => {
	const initial = customerProfileDraft(company);
	const next = { ...initial, ownerId: "user-2" };
	expect(
		customerProfileUpdate(initial, next, { canAssignOwner: true }),
	).toEqual({
		ownerId: "user-2",
	});
	expect(
		customerProfileUpdate(initial, next, { canAssignOwner: false }),
	).toEqual({});
	expect(customerProfileIsDirty(initial, next, { canAssignOwner: false })).toBe(
		false,
	);
});

test("clearing the owner sends null rather than an empty string", () => {
	const initial = customerProfileDraft(company);
	expect(
		customerProfileUpdate(
			initial,
			{ ...initial, ownerId: "" },
			{ canAssignOwner: true },
		),
	).toEqual({ ownerId: null });
});

test("a blank name still blocks the combined update", () => {
	const initial = customerProfileDraft(company);
	expect(() =>
		customerProfileUpdate(
			initial,
			{ ...initial, name: "  ", ownerId: "user-2" },
			{ canAssignOwner: true },
		),
	).toThrow("NAME_REQUIRED");
});

test("the customer type guard accepts only the five stored values", () => {
	expect(isCustomerProfileType("BUYER")).toBe(true);
	expect(isCustomerProfileType("SUPPLIER")).toBe(false);
	expect(customerProfileTypeOptions).toHaveLength(5);
});

const customFields: CustomerProfileCustomField[] = [
	{ id: "f-text", name: "采购品类", type: "TEXT", required: true },
	{ id: "f-number", name: "年采购量", type: "NUMBER", required: false },
	{ id: "f-date", name: "验厂日期", type: "DATE", required: false },
];

test("custom field drafts keep stored numbers and blanks readable", () => {
	expect(
		customerProfileCustomValues(
			{ "f-text": "面料", "f-number": 1200, "f-date": null },
			customFields,
		),
	).toEqual({ "f-text": "面料", "f-number": "1200", "f-date": "" });
});

test("untouched custom fields add nothing to the update payload", () => {
	const initial = customerProfileCustomValues(
		{ "f-text": "面料", "f-number": 1200 },
		customFields,
	);
	expect(
		customerProfileCustomPatch(initial, { ...initial }, customFields),
	).toEqual({});
});

test("custom field patch keeps types and clears optional blanks", () => {
	const initial = customerProfileCustomValues(
		{ "f-text": "面料", "f-number": 1200, "f-date": "2026-01-31" },
		customFields,
	);
	expect(
		customerProfileCustomPatch(
			initial,
			{ ...initial, "f-text": "  辅料 ", "f-number": "1500.5", "f-date": "" },
			customFields,
		),
	).toEqual({ "f-text": "辅料", "f-number": 1500.5, "f-date": null });
});

test("required custom fields cannot be emptied and numbers stay numeric", () => {
	const initial = customerProfileCustomValues(
		{ "f-text": "面料", "f-number": 1200 },
		customFields,
	);
	expect(() =>
		customerProfileCustomPatch(
			initial,
			{ ...initial, "f-text": " " },
			customFields,
		),
	).toThrow("REQUIRED:采购品类");
	expect(() =>
		customerProfileCustomPatch(
			initial,
			{ ...initial, "f-number": "很多" },
			customFields,
		),
	).toThrow("NUMBER:年采购量");
});
