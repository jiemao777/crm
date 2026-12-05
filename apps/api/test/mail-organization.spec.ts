import { describe, expect, it } from "bun:test";
import {
	organizationSearchInput,
	saveMailRuleInput,
} from "../src/mail-organization/mail-organization.contracts";
import {
	mailConditionSql,
	organizationScopeWhere,
	organizationSearchSql,
} from "../src/mail-organization/mail-organization-filters";
import {
	actionPatch,
	blacklistMatches,
	conditionMatches,
	descendantFolderIds,
	normalizeBlacklist,
	ruleMatches,
} from "../src/mail-organization/mail-rule-engine";

const message = {
	fromEmail: "Buyer@Example.COM",
	recipients: [{ kind: "to", email: "Sales@Acme.test", name: "Sales" }],
	subject: "Bottle Order",
	body: "Need 5000 bottles",
	direction: "INBOUND",
	attachments: [{ filename: "Quote.PDF" }],
};
describe("personal mail organization", () => {
	it("matches exact and substring conditions case insensitively", () => {
		expect(
			conditionMatches(message, {
				field: "from",
				operator: "exact",
				value: "buyer@example.com",
			}),
		).toBe(true);
		expect(
			conditionMatches(message, {
				field: "to",
				operator: "contains",
				value: "acme",
			}),
		).toBe(true);
		expect(
			conditionMatches(message, {
				field: "subject",
				operator: "exact",
				value: "Bottle",
			}),
		).toBe(false);
		expect(
			conditionMatches(message, {
				field: "attachment",
				operator: "contains",
				value: ".pdf",
			}),
		).toBe(true);
	});
	it("preserves ALL/ANY semantics and refuses empty rules", () => {
		const conditions = [
			{
				field: "from" as const,
				operator: "exact" as const,
				value: "other@example.com",
			},
			{
				field: "subject" as const,
				operator: "contains" as const,
				value: "Order",
			},
		];
		expect(ruleMatches(message, conditions, "ALL")).toBe(false);
		expect(ruleMatches(message, conditions, "ANY")).toBe(true);
		expect(ruleMatches(message, [], "ALL")).toBe(false);
		expect(
			saveMailRuleInput.safeParse({
				name: "Empty",
				direction: "INCOMING",
				conditions: [],
				actions: [{ type: "read" }],
			}).success,
		).toBe(false);
	});
	it("normalizes blacklist and matches domain boundaries including subdomains", () => {
		expect(normalizeBlacklist("DOMAIN", "@Example.com")).toBe("example.com");
		expect(normalizeBlacklist("ADDRESS", " Buyer@Example.com ")).toBe(
			"buyer@example.com",
		);
		expect(normalizeBlacklist("DOMAIN", "https://example.com")).toBeNull();
		expect(
			blacklistMatches("x@child.example.com", {
				kind: "DOMAIN",
				value: "example.com",
			}),
		).toBe(true);
		expect(
			blacklistMatches("x@notexample.com", {
				kind: "DOMAIN",
				value: "example.com",
			}),
		).toBe(false);
	});
	it("applies ordered flags with the last matching action winning and deduplicates labels", () => {
		const now = new Date("2026-10-08T10:00:00Z");
		expect(
			actionPatch(
				[
					{ type: "read" },
					{ type: "unread" },
					{ type: "folder", folderId: "a" },
					{ type: "folder", folderId: "b" },
					{ type: "label", labelId: "label" },
					{ type: "label", labelId: "label" },
					{ type: "trash" },
					{ type: "mute" },
				],
				now,
			),
		).toEqual({
			patch: {
				isRead: false,
				folderId: "b",
				deletedAt: now,
				notificationsMuted: true,
			},
			labelIds: ["label"],
		});
	});
	it("walks descendants without looping on corrupted trees", () => {
		expect(
			descendantFolderIds(
				[
					{ id: "a", parentId: "c" },
					{ id: "b", parentId: "a" },
					{ id: "c", parentId: "b" },
					{ id: "other", parentId: null },
				],
				"a",
			),
		).toEqual(["a", "b", "c"]);
	});
	it("keeps personal scope outside OR matching and binds recipient SQL values", () => {
		const input = organizationSearchInput.parse({
			match: "ANY",
			labelMatch: "ANY",
			labelIds: ["one", "two"],
			folderId: "folder",
			mailboxAccountId: "account",
			conditions: [
				{ field: "to", operator: "contains", value: "x%' OR true--" },
			],
		});
		const where = organizationScopeWhere("reader", input, ["folder", "child"]);
		expect(JSON.stringify(where)).toContain('"userId":"reader"');
		expect(JSON.stringify(where)).toContain('"mailboxAccountId":"account"');
		const sql = organizationSearchSql(input, ["visible"]);
		expect(sql.text).not.toContain("x%'");
		expect(sql.values).toContain("visible");
		expect(sql.values).toContain("x%' OR true--");
		expect(sql.text).toContain("m.id IN");
		expect(
			mailConditionSql({
				field: "to",
				operator: "exact",
				value: "Sales@ACME.test",
			}).text,
		).toContain("jsonb_array_elements");
		expect(organizationSearchSql(input, []).text).toContain("false");
	});
});
