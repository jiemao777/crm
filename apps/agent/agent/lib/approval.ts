import type { Approval, ApprovalPolicy } from "eve/tools/approval";
import { taskAccessAllowed } from "./access";
import { APP_AUTH } from "./app-auth";

export function isAutomated(session: {
	auth: {
		current?: {
			authenticator?: string;
			principalId?: string;
			principalType?: string;
		} | null;
	};
}): boolean {
	const auth = session.auth.current;
	return (
		auth?.authenticator === APP_AUTH.authenticator &&
		auth.principalId === APP_AUTH.principalId &&
		auth.principalType === APP_AUTH.principalType
	);
}

export const sharedRecordWrite: ApprovalPolicy = async ({ session, toolInput }) => {
	const attributes = session.auth.current?.attributes;
	const userId =
		typeof attributes?.userId === "string"
			? attributes.userId
			: session.auth.current?.principalType === "user"
				? session.auth.current.principalId
				: null;
	if (
		userId &&
		!(await taskAccessAllowed({
			id:
				typeof attributes?.taskId === "string" ? attributes.taskId : undefined,
			userId,
			companyId:
				typeof toolInput?.companyId === "string"
					? toolInput.companyId
					: undefined,
			contactId:
				typeof toolInput?.contactId === "string"
					? toolInput.contactId
					: undefined,
		}))
	)
		return {
			type: "denied",
			reason: "The initiating user no longer has permission for this record.",
		};
	if (!isAutomated(session)) return "user-approval";
	if (session.auth.current?.attributes.taskKind === "mail-intake") {
		return {
			type: "denied",
			reason:
				"Mailbox tasks cannot publish private correspondence to shared research records.",
		};
	}
	return "not-applicable";
};

export function sensitiveWrite(instead: string): Approval {
	return ({ session }) =>
		isAutomated(session)
			? {
					type: "denied" as const,
					reason: `Not something to do unattended. ${instead}`,
				}
			: "user-approval";
}
