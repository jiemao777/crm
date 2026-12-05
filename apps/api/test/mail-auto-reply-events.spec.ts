import { expect, test } from "bun:test";
import { MailAutoReplyEventsService } from "../src/mail-settings/mail-auto-reply-events.service";

test("failure persisting one retry leaves that event pending and processes the next event", async () => {
	const now = new Date("2026-10-10T00:00:00Z");
	const pending = ["failed", "later"].map((id) => ({
		id,
		userId: "owner",
		mailboxAccountId: "account",
		messageId: id,
		processedAt: null as Date | null,
	}));
	const writes: string[] = [];
	const reservations: string[] = [];
	const service = new MailAutoReplyEventsService(
		{
			mailAutoReplyEvent: {
				findMany: async () => pending,
				updateMany: async (input: {
					where: { id: string };
					data: { processedAt?: Date };
				}) => {
					writes.push(input.where.id);
					if (input.where.id === "failed")
						throw new Error("Injected storage failure");
					const event = pending.find((item) => item.id === input.where.id);
					if (event && input.data.processedAt)
						event.processedAt = input.data.processedAt;
					return { count: 1 };
				},
			},
		} as never,
		{
			reserve: async (_user: string, _account: string, message: string) => {
				reservations.push(message);
				if (message === "failed")
					throw new Error("Injected reservation failure");
				return null;
			},
		} as never,
	);
	expect(await service.runDue(now)).toBe(2);
	expect(reservations).toEqual(["failed", "later"]);
	expect(writes).toEqual(["failed", "later"]);
	expect(pending[0]?.processedAt).toBeNull();
	expect(pending[1]?.processedAt).toEqual(now);
});
