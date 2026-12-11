import { expect, test } from "bun:test";
import {
	type DehydratedState,
	dehydrate,
	hydrate,
	QueryClient,
	QueryObserver,
} from "@tanstack/react-query";
import { resolveMailSettingsAccess } from "../app/(app)/[slug]/settings/mail/mail-settings-state";
import { dehydrateForBrowser } from "../lib/trpc/dehydrate";

const queryKey = ["access.me"];
const queryFn = async () => ({ userId: "member-a" });

async function openAfterPolling(
	createState: (client: QueryClient) => DehydratedState,
) {
	const browser = new QueryClient();
	for (let count = 0; count < 40; count += 1)
		await browser.fetchQuery({ queryKey, queryFn, staleTime: 0 });
	const observer = new QueryObserver(browser, {
		queryKey,
		queryFn,
		staleTime: 0,
		refetchOnMount: "always",
	});
	const unsubscribe = observer.subscribe(() => {});
	await Bun.sleep(5);
	const server = new QueryClient();
	await server.prefetchQuery({ queryKey, queryFn });
	hydrate(browser, createState(server));
	await observer.refetch();
	const result = observer.getCurrentResult();
	unsubscribe();
	browser.clear();
	server.clear();
	return resolveMailSettingsAccess(result, "member-a", true, true).status;
}

test("长时间使用后打开邮件设置，服务端数据不会让权限检查一直等待", async () => {
	expect(await openAfterPolling(dehydrate)).toBe("checking");
	expect(await openAfterPolling(dehydrateForBrowser)).toBe("ready");
});
