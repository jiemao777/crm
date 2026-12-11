import { type AccessGrant, grantScopes } from "@crm/db/access-policy";

export const views = [
	"pending",
	"aged",
	"waiting",
	"dueSoon",
	"overdue",
	"today",
	"all",
] as const;
export const assignmentBacklogHours = 24;
export const dueSoonHours = 2;
export type QueueView = (typeof views)[number];
export const origins = ["all", "captured", "imported"] as const;
export type InquiryOrigin = (typeof origins)[number];
export type EventKind = "arrival" | "assign" | "alert" | "reply";
export type OperationsEvent = {
	id: string;
	messageId: string;
	kind: EventKind;
	at: string;
	observedAt: string;
	title: string;
	country: string | null;
	owner: string | null;
	ownerId: string | null;
};
export type InquiryRow = {
	imported: boolean;
	messageId: string;
	title: string;
	country: string | null;
	request: string;
	receivedAt: string;
	assignedAt: string | null;
	owner: string | null;
	ownerId: string | null;
	status: string;
	version: number;
};
export type Snapshot = {
	counts: Record<QueueView, number>;
	workloads: {
		ownerId: string;
		name: string;
		pending: number;
		overdue: number;
	}[];
	rows: InquiryRow[];
	alerts: InquiryRow[];
	total: number;
	hours: number;
	page: number;
	now: string;
};
export type EventPage = {
	events: OperationsEvent[];
	until: string;
	more: boolean;
};
export const OPERATIONS_OWNER_EMAIL = "peter@pangoogroup.com";
export function operationsAccess(
	slug: string,
	email: string,
	permission: { roles: { id: string }[]; grants: AccessGrant[] } | undefined,
) {
	const operator =
		permission?.roles.some((r) => r.id === "access-inquiry-operations") ??
		false;
	const eligible =
		!!permission &&
		slug === "pangoo" &&
		email.trim().toLowerCase() === OPERATIONS_OWNER_EMAIL &&
		["read", "assign"].every((action) =>
			grantScopes(
				permission.grants,
				"website_inquiry",
				action as "read" | "assign",
			).includes("all"),
		);
	return { eligible, defaultOperations: eligible && operator };
}
