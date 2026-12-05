import { describe, expect, it } from "bun:test";
import {
	currentMailImpact,
	currentMailPreview,
	nextMailImpactPage,
} from "../app/(app)/[slug]/settings/access/mail-impact-state";
import type { RouterOutputs } from "../lib/trpc/types";

type Preview = RouterOutputs["access"]["preview"];
type Impact = RouterOutputs["access"]["mailImpact"];
const fingerprint = "1".repeat(64);
const ready = {
	started: true,
	fetching: false,
	error: false,
	fetchedAfterMount: true,
};
const member: Impact["member"] = {
	userId: "member-a",
	name: "Member A",
	email: "member-a@example.test",
	systemRole: "member",
	disabled: false,
	active: true,
	mailActions: { compatibility: [], granular: [], changedActions: [] },
};
const preview: Preview = {
	fingerprint,
	version: 3,
	enabled: false,
	rows: [],
	totalCompanies: 0,
	totalContacts: 0,
	mailImpact: {
		currentEnabled: false,
		targetEnabled: true,
		totalMembers: 1,
		activeMembers: 1,
		disabledMembers: 0,
		changedActionMemberCount: 0,
		mailboxAccountRecordCount: 0,
		legacyZohoMailboxCount: 1,
		legacyGoogleIdentityCount: 1,
		legacyShareRecordCount: 0,
		legacyGrantRecordCount: 0,
		accountGrantRecordCount: 0,
		actionScope: "GLOBAL_ELIGIBILITY",
		accountCoverage: "MAILBOX_ACCOUNT_RECORDS_ONLY",
		historicalMessagesCompared: false,
		mappingsApplied: false,
		assignmentsChanged: 0,
		mailboxGrantsChanged: 0,
		members: { items: [member], nextCursor: null },
	},
};
const detail: Impact = {
	fingerprint,
	currentEnabled: false,
	targetEnabled: true,
	member,
	accounts: { items: [], nextCursor: null },
	legacyZohoMailboxCount: 1,
	legacyGoogleIdentityCount: 1,
	actionScope: "GLOBAL_ELIGIBILITY",
	accountCoverage: "MAILBOX_ACCOUNT_RECORDS_ONLY",
	historicalMessagesCompared: false,
	mappingsApplied: false,
};

describe("mail migration preview authorization and freshness", () => {
	it("exposes only a fresh requested preview and matching member detail", () => {
		const current = currentMailPreview(ready, preview);
		expect(current).toBe(preview);
		expect(currentMailImpact(current, member.userId, ready, detail)).toBe(
			detail,
		);
		expect(preview.enabled).toBe(false);
		expect(preview.version).toBe(3);
		expect(preview.mailImpact.mappingsApplied).toBe(false);
	});

	it("hides cached results before generation, during refresh, and after preview access is revoked", () => {
		for (const state of [
			{ ...ready, started: false },
			{ ...ready, fetching: true },
			{ ...ready, error: true },
			{ ...ready, fetchedAfterMount: false },
		]) {
			const current = currentMailPreview(state, preview);
			expect(current).toBeUndefined();
			expect(
				currentMailImpact(current, member.userId, ready, detail),
			).toBeUndefined();
		}
	});

	it("removes the entire formerly successful preview after a detail 403 or CONFLICT", () => {
		expect(currentMailPreview(ready, preview)).toBe(preview);
		expect(currentMailImpact(preview, member.userId, ready, detail)).toBe(
			detail,
		);
		for (const code of ["FORBIDDEN", "CONFLICT"]) {
			const error = new Error(code);
			const current = currentMailPreview(
				{ ...ready, detailError: !!error },
				preview,
			);
			expect(current).toBeUndefined();
			expect(
				currentMailImpact(
					current,
					member.userId,
					{ ...ready, error: true },
					detail,
				),
			).toBeUndefined();
		}
	});

	it("rejects member pages and mailbox details from a changed configuration fingerprint", () => {
		const changed = "2".repeat(64);
		expect(
			currentMailPreview(
				{ ...ready, expectedFingerprint: fingerprint },
				{ ...preview, fingerprint: changed },
			),
		).toBeUndefined();
		expect(
			currentMailPreview({ ...ready, detailFingerprint: changed }, preview),
		).toBeUndefined();
		expect(
			currentMailImpact(preview, member.userId, ready, {
				...detail,
				fingerprint: changed,
			}),
		).toBeUndefined();
		expect(
			currentMailPreview(
				{ ...ready, expectedFingerprint: changed },
				{ ...preview, fingerprint: changed },
			)?.fingerprint,
		).toBe(changed);
	});

	it("rejects old member detail when selecting another member or refetching an account page", () => {
		expect(
			currentMailImpact(preview, "member-b", ready, detail),
		).toBeUndefined();
		expect(
			currentMailImpact(preview, undefined, ready, detail),
		).toBeUndefined();
		expect(
			currentMailImpact(
				preview,
				member.userId,
				{ ...ready, fetching: true },
				detail,
			),
		).toBeUndefined();
		expect(
			currentMailImpact(
				preview,
				member.userId,
				{ ...ready, fetchedAfterMount: false },
				detail,
			),
		).toBeUndefined();
		expect(
			currentMailImpact(preview, "member-b", ready, {
				...detail,
				member: { ...member, userId: "member-b" },
			})?.member.userId,
		).toBe("member-b");
	});

	it("does not stack the same next-page cursor twice or accept an absent next page", () => {
		const first = nextMailImpactPage([], "account-025");
		const second = nextMailImpactPage(first, "account-050");
		expect(second).toEqual(["account-025", "account-050"]);
		expect(nextMailImpactPage(second, "account-050")).toBe(second);
		expect(nextMailImpactPage(second, null)).toBe(second);
		expect(first).toEqual(["account-025"]);
	});
});
