import type {
	CustomerContactEvent,
	CustomerFollowUpEvent,
} from "@crm/db/customer-follow-rules";
import { customerConfiguredContactFacts } from "./customer-follow-contact-facts";

const CONTACT_EVENT: Record<CustomerFollowUpEvent, CustomerContactEvent> = {
	refer_follow_contact_send_message: "refer_contact_send_message",
	refer_follow_send_mail: "refer_send_mail",
	refer_follow_edm: "refer_edm",
	refer_follow_remark: "refer_remark",
};

export function customerConfiguredFollowUpFacts(
	events: readonly CustomerFollowUpEvent[],
	since: Date,
	until: Date,
) {
	const selection = [...new Set(events)];
	const facts = customerConfiguredContactFacts(
		selection.map((event) => CONTACT_EVENT[event]),
		since,
		until,
	);
	return {
		where: facts.where,
		unsupported: selection.filter((event) =>
			facts.unsupported.includes(CONTACT_EVENT[event]),
		),
	};
}
