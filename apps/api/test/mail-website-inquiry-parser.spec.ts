import { describe, expect, it } from "bun:test";
import { websiteForm } from "../src/mail/website-inquiry-parser";

const rules = {
	mailbox: "sales@example.test",
	contactSender: "site@gmail.com",
	contactPrefix: 'Inquiry "',
	inquirySender: "info@example.test",
	inquiryPrefix: "[Inquiry]",
};
const contact = {
	from: { email: rules.contactSender },
	subject: 'Inquiry "[your-subject]"',
	body: "From: Buyer <BUYER@example.test>\r\nSubject: [your-subject]\r\n\r\nMessage Body:\r\nPlease quote.\r\nEmail: another@example.test\r\n\r\n-- \r\nThis e-mail was sent from a contact form on Pangoo",
};

describe("Pangoo website notifications", () => {
	it("extracts the contact sender from its header and keeps multi-line customer text", () => {
		expect(websiteForm(rules, contact)).toMatchObject({
			template: "CONTACT",
			customerName: "Buyer",
			customerEmail: "buyer@example.test",
			request: "Please quote.\nEmail: another@example.test",
		});
	});
	it("parses the separate email field with optional and empty fields", () => {
		expect(
			websiteForm(rules, {
				from: { email: rules.inquirySender },
				subject: "[Inquiry] product",
				body: "Name: C. Buyer\nEmail: buy@example.test\nCompany: Example Co\nCountry:\nProduct of interest: yeast\n\nMessage:\nPlease quote.",
				replyTo: [{ email: "BUY@example.test" }],
			}),
		).toMatchObject({
			template: "INQUIRY",
			customerEmail: "buy@example.test",
			customerName: "C. Buyer",
			companyName: "Example Co",
			country: null,
			request: "yeast\nPlease quote.",
		});
	});
	it("keeps recognized notifications reviewable if the address or layout is ambiguous", () => {
		for (const mail of [
			{ ...contact, replyTo: [{ email: "someone-else@example.test" }] },
			{
				...contact,
				body: contact.body.replace(
					"Subject:",
					"From: Other <other@example.test>\nSubject:",
				),
			},
			{
				...contact,
				body: contact.body.replace("BUYER@example.test", rules.mailbox),
			},
			{
				...contact,
				body: contact.body.replace("BUYER@example.test", rules.contactSender),
			},
			{
				...contact,
				body: "Changed template\nFrom: Someone <forwarded@example.test>",
			},
		])
			expect(websiteForm(rules, mail)).toMatchObject({
				template: "CONTACT",
				customerEmail: null,
			});
	});
	it("skips unrelated mail and ordinary forwarded notifications", () => {
		for (const mail of [
			{ ...contact, from: { email: "customer@example.test" } },
			{ ...contact, subject: 'Fw: Inquiry "subject"' },
			{ ...contact, subject: "Weekly summary" },
		])
			expect(websiteForm(rules, mail)).toBeNull();
	});
});
