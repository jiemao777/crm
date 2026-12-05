import { expect, test } from "bun:test";
import {
	customerIntakeBlacklistMatch,
	parseCustomerIntakeBlacklistPattern,
} from "../src/customer-intake-blacklist";

test("exact email rules normalize case and block only that address", () => {
	const rule = parseCustomerIntakeBlacklistPattern(" Buyer@Example.test ");
	expect(rule).toEqual({ kind: "EMAIL", value: "buyer@example.test" });
	expect(customerIntakeBlacklistMatch("BUYER@example.test", [rule])).toBe(true);
	expect(customerIntakeBlacklistMatch("buyer+tag@example.test", [rule])).toBe(
		false,
	);
	expect(customerIntakeBlacklistMatch("other@example.test", [rule])).toBe(
		false,
	);
});

test("suffix rules respect the mailbox domain boundary", () => {
	const rule = parseCustomerIntakeBlacklistPattern("@Example.test");
	expect(parseCustomerIntakeBlacklistPattern("example.test")).toEqual(rule);
	expect(customerIntakeBlacklistMatch("buyer@example.test", [rule])).toBe(true);
	expect(customerIntakeBlacklistMatch("buyer@notexample.test", [rule])).toBe(
		false,
	);
	expect(customerIntakeBlacklistMatch("buyer@sub.example.test", [rule])).toBe(
		false,
	);
	expect(customerIntakeBlacklistMatch(null, [rule])).toBe(false);
});

test("internationalized domains share their ASCII equivalent without rewriting local parts", () => {
	const rule = parseCustomerIntakeBlacklistPattern("@例子.测试");
	expect(
		customerIntakeBlacklistMatch("buyer@xn--fsqu00a.xn--0zwm56d", [rule]),
	).toBe(true);
	expect(customerIntakeBlacklistMatch("buyer@例子.测试", [rule])).toBe(true);
});

test("malformed patterns cannot become broad suffix matches", () => {
	for (const value of [
		"",
		"@",
		"*",
		"@*",
		"@@example.test",
		"https://example.test",
		"buyer@",
		"a@example.test,b@example.test",
		"example..test",
		"-example.test",
		"example.test/path",
	]) {
		expect(() => parseCustomerIntakeBlacklistPattern(value)).toThrow();
	}
});
