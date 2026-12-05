import { expect, test } from "bun:test";
import {
	mailQuotationCustomer,
	mailReadingHref,
} from "../lib/mail-quotation-customer";

const origin = { fromCustomer: "alpha", customerMessage: "m1" };
const inbound = {
	id: "m1",
	fromEmail: " Alice@example.test ",
	direction: "INBOUND" as const,
	recipients: [],
};
const actions = {
	m1: {
		"alice@example.test": { kind: "company" as const, id: "alpha" },
		"bob@example.test": { kind: "company" as const, id: "beta" },
	},
};
const inbox = { fromCustomer: null, customerMessage: null };

test("客户往来链接锁定所点邮件，切换邮件不会沿用客户", () => {
	const url = new URL(
		mailReadingHref("t/1", "m1", "alpha", true),
		"http://localhost",
	);
	expect(Object.fromEntries(url.searchParams)).toEqual({
		thread: "t/1",
		message: "m1",
		fromCustomer: "alpha",
		customerMessage: "m1",
		reading: "expanded",
	});
	expect(mailQuotationCustomer({}, inbound, origin)).toBe("alpha");
	expect(
		mailQuotationCustomer({}, { ...inbound, id: "m2" }, origin),
	).toBeUndefined();
	expect(
		mailQuotationCustomer({ company: { id: "beta" } }, inbound, origin),
	).toBeUndefined();
});

test("收件箱复用会话客户或本封来信的发件人匹配", () => {
	expect(
		mailQuotationCustomer({ company: { id: "beta" } }, inbound, inbox),
	).toBe("beta");
	expect(
		mailQuotationCustomer({ customerActions: actions }, inbound, inbox),
	).toBe("alpha");
	expect(mailQuotationCustomer({}, inbound, inbox)).toBeUndefined();
});

test("外发邮件的主要收件人须全部指向同一个客户", () => {
	const outbound = (emails: string[]) => ({
		...inbound,
		direction: "OUTBOUND" as const,
		recipients: emails.map((email) => ({ email, name: null, kind: "to" })),
	});
	expect(
		mailQuotationCustomer(
			{ customerActions: actions },
			outbound(["alice@example.test"]),
			inbox,
		),
	).toBe("alpha");
	for (const addresses of [
		[],
		["alice@example.test", "bob@example.test"],
		["alice@example.test", "unknown@example.test"],
	]) {
		expect(
			mailQuotationCustomer(
				{ customerActions: actions },
				outbound(addresses),
				inbox,
			),
		).toBeUndefined();
	}
});
