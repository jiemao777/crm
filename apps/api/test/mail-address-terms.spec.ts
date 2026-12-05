import { expect, test } from "bun:test";
import {
	mailPartyMatches,
	mailPartyPhrase,
	mailPartySearch,
	mailSearchWords,
} from "../src/mail/mail-address-terms";

test("search words split on symbols and letter-digit boundaries", () => {
	expect(mailSearchWords("AliSourcePro@service.alibaba.com")).toBe(
		" alisourcepro service alibaba com",
	);
	expect(mailSearchWords("76kiselev@gmail.com")).toBe(" 76 kiselev gmail com");
	expect(mailSearchWords("purchase_ert@mail.ru")).toBe(" purchase ert mail ru");
	expect(mailSearchWords("x2y3")).toBe(" x 2 y 3");
	expect(mailSearchWords("  Сергей  Киселев ")).toBe(" сергей киселев");
	expect(mailSearchWords("@.-_%")).toBe("");
	expect(mailSearchWords(null)).toBe("");
	expect(mailPartySearch("a@b.test", "Anna B")).toBe(" a b test\n anna b");
	expect(mailPartySearch("a@b.test", null)).toBe(" a b test");
	expect(mailPartyPhrase("  ")).toBeUndefined();
	expect(mailPartyPhrase("%")).toBeNull();
	expect(mailPartyPhrase("mail.ru")).toBe(" mail ru");
});

test("party matching uses consecutive words with a prefix on the last word", () => {
	const parties = [
		{ email: "76kiselev@gmail.com", name: "Сергей Киселев" },
		{ email: "purchase_ert@mail.ru", name: "Yulia Kiseleva" },
		{ email: "security-noreply@linkedin.com" },
	];
	for (const query of [
		"Yulia Kiseleva",
		"Yulia Kis",
		"kisel",
		"КИСЕЛ",
		"76",
		"76kis",
		"76kiselev@gmail.com",
		"purchase",
		"purch",
		"purchase_ert",
		"mail.ru",
		"mail ru",
		"security-noreply",
		"noreply@linkedin",
		"linkedin.c",
		"  ",
	])
		expect(mailPartyMatches(parties, query)).toBe(true);
	for (const query of [
		"Yul Kis",
		"Kiseleva Yulia",
		"iseleva",
		"iselev",
		"chase",
		"ail",
		"ru.mail",
		"curity",
		"reply",
		"%",
	])
		expect(mailPartyMatches(parties, query)).toBe(false);
	expect(
		mailPartyMatches([{ email: "a@b.test", name: "Anna" }], "test anna"),
	).toBe(false);
});
