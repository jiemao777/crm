import { GMAIL_SCOPE, isWorkspaceRole, parseScopes } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { parseGrants } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { requireWorkspaceAdmin } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type { MailInventoryInput } from "./mail-inventory.contracts";
import {
	type InventoryPrincipal,
	inventoryCapabilities,
	inventoryMailActions,
} from "./mail-inventory.logic";

type Client = Prisma.TransactionClient;
const memberSelect = {
	userId: true,
	role: true,
	user: { select: { name: true, email: true, disabledAt: true } },
} satisfies Prisma.MemberSelect;
const accountSelect = {
	id: true,
	userId: true,
	provider: true,
	email: true,
	enabled: true,
	legacyDefault: true,
	version: true,
	smtpHost: true,
} satisfies Prisma.MailboxAccountSelect;
type AccountRow = Prisma.MailboxAccountGetPayload<{
	select: typeof accountSelect;
}>;

function page<T>(rows: T[], limit: number, key: (row: T) => string) {
	return {
		items: rows.slice(0, limit),
		nextCursor: rows.length > limit ? key(rows[limit - 1] as T) : null,
	};
}
function afterId(cursor?: string) {
	return cursor ? { id: { gt: cursor } } : {};
}
function shareCursor(ownerId: string, recipientId: string) {
	return Buffer.from(JSON.stringify([ownerId, recipientId])).toString(
		"base64url",
	);
}
function shareAfter(cursor?: string): Prisma.MailboxShareWhereInput {
	if (!cursor) return {};
	try {
		const value: unknown = JSON.parse(
			Buffer.from(cursor, "base64url").toString("utf8"),
		);
		if (
			!Array.isArray(value) ||
			value.length !== 2 ||
			!value.every(
				(part) =>
					typeof part === "string" && part.length > 0 && part.length <= 100,
			)
		)
			throw new Error("Invalid cursor");
		const [ownerId, recipientId] = value as [string, string];
		return {
			OR: [
				{ ownerId: { gt: ownerId } },
				{ ownerId, recipientId: { gt: recipientId } },
			],
		};
	} catch {
		throw new BadRequestException("Invalid legacy share cursor.");
	}
}

@Injectable()
export class MailInventoryService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async inventory(input: MailInventoryInput, actorId: string) {
		await requireWorkspaceAdmin(this.db, actorId);
		return this.db.$transaction(
			async (tx) => {
				await requireWorkspaceAdmin(tx, actorId);
				const policy = (await tx.accessPolicy.findUnique({
					where: { id: WORKSPACE_ID },
					select: { enabled: true, version: true },
				})) ?? { enabled: false, version: 0 };
				const memberRows = await tx.member.findMany({
					where: {
						organizationId: WORKSPACE_ID,
						...(input.cursor ? { userId: { gt: input.cursor } } : {}),
					},
					select: memberSelect,
					orderBy: { userId: "asc" },
					take: input.limit + 1,
				});
				const memberPage = page(memberRows, input.limit, (row) => row.userId);
				const userIds = memberPage.items.map((row) => row.userId);
				const principals = await this.principals(tx, userIds);
				const [
					accounts,
					legacyZoho,
					googleIdentities,
					legacyGrants,
					accountGrants,
				] = await Promise.all([
					tx.mailboxAccount.groupBy({
						by: ["userId"],
						where: { userId: { in: userIds } },
						_count: { _all: true },
					}),
					tx.zohoMailbox.findMany({
						where: { userId: { in: userIds }, account: null },
						select: { userId: true },
					}),
					tx.account.groupBy({
						by: ["userId"],
						where: {
							userId: { in: userIds },
							providerId: "google",
							scope: { contains: GMAIL_SCOPE },
							mailboxAccount: null,
						},
						_count: { _all: true },
					}),
					tx.accessMailboxGrant.groupBy({
						by: ["recipientId"],
						where: { recipientId: { in: userIds } },
						_count: { _all: true },
					}),
					tx.mailboxAccountGrant.groupBy({
						by: ["recipientId"],
						where: { recipientId: { in: userIds } },
						_count: { _all: true },
					}),
				]);
				const members = memberPage.items.map((row) => {
					const principal = principals.get(row.userId);
					if (!principal)
						throw new NotFoundException("Workspace member not found.");
					const accountCount =
						accounts.find((item) => item.userId === row.userId)?._count._all ??
						0;
					const legacyZohoCount = legacyZoho.some(
						(item) => item.userId === row.userId,
					)
						? 1
						: 0;
					return {
						...principal,
						currentMailActions: inventoryMailActions(principal, policy.enabled),
						ownedMailboxCount: accountCount + legacyZohoCount,
						mailboxAccountRecordCount: accountCount,
						legacyZohoMailboxCount: legacyZohoCount,
						legacyGoogleIdentityCount:
							googleIdentities.find((item) => item.userId === row.userId)
								?._count._all ?? 0,
						receivedLegacyGrantCount:
							legacyGrants.find((item) => item.recipientId === row.userId)
								?._count._all ?? 0,
						receivedAccountGrantCount:
							accountGrants.find((item) => item.recipientId === row.userId)
								?._count._all ?? 0,
					};
				});
				const detail = input.memberId
					? await this.detail(tx, input, policy.enabled)
					: null;
				return {
					policy,
					members: { items: members, nextCursor: memberPage.nextCursor },
					detail,
					actionScope: "GLOBAL_ELIGIBILITY" as const,
					mappingsApplied: false as const,
					assignmentsChanged: 0 as const,
					mailboxGrantsChanged: 0 as const,
				};
			},
			{
				isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
				timeout: 15000,
			},
		);
	}

	private async principals(tx: Client, userIds: string[]) {
		const members = await tx.member.findMany({
			where: { organizationId: WORKSPACE_ID, userId: { in: userIds } },
			select: memberSelect,
		});
		const assignments = await tx.accessMember.findMany({
			where: { userId: { in: userIds } },
			select: { userId: true, roleIds: true, teamIds: true, version: true },
		});
		const departments = await tx.accessTeam.findMany({
			where: {
				id: { in: [...new Set(assignments.flatMap((row) => row.teamIds))] },
			},
			select: { id: true, name: true, parentId: true, version: true },
		});
		const roles = await tx.accessRole.findMany({
			where: {
				id: { in: [...new Set(assignments.flatMap((row) => row.roleIds))] },
			},
			select: { id: true, name: true, version: true, grants: true },
		});
		return new Map(
			members.map((member) => {
				const assignment = assignments.find(
					(row) => row.userId === member.userId,
				);
				const configuredRoles = roles.filter((role) =>
					assignment?.roleIds.includes(role.id),
				);
				const configuredMailGrants = configuredRoles
					.flatMap((role) => parseGrants(role.grants))
					.filter((grant) => grant.resource === "mail");
				const principal: InventoryPrincipal = {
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
					configuredDepartments: departments.filter((department) =>
						assignment?.teamIds.includes(department.id),
					),
					missingRoleIds: (assignment?.roleIds ?? []).filter(
						(id) => !roles.some((role) => role.id === id),
					),
					missingDepartmentIds: (assignment?.teamIds ?? []).filter(
						(id) => !departments.some((department) => department.id === id),
					),
					configuredMailGrants,
				};
				return [member.userId, principal] as const;
			}),
		);
	}

	private async detail(
		tx: Client,
		input: MailInventoryInput,
		enabled: boolean,
	) {
		const memberId = input.memberId;
		if (!memberId) throw new BadRequestException("Select a workspace member.");
		const member = (await this.principals(tx, [memberId])).get(memberId);
		if (!member) throw new NotFoundException("Workspace member not found.");
		const limit = input.detailLimit;
		const [ownRows, legacyRows, accountGrantRows, shareRows, googleRows, zoho] =
			await Promise.all([
				tx.mailboxAccount.findMany({
					where: { userId: memberId, ...afterId(input.accountCursor) },
					select: accountSelect,
					orderBy: { id: "asc" },
					take: limit + 1,
				}),
				tx.accessMailboxGrant.findMany({
					where: {
						AND: [
							{ OR: [{ ownerId: memberId }, { recipientId: memberId }] },
							afterId(input.legacyGrantCursor),
						],
					},
					select: {
						id: true,
						ownerId: true,
						recipientId: true,
						canRead: true,
						canSend: true,
						canDownload: true,
						version: true,
					},
					orderBy: { id: "asc" },
					take: limit + 1,
				}),
				tx.mailboxAccountGrant.findMany({
					where: {
						AND: [
							{
								OR: [
									{ mailboxAccount: { userId: memberId } },
									{ recipientId: memberId },
								],
							},
							afterId(input.accountGrantCursor),
						],
					},
					select: {
						id: true,
						recipientId: true,
						canRead: true,
						canSend: true,
						canDownload: true,
						version: true,
						mailboxAccount: { select: accountSelect },
					},
					orderBy: { id: "asc" },
					take: limit + 1,
				}),
				tx.mailboxShare.findMany({
					where: {
						AND: [
							{ OR: [{ ownerId: memberId }, { recipientId: memberId }] },
							shareAfter(input.legacyShareCursor),
						],
					},
					select: { ownerId: true, recipientId: true },
					orderBy: [{ ownerId: "asc" }, { recipientId: "asc" }],
					take: limit + 1,
				}),
				tx.account.findMany({
					where: {
						userId: memberId,
						providerId: "google",
						scope: { contains: GMAIL_SCOPE },
						mailboxAccount: null,
						...afterId(input.googleCursor),
					},
					select: { id: true, scope: true },
					orderBy: { id: "asc" },
					take: limit + 1,
				}),
				input.googleCursor
					? null
					: tx.zohoMailbox.findFirst({
							where: { userId: memberId, account: null },
							select: { id: true, email: true },
						}),
			]);
		const accounts = page(ownRows, limit, (row) => row.id);
		const legacyGrants = page(legacyRows, limit, (row) => row.id);
		const accountGrants = page(accountGrantRows, limit, (row) => row.id);
		const shares = page(shareRows, limit, (row) =>
			shareCursor(row.ownerId, row.recipientId),
		);
		const google = page(googleRows, limit, (row) => row.id);
		const relatedIds = [
			...new Set([
				memberId,
				...legacyGrants.items.flatMap((row) => [row.ownerId, row.recipientId]),
				...accountGrants.items.flatMap((row) => [
					row.mailboxAccount.userId,
					row.recipientId,
				]),
				...shares.items.flatMap((row) => [row.ownerId, row.recipientId]),
			]),
		];
		const principals = await this.principals(tx, relatedIds);
		const visibleAccounts = [
			...accounts.items,
			...accountGrants.items.map((row) => row.mailboxAccount),
		];
		const sendReadyIds = new Set(
			(
				await tx.mailboxAccount.findMany({
					where: {
						id: { in: visibleAccounts.map((row) => row.id) },
						AND: [
							{ encryptedPassword: { not: null } },
							{ encryptedPassword: { not: "" } },
						],
						smtpHost: { not: null },
						enabled: true,
						provider: { not: "GMAIL" },
					},
					select: { id: true },
				})
			).map((row) => row.id),
		);
		const identity = (userId: string) => {
			const principal = principals.get(userId);
			return {
				userId,
				name: principal?.name ?? null,
				email: principal?.email ?? null,
				disabled: principal?.disabled ?? null,
				active: principal?.active ?? false,
			};
		};
		const accountSummary = (account: AccountRow) => ({
			id: account.id,
			ownerId: account.userId,
			provider: account.provider,
			email: account.email,
			enabled: account.enabled,
			legacyDefault: account.legacyDefault,
			version: account.version,
		});
		return {
			memberId,
			member: {
				...member,
				currentMailActions: inventoryMailActions(member, enabled),
			},
			accounts: {
				items: accounts.items.map((account) => ({
					...accountSummary(account),
					currentCapabilities: inventoryCapabilities(
						member,
						enabled,
						member.active,
						{ canRead: true, canSend: true, canDownload: true },
						sendReadyIds.has(account.id) && !!account.smtpHost,
					),
				})),
				nextCursor: accounts.nextCursor,
			},
			legacyGrants: {
				items: legacyGrants.items.map((row) => ({
					...row,
					owner: identity(row.ownerId),
					recipient: identity(row.recipientId),
					currentModeActive:
						enabled &&
						(principals.get(row.ownerId)?.active ?? false) &&
						(principals.get(row.recipientId)?.active ?? false),
					precedence: "LEGACY_FALLBACK_WITHOUT_ACCOUNT_GRANT" as const,
				})),
				nextCursor: legacyGrants.nextCursor,
			},
			accountGrants: {
				items: accountGrants.items.map((row) => ({
					id: row.id,
					account: accountSummary(row.mailboxAccount),
					owner: identity(row.mailboxAccount.userId),
					recipient: identity(row.recipientId),
					canRead: row.canRead,
					canSend: row.canSend,
					canDownload: row.canDownload,
					version: row.version,
					precedence: "ACCOUNT_OVERRIDES_LEGACY" as const,
					currentCapabilities: inventoryCapabilities(
						principals.get(row.recipientId),
						enabled,
						principals.get(row.mailboxAccount.userId)?.active ?? false,
						row,
						sendReadyIds.has(row.mailboxAccount.id) &&
							!!row.mailboxAccount.smtpHost,
					),
				})),
				nextCursor: accountGrants.nextCursor,
			},
			legacyShares: {
				items: shares.items.map((row) => ({
					id: shareCursor(row.ownerId, row.recipientId),
					...row,
					owner: identity(row.ownerId),
					recipient: identity(row.recipientId),
					effectiveWhenPolicyDisabled:
						!enabled &&
						(principals.get(row.ownerId)?.active ?? false) &&
						(principals.get(row.recipientId)?.active ?? false),
					fallbackScope:
						"LEGACY_COPIES_AND_DEFAULT_WITHOUT_ACCOUNT_OVERRIDE" as const,
					canRead: true as const,
					canSend: false as const,
					canDownload: true as const,
					precedence: "LEGACY_DEFAULT_WITHOUT_ACCOUNT_GRANT" as const,
				})),
				nextCursor: shares.nextCursor,
			},
			legacyMailboxes: {
				items: [
					...(zoho
						? [
								{
									id: zoho.id,
									provider: "ZOHO",
									email: zoho.email,
									enabled: true,
									recordType: "LEGACY_ZOHO" as const,
									accountUsability: "LEGACY_MAILBOX" as const,
									currentCapabilities: inventoryCapabilities(
										member,
										enabled,
										member.active,
										{ canRead: true, canSend: true, canDownload: true },
										true,
									),
								},
							]
						: []),
					...google.items.map((row) => ({
						id: row.id,
						provider: "GMAIL",
						email: member.email,
						enabled: parseScopes(row.scope).has(GMAIL_SCOPE),
						recordType: "UNMAPPED_GOOGLE_IDENTITY" as const,
						accountUsability: "IDENTITY_ONLY" as const,
						currentCapabilities: {
							canRead: false,
							canSend: false,
							canDownload: false,
						},
					})),
				],
				nextCursor: google.nextCursor,
			},
		};
	}
}
