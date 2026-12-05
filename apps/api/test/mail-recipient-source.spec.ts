import { describe, expect, it } from "bun:test";
import type { Db } from "@crm/db";
import { ConversationService } from "../src/google/conversation.service";
import { recipientSuggestionInput } from "../src/google/google.contracts";

function service() {
	let mailWhere: unknown;
	const db = {
		member: { findUnique: async () => ({ role: "member" }) },
		user: {
			findUnique: async () => ({ disabledAt: null }),
			findMany: async () => [
				{ name: "Colleague", email: "shared@example.com" },
			],
		},
		contact: {
			findMany: async () => [
				{
					nickname: null,
					firstName: "Customer",
					lastName: null,
					email: "shared@example.com",
				},
			],
		},
		emailMessage: {
			findMany: async (args: { where: unknown }) => {
				mailWhere = args.where;
				return [
					{
						fromEmail: "shared@example.com",
						fromName: "Recent sender",
						recipients: [
							{ email: "visible@example.com", name: "Visible", kind: "to" },
							{ email: "hidden@example.com", name: "Hidden", kind: "bcc" },
						],
					},
				];
			},
		},
	};
	return {
		value: new ConversationService(
			db as unknown as Db,
			{} as never,
			{} as never,
		),
		where: () => mailWhere,
	};
}

describe("recipient source selection", () => {
	it("filters before deduplication and limiting so customers cannot crowd out history", async () => {
		const target = service();
		expect(
			await target.value.recipientSuggestions(
				{ source: "history", limit: 1 },
				"reader",
			),
		).toEqual([
			{ name: "Recent sender", email: "shared@example.com", source: "history" },
		]);
		expect(JSON.stringify(target.where())).toContain("reader");
	});
	it("retains default priority and keeps Bcc out of history results", async () => {
		const target = service();
		expect(
			(await target.value.recipientSuggestions({}, "reader"))[0]?.source,
		).toBe("contact");
		const history = await target.value.recipientSuggestions(
			{ source: "history" },
			"reader",
		);
		expect(history.map((entry) => entry.email)).toEqual([
			"shared@example.com",
			"visible@example.com",
		]);
		expect(
			await target.value.recipientSuggestions({ source: "user" }, "reader"),
		).toEqual([
			{ name: "Colleague", email: "shared@example.com", source: "user" },
		]);
	});
	it("rejects invalid source input and unauthenticated requests", async () => {
		expect(
			recipientSuggestionInput.safeParse({ source: "all-workspaces" }).success,
		).toBe(false);
		await expect(
			service().value.recipientSuggestions({ source: "history" }),
		).rejects.toThrow();
	});
	it("keeps known private customer emails out of the sidebar other group", async () => {
		expect(
			await service().value.recipientSuggestions(
				{ source: "history", excludeContacts: true },
				"reader",
			),
		).toEqual([
			{ name: "Visible", email: "visible@example.com", source: "history" },
		]);
	});
});
