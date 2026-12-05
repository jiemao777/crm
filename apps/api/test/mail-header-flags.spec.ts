import { expect, test } from "bun:test";
import { isAutomaticMail, mailReturnPath } from "../src/mail/mail-header-flags";

test("return path preserves explicit null reverse path and rejects malformed or oversized headers", () => {
	expect(mailReturnPath(" <> ")).toBe("<>");
	expect(mailReturnPath(" <sender@example.test> ")).toBe(
		"<sender@example.test>",
	);
	expect(mailReturnPath("\r\n\t<sender@example.test>")).toBe(
		"<sender@example.test>",
	);
	expect(mailReturnPath(undefined)).toBeNull();
	expect(mailReturnPath("")).toBeNull();
	expect(mailReturnPath("a".repeat(1025))).toBeNull();
	expect(mailReturnPath("<a@example.test>\r\nInjected: value")).toBeNull();
});

test("automatic mail classification recognizes the keyword independently of optional parameters", () => {
	expect(isAutomaticMail("no", undefined)).toBe(false);
	expect(isAutomaticMail(' No ; x-origin="human"', undefined)).toBe(false);
	expect(isAutomaticMail("no; x-note=auto-replied", undefined)).toBe(false);
	expect(isAutomaticMail("auto-replied; x-origin=vacation", undefined)).toBe(
		true,
	);
	expect(isAutomaticMail("AUTO-GENERATED", undefined)).toBe(true);
	expect(isAutomaticMail("x-automatic; x-origin=test", undefined)).toBe(true);
	expect(isAutomaticMail("no", "bulk")).toBe(true);
	expect(isAutomaticMail(undefined, "LIST")).toBe(true);
	expect(isAutomaticMail(undefined, undefined)).toBe(false);
	expect(isAutomaticMail(" ", undefined)).toBe(false);
});
