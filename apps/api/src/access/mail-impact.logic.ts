import { BadRequestException } from "@nestjs/common";
import {
	type InventoryPrincipal,
	inventoryCapabilities,
	inventoryMailActions,
} from "../access-hierarchy/mail-inventory.logic";
import type { MailImpactSnapshot } from "./mail-impact-snapshot";

export function mailImpactSerializationConflict(
	error: unknown,
	depth = 0,
): boolean {
	if (!error || typeof error !== "object" || depth > 6) return false;
	for (const key of ["code", "sqlState", "originalCode"]) {
		if (
			key in error &&
			["P2034", "40001", "40P01"].includes(String(Reflect.get(error, key)))
		)
			return true;
	}
	return ["cause", "meta", "driverAdapterError"].some(
		(key) =>
			key in error &&
			mailImpactSerializationConflict(Reflect.get(error, key), depth + 1),
	);
}

function page<T>(
	rows: T[],
	input: { cursor?: string; limit: number },
	id: (row: T) => string,
) {
	const cursorIndex = input.cursor
		? rows.findIndex((row) => id(row) === input.cursor)
		: -1;
	if (input.cursor && cursorIndex < 0)
		throw new BadRequestException("Invalid mail impact cursor.");
	const after = rows.slice(cursorIndex + 1);
	const items = after.slice(0, Math.min(Math.max(input.limit, 1), 50));
	const last = items.at(-1);
	return {
		items,
		nextCursor: after.length > items.length && last ? id(last) : null,
	};
}

export function mailImpactMember(principal: InventoryPrincipal) {
	const compatibility = inventoryMailActions(principal, false);
	const granular = inventoryMailActions(principal, true);
	return {
		userId: principal.userId,
		name: principal.name,
		email: principal.email,
		systemRole: principal.systemRole,
		disabled: principal.disabled,
		active: principal.active,
		mailActions: {
			compatibility,
			granular,
			changedActions: compatibility
				.filter(
					(row) =>
						row.allowed !==
						granular.find((item) => item.action === row.action)?.allowed,
				)
				.map((row) => row.action),
		},
	};
}

export function mailImpactSummary(
	snapshot: MailImpactSnapshot,
	input: { cursor?: string; limit: number },
) {
	const members = [...snapshot.principals.values()].map(mailImpactMember);
	const owners = new Set(snapshot.principals.keys());
	return {
		currentEnabled: snapshot.policy.enabled,
		targetEnabled: !snapshot.policy.enabled,
		totalMembers: members.length,
		activeMembers: members.filter((row) => row.active).length,
		disabledMembers: members.filter((row) => row.disabled).length,
		changedActionMemberCount: members.filter(
			(row) => row.mailActions.changedActions.length,
		).length,
		mailboxAccountRecordCount: snapshot.accounts.filter((row) =>
			owners.has(row.userId),
		).length,
		legacyZohoMailboxCount: snapshot.legacyZoho.filter((row) =>
			owners.has(row.userId),
		).length,
		legacyGoogleIdentityCount: snapshot.googleIdentities.filter((row) =>
			owners.has(row.userId),
		).length,
		legacyShareRecordCount: snapshot.shares.filter(
			(row) => owners.has(row.ownerId) || owners.has(row.recipientId),
		).length,
		legacyGrantRecordCount: snapshot.legacyGrants.filter(
			(row) => owners.has(row.ownerId) || owners.has(row.recipientId),
		).length,
		accountGrantRecordCount: snapshot.accountGrants.filter(
			(row) =>
				owners.has(row.recipientId) ||
				snapshot.accounts.some(
					(account) =>
						account.id === row.mailboxAccountId && owners.has(account.userId),
				),
		).length,
		actionScope: "GLOBAL_ELIGIBILITY" as const,
		accountCoverage: "MAILBOX_ACCOUNT_RECORDS_ONLY" as const,
		historicalMessagesCompared: false as const,
		mappingsApplied: false as const,
		assignmentsChanged: 0 as const,
		mailboxGrantsChanged: 0 as const,
		members: page(members, input, (row) => row.userId),
	};
}

export function mailImpactAccounts(
	snapshot: MailImpactSnapshot,
	userId: string,
	input: { cursor?: string; limit: number },
) {
	const principal = snapshot.principals.get(userId);
	const accounts = snapshot.accounts.filter((account) => {
		return (
			account.userId === userId ||
			snapshot.accountGrants.some(
				(row) =>
					row.mailboxAccountId === account.id && row.recipientId === userId,
			) ||
			(account.legacyDefault &&
				(snapshot.shares.some(
					(row) => row.ownerId === account.userId && row.recipientId === userId,
				) ||
					snapshot.legacyGrants.some(
						(row) =>
							row.ownerId === account.userId && row.recipientId === userId,
					)))
		);
	});
	const accountPage = page(accounts, input, (row) => row.id);
	const items = accountPage.items.map((account) => {
		const own = account.userId === userId;
		const grant = snapshot.accountGrants.find(
			(row) =>
				row.mailboxAccountId === account.id && row.recipientId === userId,
		);
		const share =
			account.legacyDefault &&
			snapshot.shares.some(
				(row) => row.ownerId === account.userId && row.recipientId === userId,
			);
		const legacy = account.legacyDefault
			? snapshot.legacyGrants.find(
					(row) => row.ownerId === account.userId && row.recipientId === userId,
				)
			: undefined;
		const full = { canRead: true, canSend: true, canDownload: true };
		const empty = { canRead: false, canSend: false, canDownload: false };
		const compatibilityFlags = own
			? full
			: (grant ?? { canRead: share, canSend: false, canDownload: share });
		const granularFlags = own
			? full
			: (grant ??
				(legacy
					? {
							...legacy,
							canSend:
								legacy.canSend &&
								!snapshot.legacySendBlockedOwners.has(account.userId),
						}
					: empty));
		const owner = snapshot.principals.get(account.userId);
		const compatibilityCapabilities = inventoryCapabilities(
			principal,
			false,
			owner?.active ?? false,
			compatibilityFlags,
			snapshot.smtpReady.has(account.id),
		);
		const granularCapabilities = inventoryCapabilities(
			principal,
			true,
			owner?.active ?? false,
			granularFlags,
			snapshot.smtpReady.has(account.id),
		);
		return {
			id: account.id,
			ownerId: account.userId,
			ownerName: owner?.name ?? null,
			provider: account.provider,
			email: account.email,
			enabled: account.enabled,
			legacyDefault: account.legacyDefault,
			version: account.version,
			compatibilityCapabilities,
			granularCapabilities,
			compatibilitySource: own
				? ("OWN" as const)
				: grant
					? ("ACCOUNT_GRANT" as const)
					: share
						? ("LEGACY_SHARE" as const)
						: ("NONE" as const),
			granularSource: own
				? ("OWN" as const)
				: grant
					? ("ACCOUNT_GRANT" as const)
					: legacy
						? ("LEGACY_GRANT" as const)
						: ("NONE" as const),
			precedence: own
				? ("OWNER" as const)
				: grant
					? ("ACCOUNT_OVERRIDES_LEGACY" as const)
					: account.legacyDefault
						? ("LEGACY_DEFAULT_FALLBACK" as const)
						: ("NONE" as const),
			changedActions: (["read", "send", "download"] as const).filter(
				(action) => {
					const key =
						action === "read"
							? "canRead"
							: action === "send"
								? "canSend"
								: "canDownload";
					return compatibilityCapabilities[key] !== granularCapabilities[key];
				},
			),
		};
	});
	return { items, nextCursor: accountPage.nextCursor };
}
