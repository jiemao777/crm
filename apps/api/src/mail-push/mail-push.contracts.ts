import { z } from "zod";

export const pushSubscriptionInput = z
	.object({
		endpoint: z.url().max(2000),
		p256dh: z.string().min(1).max(500),
		auth: z.string().min(1).max(500),
		slug: z.string().min(1).max(100),
	})
	.strict();

export const pushUnsubscribeInput = z
	.object({ endpoint: z.url().max(2000) })
	.strict();

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInput>;
