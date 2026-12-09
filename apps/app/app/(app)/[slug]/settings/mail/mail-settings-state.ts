import type { TRPCQueryKey } from "@trpc/tanstack-react-query";
import { z } from "zod";
import { parseRecipientInput } from "@/lib/mail-recipients";

export type ComposePreferenceField = MailComposePreferenceKey;

export type MailSettingsQueryState = {
	isError: boolean;
	isFetchedAfterMount: boolean;
	isFetching: boolean;
};

export type MailSettingsAccessQueryState = MailSettingsQueryState & {
	isPending: boolean;
};

export type MailSettingsAccessState =
	| { status: "checking" }
	| { status: "error" }
	| { status: "denied" }
	| { status: "ready"; userId: string; canRead: true; canWrite: boolean };

export function resolveMailSettingsAccess(
	query: MailSettingsAccessQueryState,
	userId: string | undefined,
	canReadPermission: boolean,
	canWritePermission: boolean,
): MailSettingsAccessState {
	if (
		query.isPending ||
		(!query.isFetchedAfterMount && (!query.isError || query.isFetching))
	)
		return { status: "checking" };
	if (query.isError) return { status: "error" };
	if (!userId || !canReadPermission) return { status: "denied" };
	return {
		status: "ready",
		userId,
		canRead: true,
		canWrite: !query.isFetching && canWritePermission,
	};
}

export function mailSettingsQueryKey(key: TRPCQueryKey, userId: string) {
	const viewerKey: [
		string[],
		NonNullable<TRPCQueryKey[1]> & { settingsViewerId: string },
	] = [key[0], { ...key[1], settingsViewerId: userId }];
	return viewerKey;
}

export function currentMailSettings<
	Preferences extends { mailboxAccountId: string | null },
	Options extends { accounts: { id: string }[] },
>(
	state: {
		userId: string;
		canRead: boolean;
		accessDenied: boolean;
		accountId: string | undefined;
		preferences: MailSettingsQueryState;
		options: MailSettingsQueryState;
	},
	preferences: Preferences | undefined,
	options: Options | undefined,
) {
	if (
		!state.userId ||
		!state.canRead ||
		state.accessDenied ||
		state.preferences.isError ||
		state.options.isError ||
		!state.preferences.isFetchedAfterMount ||
		!state.options.isFetchedAfterMount ||
		!preferences ||
		!options ||
		preferences.mailboxAccountId !== (state.accountId ?? null) ||
		(state.accountId &&
			!options.accounts.some((account) => account.id === state.accountId))
	)
		return undefined;
	return { preferences, options };
}

export function parseDefaultRecipients(value: string) {
	const parsed = parseRecipientInput(value);
	const emails = parsed.addresses.map((address) => address.email);
	const email = z.string().email().max(320);
	const invalid = [
		...parsed.invalid,
		...emails.filter((address) => !email.safeParse(address).success),
	];
	return {
		emails,
		invalid,
		exceedsLimit: emails.length > 50,
		valid: !invalid.length && emails.length <= 50,
	};
}

export function mailSettingsAccessDenied(error: unknown) {
	if (!error || typeof error !== "object") return false;
	if ("status" in error && (error.status === 401 || error.status === 403))
		return true;
	if (!("data" in error) || !error.data || typeof error.data !== "object")
		return false;
	return (
		"code" in error.data &&
		(error.data.code === "FORBIDDEN" || error.data.code === "UNAUTHORIZED")
	);
}

import type { MailComposePreferenceKey } from "@crm/db/mail-preferences";
