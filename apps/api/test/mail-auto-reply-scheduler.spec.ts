import { expect, test } from "bun:test";
import { MailAutoReplySchedulerService } from "../src/mail-settings/mail-auto-reply-scheduler.service";

test("a failed automatic reply does not prevent later deliveries in the batch", async () => {
	const previousSending = process.env.MAIL_SENDING_ENABLED;
	const previousQueue = process.env.MAIL_SEND_QUEUE_ENABLED;
	const calls: string[] = [];
	const scheduler = new MailAutoReplySchedulerService(
		{
			mailAutoReplyDelivery: {
				findMany: async () => [{ id: "failed" }, { id: "later" }],
			},
		} as never,
		{
			recoverExpired: async () => {
				calls.push("recover");
			},
		} as never,
		{
			run: async (id: string) => {
				calls.push(id);
				if (id === "failed") throw new Error("private provider error");
			},
		} as never,
		{
			runDue: async () => {
				calls.push("events");
			},
		} as never,
	);
	try {
		process.env.MAIL_SENDING_ENABLED = "true";
		process.env.MAIL_SEND_QUEUE_ENABLED = "true";
		await scheduler.runDue();
		expect(calls).toEqual(["recover", "events", "failed", "later"]);
		calls.length = 0;
		process.env.MAIL_SENDING_ENABLED = "false";
		await scheduler.runDue();
		expect(calls).toEqual([]);
	} finally {
		if (previousSending === undefined) delete process.env.MAIL_SENDING_ENABLED;
		else process.env.MAIL_SENDING_ENABLED = previousSending;
		if (previousQueue === undefined) delete process.env.MAIL_SEND_QUEUE_ENABLED;
		else process.env.MAIL_SEND_QUEUE_ENABLED = previousQueue;
	}
});
