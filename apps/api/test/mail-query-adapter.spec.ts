import { expect, test } from "bun:test";
import { GoogleRouter } from "../src/google/google.router";
import type { MailListInput } from "../src/mail/mail-list";

function fixture() {
	const calls: { input: MailListInput; userId?: string }[] = [];
	const router = new GoogleRouter(
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{
			threads: async (input: MailListInput, userId?: string) => {
				calls.push({ input, userId });
				return { threads: [], nextCursor: null };
			},
		} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
		{} as never,
	);
	return { router, calls };
}

test("the mail query adapter forwards new search fields and strips internal owner overrides", async () => {
	const { router, calls } = fixture();
	const input = {
		folder: "all",
		mailboxAccountIds: ["account-one", "account-two"],
		replyState: "unreplied" as const,
		address: "buyer@example.test",
		companySearch: "Buyer company",
		systemTagIds: ["11", "13"],
		addressMatch: "ANY" as const,
		mailOwnerIds: ["foreign-owner"],
	};
	await router.threads({ user: { id: "adapter-actor" } } as never, input);
	expect(calls).toHaveLength(1);
	expect(calls[0]?.userId).toBe("adapter-actor");
	expect(calls[0]?.input).toMatchObject({
		mailboxAccountIds: ["account-one", "account-two"],
		replyState: "unreplied",
		address: "buyer@example.test",
		companySearch: "Buyer company",
		systemTagIds: ["11", "13"],
		addressMatch: "ANY",
	});
	expect(calls[0]?.input).not.toHaveProperty("mailOwnerIds");
});

test("invalid system tags and oversized mailbox selections never reach the query service", async () => {
	const { router, calls } = fixture();
	const ctx = { user: { id: "adapter-actor" } } as never;
	await expect(
		router.threads(ctx, { folder: "all", systemTagIds: ["unknown-tag"] }),
	).rejects.toThrow();
	await expect(
		router.threads(ctx, {
			folder: "all",
			mailboxAccountIds: Array.from(
				{ length: 21 },
				(_, index) => `account-${index}`,
			),
		}),
	).rejects.toThrow();
	expect(calls).toEqual([]);
});
