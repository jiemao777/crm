import { expect, test } from "bun:test";
import {
	compileCustomerTaskExpression,
	parseCustomerTaskExpression,
} from "../src/companies/customer-task-expression";

test("task expressions parse numbered conditions with bounded AND/OR precedence", () => {
	const conditions = [{ id: "one" }, { id: "two" }, { id: "three" }] as const;
	expect(
		compileCustomerTaskExpression(
			parseCustomerTaskExpression(" 1 or 2 AnD 3 ", 3),
			conditions,
		),
	).toEqual({ OR: [conditions[0], { AND: [conditions[1], conditions[2]] }] });
	expect(
		compileCustomerTaskExpression(
			parseCustomerTaskExpression("(1 OR 2) AND 3", 3),
			conditions,
		),
	).toEqual({ AND: [{ OR: [conditions[0], conditions[1]] }, conditions[2]] });
	for (const expression of [
		"",
		"0",
		"4",
		"01",
		"1 2",
		"1 AND",
		"(1",
		"1)",
		"1; process.exit()",
		"1 XOR 2",
		"-1",
		"1.0",
	])
		expect(() => parseCustomerTaskExpression(expression, 3)).toThrow();
	expect(() =>
		parseCustomerTaskExpression(`${"(".repeat(33)}1${")".repeat(33)}`, 1),
	).toThrow("过深");
	expect(() => parseCustomerTaskExpression("1", 0)).toThrow("范围");
});
