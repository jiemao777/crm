import { expect, test } from "bun:test";
import {
	QueryClient,
	type QueryKey,
	QueryObserver,
} from "@tanstack/react-query";
import { createTRPCClient } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { AppRouter } from "api/app-router";
import { createCrmCache } from "../lib/trpc/cache";

function fixture() {
	const queryClient = new QueryClient();
	const trpc = createTRPCOptionsProxy<AppRouter>({
		client: createTRPCClient<AppRouter>({ links: [] }),
		queryClient,
	});
	const cache = createCrmCache(trpc, queryClient);
	const subscriptions: (() => void)[] = [];
	function observe(queryKey: QueryKey) {
		let calls = 0;
		const observer = new QueryObserver(queryClient, {
			queryKey,
			initialData: 0,
			staleTime: Infinity,
			queryFn: async () => ++calls,
		});
		subscriptions.push(observer.subscribe(() => {}));
		return () => calls;
	}
	function clear() {
		for (const off of subscriptions) off();
		queryClient.clear();
	}
	return { cache, trpc, queryClient, observe, clear };
}

for (const outcome of ["success", "error"] as const) {
	test(`manual mail refresh (${outcome}) fetches each affected active query once`, async () => {
		const { cache, trpc, observe, clear } = fixture();
		try {
			const connections = [
				trpc.google.status.queryKey(),
				trpc.google.zohoStatus.queryKey(),
				trpc.mailAccounts.list.queryKey(),
				trpc.dashboard.summary.queryKey(),
				trpc.activities.timelineCounts.queryKey(),
				trpc.companies.list.queryKey({ page: 1 }),
				trpc.contacts.byId.queryKey({ id: "contact" }),
			].map(observe);
			const mail = [
				trpc.google.threads.queryKey({ page: 1 }),
				trpc.google.thread.queryKey({ threadId: "t" }),
				trpc.google.mailCounts.queryKey(),
				trpc.mailWork.pendingList.queryKey(),
				trpc.mailWork.summary.queryKey(),
				trpc.mailWork.assignees.queryKey({ threadId: "t" }),
				trpc.dashboard.insights.queryKey(),
				trpc.google.drafts.queryKey(),
				trpc.mailAutomation.jobsList.queryKey(),
			].map(observe);
			const unrelated = observe(trpc.access.me.queryKey());
			await cache.mailRefresh(outcome);
			expect(connections.map((count) => count())).toEqual(
				connections.map(() => 1),
			);
			expect(mail.map((count) => count())).toEqual(
				mail.map(() => (outcome === "success" ? 1 : 0)),
			);
			expect(unrelated()).toBe(0);
		} finally {
			clear();
		}
	});
}

test("mail work changes also invalidate pending mail without fetching hidden pages", async () => {
	const { cache, trpc, queryClient, observe, clear } = fixture();
	try {
		const pending = observe(trpc.mailWork.pendingList.queryKey({ page: 1 }));
		const hidden: QueryKey = trpc.mailWork.pendingList.queryKey({ page: 2 });
		queryClient.setQueryData(hidden, []);
		await cache.mailWork();
		expect(pending()).toBe(1);
		expect(queryClient.getQueryState(hidden)?.isInvalidated).toBe(true);
	} finally {
		clear();
	}
});

for (const action of ["mailAccounts", "mailSharing"] as const) {
	test(`${action} refreshes pending mail and the affected access data once`, async () => {
		const { cache, trpc, observe, clear } = fixture();
		try {
			const shared = [
				trpc.mailAccounts.list.queryKey(),
				trpc.mailAccounts.grants.queryKey({ accountId: "a" }),
				trpc.mailSharing.list.queryKey(),
				trpc.mailWork.pendingList.queryKey({ page: 1 }),
				trpc.mailWork.assignees.queryKey({ threadId: "t" }),
				trpc.google.threads.queryKey(),
				trpc.google.thread.queryKey({ threadId: "t" }),
				trpc.google.mailCounts.queryKey(),
				trpc.activities.timelineCounts.queryKey(),
				trpc.contacts.byId.queryKey({ id: "c" }),
				trpc.dashboard.summary.queryKey(),
			].map(observe);
			const accounts = [
				trpc.access.me.queryKey(),
				trpc.mailSettings.preferences.queryKey({}),
				trpc.google.status.queryKey(),
				trpc.google.zohoStatus.queryKey(),
				trpc.google.draft.queryKey({ draftId: "d" }),
				trpc.mailAutomation.jobsList.queryKey(),
			].map(observe);
			const unrelated = observe(trpc.companies.list.queryKey());
			await cache[action]();
			expect(shared.map((count) => count())).toEqual(shared.map(() => 1));
			expect(accounts.map((count) => count())).toEqual(
				accounts.map(() => (action === "mailAccounts" ? 1 : 0)),
			);
			expect(unrelated()).toBe(0);
		} finally {
			clear();
		}
	});
}

test("delivery refreshes sent mail, drafts and dashboard together", async () => {
	const { cache, trpc, observe, clear } = fixture();
	try {
		const queries = [
			trpc.google.thread.queryKey({ threadId: "t" }),
			trpc.google.drafts.queryKey(),
			trpc.mailWork.pendingList.queryKey(),
			trpc.dashboard.insights.queryKey(),
			trpc.mailAutomation.jobsList.queryKey(),
		].map(observe);
		await cache.mailDelivery();
		expect(queries.map((count) => count())).toEqual([1, 1, 1, 1, 1]);
	} finally {
		clear();
	}
});

test("record-only settlement keeps list updates in the background and respects the requested id", async () => {
	const { cache, trpc, queryClient, observe, clear } = fixture();
	const list: QueryKey = trpc.companies.list.queryKey({ page: 2 });
	const deferred = Promise.withResolvers<number>();
	const stop = new QueryObserver(queryClient, {
		queryKey: list,
		initialData: 0,
		staleTime: Infinity,
		queryFn: () => deferred.promise,
	}).subscribe(() => {});
	try {
		const edited: QueryKey = trpc.companies.byId.queryKey({ id: "edited" });
		const other = observe(trpc.companies.byId.queryKey({ id: "other" }));
		observe(edited);
		await cache.company("edited", { settle: "record" });
		expect(queryClient.getQueryState(edited)?.data).toBe(1);
		expect(queryClient.getQueryState(list)?.fetchStatus).toBe("fetching");
		expect(other()).toBe(0);
	} finally {
		deferred.resolve(1);
		stop();
		clear();
	}
});
