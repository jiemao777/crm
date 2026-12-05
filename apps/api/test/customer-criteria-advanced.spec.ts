import { expect, test } from "bun:test";
import { companyListInput } from "../src/companies/companies.contracts";
import { customerCriteria } from "../src/companies/customer-criteria";
import { customerCriteriaWhere } from "../src/companies/customer-criteria-query";
import { customerListFilterWhere } from "../src/companies/customer-list-filter";

const condition = (entry: Record<string, unknown>) => ({
	kind: "condition",
	...entry,
});

const listInput = (entry: Record<string, unknown>) =>
	companyListInput.parse({ page: 1, pageSize: 20, ...entry });

test("splits a company name search into tokens that must all match", () => {
	expect(
		customerCriteriaWhere(
			condition({
				field: "name",
				operator: "contains",
				value: "Atlas Trading",
			}),
		),
	).toEqual({
		AND: [
			{ name: { contains: "Atlas", mode: "insensitive" } },
			{ name: { contains: "Trading", mode: "insensitive" } },
		],
	});
	expect(
		customerCriteriaWhere(
			condition({ field: "name", operator: "contains", value: "Atlas" }),
		),
	).toEqual({ name: { contains: "Atlas", mode: "insensitive" } });
});

test("searches the company mailbox and every contact mailbox", () => {
	expect(
		customerCriteriaWhere(
			condition({ field: "email", operator: "contains", value: "@atlas" }),
		),
	).toEqual({
		OR: [
			{ email: { contains: "@atlas", mode: "insensitive" } },
			{
				contacts: {
					some: { email: { contains: "@atlas", mode: "insensitive" } },
				},
			},
		],
	});
	expect(
		customerCriteriaWhere(condition({ field: "email", operator: "is_null" })),
	).toEqual({ email: null, contacts: { none: { email: { not: null } } } });
});

test("keeps tag any/all/none distinct and scoped", () => {
	const tagWhere = () => ({ is: { scope: "COMPANY" as never } });
	expect(
		customerCriteriaWhere(
			condition({ field: "tag", operator: "has_any", values: ["a", "b"] }),
			{ tagWhere },
		),
	).toEqual({
		customerTags: {
			some: { tagId: { in: ["a", "b"] }, tag: { is: { scope: "COMPANY" } } },
		},
	});
	expect(
		customerCriteriaWhere(
			condition({ field: "tag", operator: "has_all", values: ["a", "b"] }),
			{ tagWhere },
		),
	).toEqual({
		AND: [
			{
				customerTags: {
					some: { tagId: "a", tag: { is: { scope: "COMPANY" } } },
				},
			},
			{
				customerTags: {
					some: { tagId: "b", tag: { is: { scope: "COMPANY" } } },
				},
			},
		],
	});
	expect(
		customerCriteriaWhere(
			condition({ field: "tag", operator: "none_of", values: ["a"] }),
			{ tagWhere },
		),
	).toEqual({
		customerTags: {
			none: { tagId: { in: ["a"] }, tag: { is: { scope: "COMPANY" } } },
		},
	});
});

test("maps ratings, groups and stages without inventing values", () => {
	expect(
		customerCriteriaWhere(
			condition({ field: "rating", operator: "equals", value: "5" }),
		),
	).toEqual({ customerStarRating: 5 });
	expect(
		customerCriteriaWhere(
			condition({ field: "rating", operator: "equals", value: "unassigned" }),
		),
	).toEqual({ customerStarRating: null });
	expect(
		customerCriteriaWhere(
			condition({ field: "group", operator: "in", values: ["g1"] }),
		),
	).toEqual({ customerGroups: { some: { groupId: { in: ["g1"] } } } });
	expect(
		customerCriteriaWhere(
			condition({
				field: "customerStage",
				operator: "not_equals",
				value: "s1",
			}),
		),
	).toEqual({
		OR: [{ customerStageId: null }, { customerStageId: { not: "s1" } }],
	});
});

test("compares dates with explicit open and closed ranges", () => {
	const from = "2026-10-01T00:00:00.000Z";
	const to = "2026-10-20T00:00:00.000Z";
	expect(
		customerCriteriaWhere(
			condition({ field: "lastActivityAt", operator: "between", from, to }),
		),
	).toEqual({ lastActivityAt: { gte: new Date(from), lte: new Date(to) } });
	expect(
		customerCriteriaWhere(
			condition({ field: "createdAt", operator: "before", from }),
		),
	).toEqual({ createdAt: { lt: new Date(from) } });
});

test("reads the follow state for the current user only", () => {
	expect(
		customerCriteriaWhere(
			condition({ field: "following", operator: "is_true" }),
			{ userId: "u1" },
		),
	).toEqual({ customerFollows: { some: { userId: "u1" } } });
	expect(
		customerCriteriaWhere(
			condition({ field: "following", operator: "is_false" }),
			{ userId: "u1" },
		),
	).toEqual({ customerFollows: { none: { userId: "u1" } } });
	expect(() =>
		customerCriteriaWhere(
			condition({ field: "following", operator: "is_true" }),
		),
	).toThrow("需要当前用户身份");
});

test("still refuses unknown fields anywhere in the tree", () => {
	expect(() =>
		customerCriteriaWhere(
			condition({ field: "contacts", operator: "is_null" }),
		),
	).toThrow("尚未支持");
	expect(() =>
		customerCriteriaWhere({
			kind: "group",
			conjunction: "and",
			children: [
				condition({ field: "country", operator: "is_null" }),
				{
					kind: "group",
					conjunction: "or",
					children: [condition({ field: "nope", operator: "is_null" })],
				},
			],
		}),
	).toThrow("尚未支持");
});

test("rejects operators and values the field cannot honour", () => {
	expect(
		customerCriteria.safeParse(
			condition({ field: "name", operator: "between", from: "2026-10-01" }),
		).success,
	).toBe(false);
	expect(
		customerCriteria.safeParse(
			condition({
				field: "lastActivityAt",
				operator: "between",
				from: "2026-10-01",
			}),
		).success,
	).toBe(false);
	expect(
		customerCriteria.safeParse(
			condition({ field: "tag", operator: "has_any", values: [] }),
		).success,
	).toBe(false);
	expect(
		customerCriteria.safeParse(
			condition({ field: "name", operator: "contains", value: "   " }),
		).success,
	).toBe(false);
});

test("combines filters with AND/OR without flattening the nesting", () => {
	expect(
		customerCriteriaWhere(
			{
				kind: "group",
				conjunction: "or",
				children: [
					condition({ field: "country", operator: "equals", value: "Germany" }),
					{
						kind: "group",
						conjunction: "and",
						children: [
							condition({ field: "rating", operator: "equals", value: "5" }),
							condition({ field: "following", operator: "is_true" }),
						],
					},
				],
			},
			{ userId: "u1" },
		),
	).toEqual({
		OR: [
			{
				OR: [
					{ country: { equals: "Germany", mode: "insensitive" } },
					{ countryCode: { equals: "Germany", mode: "insensitive" } },
				],
			},
			{
				AND: [
					{ customerStarRating: 5 },
					{ customerFollows: { some: { userId: "u1" } } },
				],
			},
		],
	});
});

test("keeps the simple name, mailbox and follow filters separate", () => {
	const where = customerListFilterWhere(
		listInput({ name: "Atlas Trading", email: "@atlas", following: "true" }),
		"u1",
	);
	expect(where).toEqual({
		AND: [
			{},
			{
				AND: [
					{ name: { contains: "Atlas", mode: "insensitive" } },
					{ name: { contains: "Trading", mode: "insensitive" } },
				],
			},
			{
				OR: [
					{ email: { contains: "@atlas", mode: "insensitive" } },
					{
						contacts: {
							some: { email: { contains: "@atlas", mode: "insensitive" } },
						},
					},
				],
			},
			{ customerFollows: { some: { userId: "u1" } } },
		],
	});
	expect(() =>
		customerListFilterWhere(listInput({ following: "false" })),
	).toThrow("需要当前用户身份");
});

test("accepts longer contact windows and rejects invented ones", () => {
	const windows = [
		"all",
		"last7days",
		"last14days",
		"last30days",
		"last90days",
	] as const;
	for (const window of windows)
		expect(
			companyListInput.parse({ contactWindow: window }).contactWindow,
		).toBe(window);
	expect(
		companyListInput.safeParse({ contactWindow: "last365days" }).success,
	).toBe(false);
});
