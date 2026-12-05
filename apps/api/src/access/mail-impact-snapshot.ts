import { createHash } from "node:crypto";
import { GMAIL_SCOPE, isWorkspaceRole } from "@crm/auth";
import type { Prisma } from "@crm/db";
import { parseGrants } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import type { InventoryPrincipal } from "../access-hierarchy/mail-inventory.logic";

type Client = Prisma.TransactionClient;
const batchSize = 250;

async function pages<T>(
	read: (cursor: string | undefined) => Promise<T[]>,
	id: (row: T) => string,
) {
	const rows: T[] = [];
	let cursor: string | undefined;
	for (;;) {
		const batch = await read(cursor);
		rows.push(...batch);
		if (batch.length < batchSize) return rows;
		const last = batch.at(-1);
		if (!last) return rows;
		cursor = id(last);
	}
}

export async function mailImpactSnapshot(tx: Client) {
	const policy = (await tx.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
		select: { enabled: true, version: true },
	})) ?? { enabled: false, version: 0 };
	const members = await pages(
		(cursor) =>
			tx.member.findMany({
				where: {
					organizationId: WORKSPACE_ID,
					...(cursor ? { userId: { gt: cursor } } : {}),
				},
				orderBy: { userId: "asc" },
				take: batchSize,
				select: {
					userId: true,
					role: true,
					user: { select: { name: true, email: true, disabledAt: true } },
				},
			}),
		(row) => row.userId,
	);
	const roles = await pages(
		(cursor) =>
			tx.accessRole.findMany({
				where: cursor ? { id: { gt: cursor } } : {},
				orderBy: { id: "asc" },
				take: batchSize,
				select: { id: true, name: true, grants: true, version: true },
			}),
		(row) => row.id,
	);
	const assignments = await pages(
		(cursor) =>
			tx.accessMember.findMany({
				where: cursor ? { userId: { gt: cursor } } : {},
				orderBy: { userId: "asc" },
				take: batchSize,
				select: {
					userId: true,
					roleIds: true,
					teamIds: true,
					managedTeamIds: true,
					version: true,
				},
			}),
		(row) => row.userId,
	);
	const teams = await pages(
		(cursor) =>
			tx.accessTeam.findMany({
				where: cursor ? { id: { gt: cursor } } : {},
				orderBy: { id: "asc" },
				take: batchSize,
				select: { id: true, name: true, parentId: true, version: true },
			}),
		(row) => row.id,
	);
	const accounts = await pages(
		(cursor) =>
			tx.mailboxAccount.findMany({
				where: cursor ? { id: { gt: cursor } } : {},
				orderBy: { id: "asc" },
				take: batchSize,
				select: {
					id: true,
					userId: true,
					provider: true,
					email: true,
					enabled: true,
					legacyDefault: true,
					legacyZohoMailboxId: true,
					oauthAccountId: true,
					version: true,
				},
			}),
		(row) => row.id,
	);
	const readyAccounts = await pages(
		(cursor) =>
			tx.mailboxAccount.findMany({
				where: {
					...(cursor ? { id: { gt: cursor } } : {}),
					enabled: true,
					provider: { not: "GMAIL" },
					AND: [
						{ smtpHost: { not: null } },
						{ smtpHost: { not: "" } },
						{ encryptedPassword: { not: null } },
						{ encryptedPassword: { not: "" } },
					],
				},
				orderBy: { id: "asc" },
				take: batchSize,
				select: { id: true },
			}),
		(row) => row.id,
	);
	const accountGrants = await pages(
		(cursor) =>
			tx.mailboxAccountGrant.findMany({
				where: cursor ? { id: { gt: cursor } } : {},
				orderBy: { id: "asc" },
				take: batchSize,
				select: {
					id: true,
					mailboxAccountId: true,
					recipientId: true,
					canRead: true,
					canSend: true,
					canDownload: true,
					version: true,
				},
			}),
		(row) => row.id,
	);
	const legacyGrants = await pages(
		(cursor) =>
			tx.accessMailboxGrant.findMany({
				where: cursor ? { id: { gt: cursor } } : {},
				orderBy: { id: "asc" },
				take: batchSize,
				select: {
					id: true,
					ownerId: true,
					recipientId: true,
					canRead: true,
					canSend: true,
					canDownload: true,
					version: true,
				},
			}),
		(row) => row.id,
	);
	const shares: { ownerId: string; recipientId: string }[] = [];
	let shareAfter: { ownerId: string; recipientId: string } | undefined;
	for (;;) {
		const batch = await tx.mailboxShare.findMany({
			where: shareAfter
				? {
						OR: [
							{ ownerId: { gt: shareAfter.ownerId } },
							{
								ownerId: shareAfter.ownerId,
								recipientId: { gt: shareAfter.recipientId },
							},
						],
					}
				: {},
			orderBy: [{ ownerId: "asc" }, { recipientId: "asc" }],
			take: batchSize,
			select: { ownerId: true, recipientId: true },
		});
		shares.push(...batch);
		if (batch.length < batchSize) break;
		shareAfter = batch[batch.length - 1];
	}
	const zohoMailboxes = await pages(
		(cursor) =>
			tx.zohoMailbox.findMany({
				where: cursor ? { id: { gt: cursor } } : {},
				orderBy: { id: "asc" },
				take: batchSize,
				select: { id: true, userId: true, email: true },
			}),
		(row) => row.id,
	);
	const googleIdentities = await pages(
		(cursor) =>
			tx.account.findMany({
				where: {
					...(cursor ? { id: { gt: cursor } } : {}),
					providerId: "google",
					scope: { contains: GMAIL_SCOPE },
					mailboxAccount: null,
				},
				orderBy: { id: "asc" },
				take: batchSize,
				select: { id: true, userId: true, scope: true },
			}),
		(row) => row.id,
	);
	const recordShares = await pages(
		(cursor) =>
			tx.accessRecordShare.findMany({
				where: cursor ? { id: { gt: cursor } } : {},
				orderBy: { id: "asc" },
				take: batchSize,
				select: { id: true, resource: true, recordId: true, userId: true },
			}),
		(row) => row.id,
	);
	const smtpReady = new Set(readyAccounts.map((row) => row.id));
	const linkedZoho = new Set(
		accounts.flatMap((row) =>
			row.legacyZohoMailboxId ? [row.legacyZohoMailboxId] : [],
		),
	);
	const legacySendBlockedOwners = new Set(
		zohoMailboxes
			.filter((mailbox) =>
				accounts.some(
					(account) =>
						account.legacyZohoMailboxId === mailbox.id &&
						!account.legacyDefault,
				),
			)
			.map((row) => row.userId),
	);
	const principals = new Map<string, InventoryPrincipal>(
		members.map((member) => {
			const assignment = assignments.find(
				(row) => row.userId === member.userId,
			);
			const configuredRoles = roles.filter((row) =>
				assignment?.roleIds.includes(row.id),
			);
			return [
				member.userId,
				{
					userId: member.userId,
					name: member.user.name,
					email: member.user.email,
					systemRole: member.role,
					disabled: member.user.disabledAt !== null,
					active:
						member.user.disabledAt === null && isWorkspaceRole(member.role),
					assignmentVersion: assignment?.version ?? 0,
					configuredRoles: configuredRoles.map(({ id, name, version }) => ({
						id,
						name,
						version,
					})),
					configuredDepartments: teams.filter((row) =>
						assignment?.teamIds.includes(row.id),
					),
					missingRoleIds: (assignment?.roleIds ?? []).filter(
						(id) => !roles.some((row) => row.id === id),
					),
					missingDepartmentIds: (assignment?.teamIds ?? []).filter(
						(id) => !teams.some((row) => row.id === id),
					),
					configuredMailGrants: configuredRoles
						.flatMap((row) => parseGrants(row.grants))
						.filter((grant) => grant.resource === "mail"),
				},
			];
		}),
	);
	const fingerprint = createHash("sha256")
		.update(
			JSON.stringify({
				format: "mail-policy-impact-v1",
				policy,
				members,
				roles: roles.map((row) => ({
					...row,
					grants: parseGrants(row.grants).sort((a, b) =>
						`${a.resource}:${a.action}:${a.scope}`.localeCompare(
							`${b.resource}:${b.action}:${b.scope}`,
						),
					),
				})),
				assignments: assignments.map((row) => ({
					...row,
					roleIds: [...row.roleIds].sort(),
					teamIds: [...row.teamIds].sort(),
					managedTeamIds: [...(row.managedTeamIds ?? [])].sort(),
				})),
				teams,
				accounts: accounts.map((row) => ({
					...row,
					smtpReady: smtpReady.has(row.id),
				})),
				accountGrants,
				legacyGrants,
				shares,
				zohoMailboxes,
				googleIdentities,
				recordShares,
			}),
		)
		.digest("hex");
	return {
		policy,
		fingerprint,
		principals,
		accounts,
		smtpReady,
		legacyGrants,
		accountGrants,
		shares,
		legacySendBlockedOwners,
		legacyZoho: zohoMailboxes.filter((row) => !linkedZoho.has(row.id)),
		googleIdentities: googleIdentities.filter((row) =>
			row.scope?.split(/\s+/).includes(GMAIL_SCOPE),
		),
	};
}

export type MailImpactSnapshot = Awaited<ReturnType<typeof mailImpactSnapshot>>;
