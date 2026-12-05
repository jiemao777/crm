import { afterAll, beforeAll, expect, test } from "bun:test";
import {
	type CustomerProfileCompanySource,
	customerProfileDraft,
} from "../lib/customer-profile-edit";
import {
	clearProfileEditSession,
	profileEditSignature,
	readProfileEditSession,
	writeProfileEditSession,
} from "../lib/customer-profile-edit-session";

const host = globalThis as unknown as { window?: unknown };

beforeAll(() => {
	host.window = {};
});

afterAll(() => {
	delete host.window;
});

const company: CustomerProfileCompanySource & { id: string } = {
	id: "company-1",
	name: "真实客户",
	shortName: null,
	customerNumber: null,
	domain: null,
	website: null,
	industry: null,
	phone: null,
	email: null,
	fax: null,
	linkedinUrl: null,
	description: null,
	customerType: "LEAD",
	businessType: null,
	customerStage: null,
	leadSource: null,
	country: null,
	city: null,
	owner: null,
};

test("a saved draft is restored for the same record and signature", () => {
	const initial = customerProfileDraft(company);
	const signature = profileEditSignature(initial);
	const draft = { ...initial, name: "未保存的新名称" };
	writeProfileEditSession({
		companyId: company.id,
		signature,
		initial,
		draft,
		customEdits: { "field-1": "草稿值" },
	});
	const restored = readProfileEditSession(company.id, signature);
	expect(restored?.draft.name).toBe("未保存的新名称");
	expect(restored?.customEdits).toEqual({ "field-1": "草稿值" });
	expect(restored?.initial.name).toBe("真实客户");
});

test("changed record data drops the stale draft instead of restoring it", () => {
	const initial = customerProfileDraft(company);
	const signature = profileEditSignature(initial);
	writeProfileEditSession({
		companyId: company.id,
		signature,
		initial,
		draft: { ...initial, name: "草稿" },
		customEdits: {},
	});
	const changed = profileEditSignature({
		...initial,
		name: "服务器上已改名",
	});
	expect(readProfileEditSession(company.id, changed)).toBeNull();
	expect(readProfileEditSession(company.id, signature)).toBeNull();
});

test("another record never inherits the open draft", () => {
	const initial = customerProfileDraft(company);
	const signature = profileEditSignature(initial);
	writeProfileEditSession({
		companyId: company.id,
		signature,
		initial,
		draft: initial,
		customEdits: {},
	});
	expect(readProfileEditSession("company-2", signature)).toBeNull();
});

test("closing the editor clears the stored draft", () => {
	const initial = customerProfileDraft(company);
	const signature = profileEditSignature(initial);
	writeProfileEditSession({
		companyId: company.id,
		signature,
		initial,
		draft: { ...initial, name: "草稿" },
		customEdits: {},
	});
	clearProfileEditSession(company.id);
	expect(readProfileEditSession(company.id, signature)).toBeNull();
});
