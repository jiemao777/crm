import { describe, expect, it } from "bun:test";
import {
	currentImportLedger,
	currentImportReview,
	currentImportSources,
	importAccessDenied,
	importHistoryQueryKey,
	importQueryKey,
	validImportTarget,
} from "../app/(app)/[slug]/mail/mail-import-state";

const ready = { isError: false, isFetchedAfterMount: true, isFetching: false };
const account = { id: "account-a", enabled: true };
const folder = { id: "folder-a", mailboxAccountId: account.id };
const organization = { accounts: [account], folders: [folder] };
const job = { id: "job-a", version: 3, filename: "private-archive.zip" };
const sourceState = {
	open: true,
	userId: "member-a",
	canRead: true,
	organization: ready,
	jobs: ready,
};

describe("mail import cached data and actions", () => {
	it("keeps the tRPC key shape and path prefix while isolating members", () => {
		const key = importQueryKey(
			[["mailImport", "entries"], { input: { id: job.id }, type: "query" }],
			"member-a",
		);
		expect(key).toHaveLength(2);
		expect(key[0]).toEqual(["mailImport", "entries"]);
		expect(key[1].input).toEqual({ id: job.id });
		expect(key[1].type).toBe("query");
		expect(key[1].importViewerId).toBe("member-a");
		expect(importQueryKey(key, "member-b")).not.toEqual(key);
	});
	it("isolates every import-history navigation while keeping cursor input and invalidation prefix", () => {
		const input = { cursor: "2026-10-08T00:00:00.000Z|job-a", limit: 20 };
		const base = [
			["mailImport", "listPage"],
			{ input, type: "query" as const },
		] satisfies Parameters<typeof importHistoryQueryKey>[0];
		const first = importHistoryQueryKey(base, "member-a", 1);
		const returned = importHistoryQueryKey(base, "member-a", 3);
		expect(first).toHaveLength(2);
		expect(first[0]).toEqual(["mailImport", "listPage"]);
		expect(first[1].input).toBe(input);
		expect(returned[1].input).toBe(input);
		expect(first).not.toEqual(returned);
		expect(returned).not.toEqual(importHistoryQueryKey(base, "member-b", 3));
		expect(first[1].type).toBe("query");
	});

	it("hides previously successful sources after either query fails or access is absent", () => {
		expect(currentImportSources(sourceState, organization, [job])).toEqual({
			organization,
			jobs: [job],
		});
		for (const state of [
			{ ...sourceState, open: false },
			{ ...sourceState, userId: undefined },
			{ ...sourceState, canRead: false },
			{ ...sourceState, accessDenied: true },
			{ ...sourceState, jobs: { ...ready, isError: true } },
			{ ...sourceState, organization: { ...ready, isError: true } },
			{ ...sourceState, jobs: { ...ready, isFetchedAfterMount: false } },
			{
				...sourceState,
				organization: { ...ready, isFetchedAfterMount: false },
			},
		])
			expect(currentImportSources(state, organization, [job])).toBeUndefined();
		expect(currentImportSources(sourceState, undefined, [job])).toBeUndefined();
		expect(
			currentImportSources(sourceState, organization, undefined),
		).toBeUndefined();
	});

	it("retains valid sources during ordinary background polling", () => {
		expect(
			currentImportSources(
				{
					...sourceState,
					jobs: { ...ready, isFetching: true },
					organization: { ...ready, isFetching: true },
				},
				organization,
				[job],
			),
		).toEqual({ organization, jobs: [job] });
	});

	it("does not display cached entries or page cursors during selection refresh or failure", () => {
		const ledger = {
			items: [{ entryKey: "private-entry.eml" }],
			nextCursor: 19,
		};
		expect(currentImportLedger(ready, ledger, job.id)).toBe(ledger);
		for (const state of [
			{ ...ready, isError: true },
			{ ...ready, isFetching: true },
			{ ...ready, isFetchedAfterMount: false },
		])
			expect(currentImportLedger(state, ledger, job.id)).toBeUndefined();
		expect(currentImportLedger(ready, ledger, undefined)).toBeUndefined();
	});

	it("requires a currently visible, unchanged job and write access for confirmation", () => {
		const review = { job };
		expect(currentImportReview([job], review, true)).toBe(job);
		expect(currentImportReview([job], review, false)).toBeUndefined();
		expect(currentImportReview([], review, true)).toBeUndefined();
		expect(
			currentImportReview([{ ...job, version: 4 }], review, true),
		).toBeUndefined();
		expect(
			currentImportReview([{ ...job, id: "job-b" }], review, true),
		).toBeUndefined();
		expect(currentImportReview([job], null, true)).toBeUndefined();
	});

	it("rejects old upload targets after account, folder, or write access changes", () => {
		const options = { mailboxAccountId: account.id, folderId: folder.id };
		expect(validImportTarget(true, [account], [folder], options)).toBe(true);
		expect(validImportTarget(false, [account], [folder], options)).toBe(false);
		expect(validImportTarget(true, [], [folder], options)).toBe(false);
		expect(
			validImportTarget(
				true,
				[{ ...account, enabled: false }],
				[folder],
				options,
			),
		).toBe(false);
		expect(validImportTarget(true, [account], [], options)).toBe(false);
		expect(
			validImportTarget(
				true,
				[account],
				[{ ...folder, mailboxAccountId: "account-b" }],
				options,
			),
		).toBe(false);
		expect(
			validImportTarget(
				true,
				[account],
				[{ ...folder, mailboxAccountId: null }],
				options,
			),
		).toBe(true);
		expect(
			validImportTarget(true, [account], [], { ...options, folderId: null }),
		).toBe(true);
	});

	it("distinguishes revoked access from ordinary task validation errors", () => {
		expect(importAccessDenied({ data: { code: "FORBIDDEN" } })).toBe(true);
		expect(importAccessDenied({ data: { code: "UNAUTHORIZED" } })).toBe(true);
		expect(importAccessDenied({ status: 403 })).toBe(true);
		expect(importAccessDenied({ status: 401 })).toBe(true);
		expect(importAccessDenied({ data: { code: "BAD_REQUEST" } })).toBe(false);
		expect(importAccessDenied({ status: 400 })).toBe(false);
		expect(importAccessDenied(new Error("Task changed."))).toBe(false);
		expect(importAccessDenied(null)).toBe(false);
	});
});
