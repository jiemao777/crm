import {
	CUSTOMER_CONTACT_EVENTS,
	CUSTOMER_FOLLOW_UP_EVENTS,
} from "@crm/db/customer-follow-rules";
import { z } from "zod";

const version = z.number().int().min(1).max(2147483647);
const contactEvents = z
	.array(z.enum(CUSTOMER_CONTACT_EVENTS))
	.max(CUSTOMER_CONTACT_EVENTS.length)
	.refine(
		(events) => new Set(events).size === events.length,
		"联系事件不能重复",
	);
const followUpEvents = z
	.array(z.enum(CUSTOMER_FOLLOW_UP_EVENTS))
	.max(CUSTOMER_FOLLOW_UP_EVENTS.length)
	.refine(
		(events) => new Set(events).size === events.length,
		"跟进事件不能重复",
	);

export const customerFollowRulesSaveInput = z.discriminatedUnion("section", [
	z
		.object({ section: z.literal("CONTACT"), version, events: contactEvents })
		.strict(),
	z
		.object({
			section: z.literal("FOLLOW_UP"),
			version,
			events: followUpEvents,
		})
		.strict(),
]);
