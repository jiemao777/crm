import { describe, expect, it } from "bun:test";
import { createLoader, createSerializer } from "nuqs/server";
import {
	effectiveMailAttachmentFilter,
	emptyMailSearch,
	mailSearchDestination,
	mailSearchFilterInput,
	mailSearchFilterUpdates,
	mailSearchParsers,
} from "../lib/mail-search";

const load = createLoader(mailSearchParsers);
const serialize = createSerializer(mailSearchParsers);

describe("mail search URL compatibility", () => {
	it("routes scoped searches with encoded filters and removes subordinate context for own mail", () => {
		const values = {
			...emptyMailSearch,
			mailboxAccountIds: ["account+nested"],
			labelIds: ["label/nested"],
			replyState: "unreplied" as const,
		};
		const target = {
			scope: "subordinates" as const,
			subordinateId: "member/nested",
		};
		const subordinate = new URL(
			mailSearchDestination(values, "客户/报价", "  中文 & quote  ", target),
			"http://localhost",
		);
		expect(subordinate.pathname).toBe("/mail/subordinates");
		expect(subordinate.searchParams.get("subordinate")).toBe("member/nested");
		expect(subordinate.searchParams.get("q")).toBe("中文 & quote");
		expect(subordinate.searchParams.get("folder")).toBe("客户/报价");
		expect(load(subordinate.search).mailboxAccountIds).toEqual(
			values.mailboxAccountIds,
		);
		expect(load(subordinate.search).replyState).toBe("unreplied");
		const own = new URL(
			mailSearchDestination(emptyMailSearch, "all", "quote", {
				...target,
				scope: "mail",
			}),
			"http://localhost",
		);
		expect(own.pathname).toBe("/mail");
		expect(own.searchParams.has("subordinate")).toBe(false);
		expect(own.searchParams.has("mailSearch")).toBe(false);
	});
	it("keeps missing and old false attachment parameters unrestricted", () => {
		for (const query of [
			"",
			"?hasAttachment=false",
			"?hasAttachment=invalid",
		]) {
			const values = load(query);
			expect(
				effectiveMailAttachmentFilter(
					values.attachmentFilter,
					values.hasAttachment,
				),
			).toBe("all");
			expect(values.keywordField).toBe("all");
		}
	});
	it("retains old true URLs and respects explicit attachment selections", () => {
		const old = load("?hasAttachment=true");
		expect(
			effectiveMailAttachmentFilter(old.attachmentFilter, old.hasAttachment),
		).toBe("has");
		for (const attachmentFilter of ["all", "has", "none"] as const) {
			const values = load(
				`?hasAttachment=true&attachmentFilter=${attachmentFilter}`,
			);
			expect(
				effectiveMailAttachmentFilter(
					values.attachmentFilter,
					values.hasAttachment,
				),
			).toBe(attachmentFilter);
		}
	});
	it("round trips valid keyword scopes and clears the old attachment flag", () => {
		for (const keywordField of ["subject", "body", "attachment"] as const) {
			const query = serialize("?hasAttachment=true", {
				keywordField,
				attachmentFilter: "none",
				hasAttachment: null,
			});
			const values = load(query);
			expect(values.keywordField).toBe(keywordField);
			expect(values.attachmentFilter).toBe("none");
			expect(values.hasAttachment).toBe(false);
			expect(query.includes("hasAttachment")).toBe(false);
		}
	});
	it("ignores unsupported field or presence values without converting them to no attachments", () => {
		const values = load("?keywordField=private&attachmentFilter=false");
		expect(values.keywordField).toBe("all");
		expect(
			effectiveMailAttachmentFilter(
				values.attachmentFilter,
				values.hasAttachment,
			),
		).toBe("all");
	});
	it("keeps old links using all matching for independent address and label groups", () => {
		for (const query of [
			"?from=supplier%40example.test&to=buyer%40example.test",
			"?addressMatch=OR&labelMatch=OR",
		]) {
			const values = load(query);
			expect(values.addressMatch).toBe("ALL");
			expect(values.labelMatch).toBe("ALL");
			expect(values.labelIds).toEqual([]);
		}
	});
	it("reopens both any groups without losing dates, attachment or unknown label constraints", () => {
		const fields = {
			...emptyMailSearch,
			from: "supplier@example.test",
			to: "buyer@example.test",
			addressMatch: "ANY" as const,
			labelIds: ["label-priority", "label-unavailable"],
			labelMatch: "ANY" as const,
			after: "2026-10-01",
			before: "2026-10-08",
			attachment: "quote.pdf",
			attachmentFilter: "has" as const,
			keywordField: "subject" as const,
		};
		const query = serialize(
			"?q=quote&scope=shared&folder=sent",
			mailSearchFilterUpdates(fields),
		);
		const values = load(query);
		expect(values).toMatchObject(fields);
		const input = mailSearchFilterInput(
			{
				...values,
				attachmentFilter: effectiveMailAttachmentFilter(
					values.attachmentFilter,
					values.hasAttachment,
				),
			},
			"Asia/Shanghai",
		);
		expect(input).toMatchObject({
			addressMatch: "ANY",
			labelIds: fields.labelIds,
			labelMatch: "ANY",
			attachmentFilter: "has",
		});
		expect(input.after).toBe("2026-09-30T16:00:00.000Z");
		expect(input.before).toBe("2026-10-08T16:00:00.000Z");
		expect(
			mailSearchFilterInput(
				{ ...values, attachmentFilter: "all" },
				"America/Los_Angeles",
			),
		).toMatchObject({
			after: "2026-10-01T07:00:00.000Z",
			before: "2026-10-09T07:00:00.000Z",
		});
		const params = new URLSearchParams(query);
		expect(params.get("q")).toBe("quote");
		expect(params.get("scope")).toBe("shared");
		expect(params.get("folder")).toBe("sent");
	});
	it("clears advanced groups and legacy attachment without clearing the list context", () => {
		const query = serialize(
			"?q=quote&scope=shared&folder=sent&mailboxAccountId=account-one&hasAttachment=true&from=supplier%40example.test&to=buyer%40example.test&addressMatch=ANY&labelIds=label-one,label-two&labelMatch=ANY&after=2026-10-01&before=2026-10-08&attachment=quote.pdf&keywordField=subject&attachmentFilter=has",
			mailSearchFilterUpdates(emptyMailSearch),
		);
		const params = new URLSearchParams(query);
		expect([...params.keys()].sort()).toEqual([
			"folder",
			"mailboxAccountId",
			"q",
			"scope",
		]);
		expect(load(query)).toMatchObject({
			...emptyMailSearch,
			attachmentFilter: null,
			hasAttachment: false,
		});
		expect(params.get("mailboxAccountId")).toBe("account-one");
	});
	it("retains oversized and unavailable URL labels for explicit rejection rather than broadening a filter", () => {
		const labelIds = Array.from(
			{ length: 21 },
			(_, index) => `unavailable-${index}`,
		);
		const values = load(serialize({ labelIds, labelMatch: "ALL" }));
		expect(values.labelIds).toEqual(labelIds);
		expect(
			mailSearchFilterInput(
				{
					...emptyMailSearch,
					...values,
					attachmentFilter: "all",
				},
				"Asia/Shanghai",
			).labelIds,
		).toEqual(labelIds);
	});
});
