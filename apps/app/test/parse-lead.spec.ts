import { describe, expect, it } from "bun:test";
import {
	explicitLeadSource,
	matchLeadSourceOption,
	parseLeadText,
	resolveLeadCompanyName,
	resolveLeadContact,
	splitLeadPhone,
} from "../lib/parse-lead";
import {
	bilingualCompanyName,
	bilingualContactName,
	bilingualLead,
	bilingualLeadWithoutCompany,
} from "./fixtures/bilingual-lead";

describe("parseLeadText", () => {
	it("extracts company and contact fields from labelled inquiry text", () => {
		const parsed = parseLeadText(`
Company: Acme Imports
Name: Jane Doe
Email: JANE@ACME.COM
Phone: +1 415 555 0199
Website: https://www.acme.com
Project details: Looking for borosilicate tubing for laboratory equipment.
`);

		expect(parsed.name).toBe("Acme Imports");
		expect(parsed.personName).toBe("Jane Doe");
		expect(parsed.email).toBe("jane@acme.com");
		expect(parsed.phone).toBe("+1 415 555 0199");
		expect(parsed.domain).toBe("acme.com");
		expect(parsed.productInterest).toContain("Looking for borosilicate");
	});

	it("extracts an email and phone from a signature without guessing a name", () => {
		const parsed = parseLeadText(`
Please quote 500 units.
alex.chen@northstar.io
+86 138 0013 8000
`);

		expect(parsed.name).toBe("");
		expect(parsed.personName).toBeNull();
		expect(parsed.email).toBe("alex.chen@northstar.io");
		expect(parsed.phone).toBe("+86 138 0013 8000");
		expect(parsed.domain).toBe("northstar.io");
	});

	it("does not mistake quantities, reference numbers or dates for a phone", () => {
		expect(
			parseLeadText(
				"Reference: 12345678\nPlease quote 2500000 units by 2026-11-19.\nPhone: N/A",
			).phone,
		).toBeNull();
	});

	it("recognizes a local phone number on its own line", () => {
		expect(
			parseLeadText("Best, Jane\njane@acme.example\n(415)555-0199").phone,
		).toBe("(415)555-0199");
	});

	it("extracts Chinese customer fields for the offline draft", () => {
		const parsed = parseLeadText(`
公司名称：北星采购
联系人：张敏
邮箱：min@northstar.de
国家地区：德国
客户来源：展会
产品范围：实验耗材
`);
		expect(parsed).toMatchObject({
			name: "北星采购",
			personName: "张敏",
			email: "min@northstar.de",
			country: "德国",
			leadSource: "展会",
			productRange: "实验耗材",
		});
	});

	it("does not treat free or sender-owned domains as the customer domain", () => {
		const parsed = parseLeadText(`
Name: Priya Shah
Email: priya@gmail.com
Submitted from https://ingcho.com/contact
Alibaba inquiry for glassware
`);

		expect(parsed.name).toBe("");
		expect(parsed.domain).toBe("");
		expect(parsed.leadSource).toBeNull();
	});
});

describe("AI contact prefill", () => {
	it("keeps the buyer's explicit English introduction when the model omits the contact name", () => {
		expect(
			resolveLeadContact(bilingualLead, parseLeadText(bilingualLead), {
				personName: null,
				email: null,
			}).personName,
		).toBe(bilingualContactName);
	});

	it("does not take a contact name from a quoted introduction", () => {
		const text = "> Hello, my name is Taylor Fox and I handle sourcing.";
		expect(
			resolveLeadContact(text, parseLeadText(text), null).personName,
		).toBeNull();
	});

	it("leaves a missing name empty even when the model expands the email prefix", () => {
		const text =
			"Company: Acme Imports\nContact email: mira.ellis@acme.example";
		expect(
			resolveLeadContact(text, parseLeadText(text), {
				personName: "Mira Ellis",
				email: "mira.ellis@acme.example",
			}),
		).toEqual({
			personName: null,
			email: "mira.ellis@acme.example",
			phone: null,
		});
	});

	it("keeps a written contact name and clears an email absent from the inquiry", () => {
		const text = "Contact: Nora Bell\nEmail: N/A\nPlease quote glass mugs.";
		expect(
			resolveLeadContact(text, parseLeadText(text), {
				personName: "Nora Bell",
				email: "nora@acme.example",
			}),
		).toEqual({ personName: "Nora Bell", email: null, phone: null });
	});

	it("accepts the model's grounded name from an unlabelled introduction", () => {
		const text = "I'm Mira Ellis. Please quote glass mugs.";
		expect(
			resolveLeadContact(text, parseLeadText(text), {
				personName: "Mira Ellis",
				email: null,
			}),
		).toEqual({ personName: "Mira Ellis", email: null, phone: null });
	});

	for (const modelPhone of ["30 55501234", null]) {
		it(`keeps the written dialing code when the model returns ${modelPhone}`, () => {
			const text = "Contact: Mira Ellis\nPhone: +49 30 55501234";
			const model = {
				personName: "Mira Ellis",
				email: null,
				phone: modelPhone,
			};
			const contact = resolveLeadContact(text, parseLeadText(text), model);
			expect(contact.phone).toBe("+49 30 55501234");
			expect(splitLeadPhone(contact.phone ?? "")).toEqual({
				phoneCode: "+49",
				phone: "30 55501234",
			});
		});
	}

	it("clears the contact phone when only a numerical reference is written", () => {
		const text = "Reference: 3055501234\nPhone: N/A\nPlease quote 750 mugs.";
		const model = { personName: null, email: null, phone: "3055501234" };
		expect(
			resolveLeadContact(text, parseLeadText(text), model).phone,
		).toBeNull();
	});
});

describe("AI company-name prefill", () => {
	it("reads an explicit company in the buyer's bilingual introduction when the model omits it", () => {
		expect(
			resolveLeadCompanyName(bilingualLead, parseLeadText(bilingualLead), null),
		).toBe(bilingualCompanyName);
	});

	it("leaves the same bilingual inquiry without a company blank", () => {
		expect(
			resolveLeadCompanyName(
				bilingualLeadWithoutCompany,
				parseLeadText(bilingualLeadWithoutCompany),
				{ name: bilingualContactName, personName: null },
			),
		).toBe("");
	});

	it("reads a company introduced in Chinese when the model omits it", () => {
		const text = "我们来自北星包装有限公司，请提供 500 mL 玻璃罐报价。";
		expect(resolveLeadCompanyName(text, parseLeadText(text), null)).toBe(
			"北星包装有限公司",
		);
	});

	it.each([
		"We would like a quote for jars manufactured by Aster Vale Ltd.",
		"Please ship our order to Aster Vale Ltd.",
		"I handle sourcing for the customers of Aster Vale Ltd.",
		"我是采购员张敏，请给北星包装有限公司生产的玻璃罐报价。",
	])("does not infer the buyer's company from %s", (text) => {
		expect(resolveLeadCompanyName(text, parseLeadText(text), null)).toBe("");
	});

	it("uses the explicit company name even when the model put the contact in that field", () => {
		const text = "Company: Aster Vale Glass Supply\nContact: Nora Bell";
		const local = parseLeadText(text);
		expect(local.personName).toBe("Nora Bell");
		expect(
			resolveLeadCompanyName(text, local, {
				name: "Nora Bell",
				personName: null,
			}),
		).toBe("Aster Vale Glass Supply");
	});

	it("accepts a company named explicitly in prose", () => {
		const text =
			"I'm Nora Bell with Aster Vale Glass Supply. Could you send a quote?";
		expect(
			resolveLeadCompanyName(text, parseLeadText(text), {
				name: "Aster Vale Glass Supply",
				personName: "Nora Bell",
			}),
		).toBe("Aster Vale Glass Supply");
	});

	it("accepts a company named in Chinese prose without spaces", () => {
		const text = "我是北星采购的张敏，请提供报价。";
		expect(
			resolveLeadCompanyName(text, parseLeadText(text), {
				name: "北星采购",
				personName: "张敏",
			}),
		).toBe("北星采购");
	});

	it.each([
		[
			"Contact: Nora Bell\nEmail: nora@astervaleglass.example",
			"Nora Bell",
			null,
		],
		["Contact: Nora Bell\nEmail: nora@astervaleglass.example", "Nora", null],
		["Nora Bell\nCould you send a quote?", "NORA BELL", "Nora Bell"],
		[
			"Contact: Nora Bell\nPlease visit astervale.com.",
			"Astervale",
			"Nora Bell",
		],
		[
			"Contact: Nora Bell\nEmail: nora@astervaleglass.example",
			"Aster Vale Glass Supply",
			"Nora Bell",
		],
	])("leaves the company empty for %s", (text, name, personName) => {
		const local = parseLeadText(text);
		expect(local.name).toBe("");
		expect(resolveLeadCompanyName(text, local, { name, personName })).toBe("");
	});
});

describe("AI customer source prefill", () => {
	const options = [
		{ name: "Exhibition" },
		{ name: "展会" },
		{ name: "Aster Vale Glass Supply" },
	];

	it.each([
		[
			"Company: Aster Vale Glass Supply\nLead source: ＥＸＨＩＢＩＴＩＯＮ",
			"Exhibition",
		],
		[
			"Company: Aster Vale Glass Supply\nInquiry came from Exhibition.",
			"Exhibition",
		],
		["公司名称：北星采购\n客户来源：展会", "展会"],
		["公司名称：北星采购\n本次询盘来自展会。", "展会"],
		[
			"Hello. We found you at a trade show. Please quote 200 ceramic mugs.",
			"展会",
		],
		["We met at the trade show last week.", "展会"],
		["Trade show", "展会"],
		["Lead source: Exhibition\nWe found you at a trade show.", "Exhibition"],
	])("selects the configured option from %s", (text, expected) => {
		expect(matchLeadSourceOption(explicitLeadSource(text), options)).toBe(
			expected,
		);
	});

	it.each(["Lead source: Trade Show", "We found you at a trade show."])(
		"selects Pangoo's existing Exhibition option for %s",
		(text) => {
			const source = explicitLeadSource(text);
			expect(matchLeadSourceOption(source, [{ name: "Exhibition" }])).toBe(
				"Exhibition",
			);
			expect(matchLeadSourceOption(source, [{ name: "Referral" }])).toBeNull();
		},
	);

	it.each([
		"Company: Aster Vale Glass Supply\nWe make exhibition display glass.",
		"Could you quote ceramic mugs for our trade show?",
		"We didn't meet at the trade show.",
		"From: Aster Vale Glass Supply <buyer@example.com>",
		"Lead source: Unconfigured directory",
		"Lead source: Exhibition\n客户来源：展会",
	])("leaves the source empty for %s", (text) => {
		expect(matchLeadSourceOption(explicitLeadSource(text), options)).toBeNull();
	});

	it("leaves an explicit source empty when no options are configured", () => {
		expect(
			matchLeadSourceOption(explicitLeadSource("客户来源：展会"), []),
		).toBeNull();
	});

	it("prefers the exact backend name when two options differ only in width", () => {
		expect(
			matchLeadSourceOption("ＲＦＱ", [{ name: "RFQ" }, { name: "ＲＦＱ" }]),
		).toBe("ＲＦＱ");
	});
});

describe("splitLeadPhone", () => {
	it.each([
		["+1 514 555 0147", "+1", "514 555 0147"],
		["+1 (514) 555-0147 ext. 73", "+1", "514 555 0147 ext. 73"],
		["00 44 20 7946 0958", "+44", "20 7946 0958"],
		["+376 712 345", "+376", "712 345"],
	])(
		"splits %s into the international code and local number",
		(phone, phoneCode, number) => {
			expect(splitLeadPhone(phone)).toEqual({ phoneCode, phone: number });
		},
	);

	it.each(["514 555 0147", "+1 514", "+999 123 456 789"])(
		"leaves %s for the number field without assigning a code",
		(phone) => {
			expect(splitLeadPhone(phone)).toBeNull();
		},
	);
});
