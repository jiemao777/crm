import type { CustomerProfileDraft } from "./customer-profile-edit";

export type CustomerProfileEditSession = {
	companyId: string;
	signature: string;
	initial: CustomerProfileDraft;
	draft: CustomerProfileDraft;
	customEdits: Record<string, string>;
};

let active: CustomerProfileEditSession | null = null;

export function profileEditSignature(draft: CustomerProfileDraft): string {
	return JSON.stringify(draft);
}

export function readProfileEditSession(
	companyId: string,
	signature: string,
): CustomerProfileEditSession | null {
	if (typeof window === "undefined") return null;
	if (!active || active.companyId !== companyId) return null;
	if (active.signature !== signature) {
		active = null;
		return null;
	}
	return active;
}

export function writeProfileEditSession(
	session: CustomerProfileEditSession,
): void {
	if (typeof window === "undefined") return;
	active = session;
}

export function clearProfileEditSession(companyId: string): void {
	if (typeof window === "undefined") return;
	if (active?.companyId === companyId) active = null;
}
