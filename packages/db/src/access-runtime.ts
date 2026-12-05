import {
	departmentOwnerIds,
	managedDepartmentScope,
} from "./access-departments";
import { type AccessAction, grantScopes, parseGrants } from "./access-policy";
import type { Db } from "./client";
import type { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

export function scopedCustomerOwners(
	userIds: string[],
): Prisma.CompanyWhereInput {
	return {
		OR: [
			{ ownerId: { in: userIds } },
			{ followingMembers: { some: { userId: { in: userIds } } } },
		],
	};
}

export function ordinaryActivityPoolBoundary(): Prisma.ActivityWhereInput {
	return {
		AND: [
			{
				OR: [
					{ companyId: null },
					{ company: { is: { poolState: "PRIVATE" } } },
				],
			},
			{
				OR: [
					{ contactId: null },
					{
						contact: {
							is: {
								OR: [
									{ companyId: null },
									{ company: { is: { poolState: "PRIVATE" } } },
								],
							},
						},
					},
				],
			},
			{
				OR: [
					{ dealId: null },
					{ deal: { is: { company: { is: { poolState: "PRIVATE" } } } } },
				],
			},
		],
	};
}

export async function activeAccessMember(database: Db, userId: string) {
	const [user, member] = await Promise.all([
		database.user.findUnique({
			where: { id: userId },
			select: { disabledAt: true },
		}),
		database.member.findUnique({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
			select: { role: true },
		}),
	]);
	return !!user && !user.disabledAt && !!member;
}

export async function recordActionAllowed(
	database: Db,
	userId: string,
	resource: "company" | "contact",
	recordId: string,
	action: AccessAction = "update",
) {
	return (
		(await recordActionReason(database, userId, resource, recordId, action)) !==
		null
	);
}

export type RecordActionReason =
	| "policy_disabled"
	| "administrator"
	| "role_scope"
	| "owner"
	| "follower"
	| "managed_department_tree"
	| "record_shared";

export async function recordActionReason(
	database: Db,
	userId: string,
	resource: "company" | "contact",
	recordId: string,
	action: AccessAction,
): Promise<RecordActionReason | null> {
	const customerOperation = [
		"release",
		"download",
		"delete_document",
		"merge",
		"cancel_following",
		"remove_follower",
	].includes(action);
	if (customerOperation && resource !== "company") return null;
	if (!(await activeAccessMember(database, userId))) return null;
	const record: {
		ownerId: string | null;
		followingMembers?: { userId: string }[];
	} | null =
		resource === "company"
			? await database.company.findUnique({
					where: { id: recordId, poolState: "PRIVATE" },
					select: {
						ownerId: true,
						followingMembers: { select: { userId: true } },
					},
				})
			: await database.contact.findUnique({
					where: {
						id: recordId,
						OR: [
							{ companyId: null },
							{ company: { is: { poolState: "PRIVATE" } } },
						],
					},
					select: { ownerId: true },
				});
	if (!record) return null;
	const policy = await database.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	const systemRole = await database.member.findUnique({
		where: { organizationId_userId: { organizationId: WORKSPACE_ID, userId } },
		select: { role: true },
	});
	if (systemRole?.role === "owner" || systemRole?.role === "admin")
		return "administrator";
	if (!policy?.enabled)
		return !customerOperation && action !== "share" ? "policy_disabled" : null;
	if (
		(customerOperation || action === "share") &&
		!(await recordActionAllowed(database, userId, resource, recordId, "read"))
	)
		return null;
	const assignment = await database.accessMember.findUnique({
		where: { userId },
	});
	const roles = await database.accessRole.findMany({
		where: { id: { in: assignment?.roleIds ?? [] } },
		select: { grants: true },
	});
	const scopes = grantScopes(
		roles.flatMap((role) => parseGrants(role.grants)),
		resource,
		action,
	);
	if (!scopes.length) return null;
	const recordOwners = new Set<string>(record.ownerId ? [record.ownerId] : []);
	for (const follower of record.followingMembers ?? [])
		recordOwners.add(follower.userId);
	if (scopes.includes("all")) return "role_scope";
	const ownReason = record.ownerId === userId ? "owner" : "follower";
	if (scopes.includes("own") && recordOwners.has(userId)) return ownReason;
	if (scopes.includes("team") && recordOwners.size) {
		if (recordOwners.has(userId)) return ownReason;
		const owners = await database.accessMember.findMany({
			where: { userId: { in: [...recordOwners] } },
			select: { teamIds: true },
		});
		if (
			owners.some((owner) =>
				owner.teamIds.some((id) => assignment?.teamIds.includes(id)),
			)
		)
			return "role_scope";
	}
	if (
		recordOwners.size &&
		(scopes.includes("department") || scopes.includes("department_tree"))
	) {
		const owners = await departmentOwnerIds(
			database,
			assignment?.teamIds ?? [],
			scopes.includes("department_tree"),
		);
		if (owners.some((owner) => recordOwners.has(owner))) return "role_scope";
	}
	if (recordOwners.size && scopes.includes("managed_department_tree")) {
		const managed = await managedDepartmentScope(
			database,
			userId,
			assignment?.managedTeamIds ?? [],
		);
		if (
			!(
				resource === "company" &&
				record.ownerId &&
				managed.excludedPeers.includes(record.ownerId)
			) &&
			managed.owners.some((owner) => recordOwners.has(owner))
		)
			return "managed_department_tree";
	}
	return scopes.includes("shared") &&
		(await database.accessRecordShare.findUnique({
			where: { resource_recordId_userId: { resource, recordId, userId } },
		}))
		? "record_shared"
		: null;
}

export async function recordAccessScope(
	database: Db,
	userId: string,
	resource: "company" | "contact" | "followup",
	action: AccessAction = "read",
): Promise<Record<string, unknown>> {
	if (!(await activeAccessMember(database, userId))) return { id: { in: [] } };
	const boundary =
		resource === "company"
			? { poolState: "PRIVATE" }
			: resource === "contact"
				? {
						OR: [
							{ companyId: null },
							{ company: { is: { poolState: "PRIVATE" } } },
						],
					}
				: { ...ordinaryActivityPoolBoundary() };
	const [policy, membership, assignment] = await Promise.all([
		database.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		database.member.findUnique({
			where: {
				organizationId_userId: { organizationId: WORKSPACE_ID, userId },
			},
		}),
		database.accessMember.findUnique({ where: { userId } }),
	]);
	if (
		!policy?.enabled ||
		membership?.role === "owner" ||
		membership?.role === "admin"
	)
		return boundary;
	const roles = await database.accessRole.findMany({
		where: { id: { in: assignment?.roleIds ?? [] } },
	});
	const scopes = grantScopes(
		roles.flatMap((role) => parseGrants(role.grants)),
		resource,
		action,
	);
	if (scopes.includes("all")) return boundary;
	const owners = new Set(
		scopes.includes("own") || scopes.includes("team") ? [userId] : [],
	);
	if (scopes.includes("team") && assignment?.teamIds.length) {
		const peers = await database.accessMember.findMany({
			where: { teamIds: { hasSome: assignment.teamIds } },
		});
		for (const peer of peers) owners.add(peer.userId);
	}
	const shares = scopes.includes("shared")
		? await database.accessRecordShare.findMany({ where: { resource, userId } })
		: [];
	if (scopes.includes("department") || scopes.includes("department_tree")) {
		for (const owner of await departmentOwnerIds(
			database,
			assignment?.teamIds ?? [],
			scopes.includes("department_tree"),
		))
			owners.add(owner);
	}
	const managed = scopes.includes("managed_department_tree")
		? await managedDepartmentScope(
				database,
				userId,
				assignment?.managedTeamIds ?? [],
			)
		: { owners: [], excludedPeers: [] };
	const recordScope = {
		OR: [
			...(resource === "company"
				? (scopedCustomerOwners([...owners]).OR ?? [])
				: [
						{
							[resource === "followup" ? "createdById" : "ownerId"]: {
								in: [...owners],
							},
						},
					]),
			...(managed.owners.length
				? resource === "company"
					? [
							{
								AND: [
									scopedCustomerOwners(managed.owners),
									{
										OR: [
											{ ownerId: null },
											{ ownerId: { notIn: managed.excludedPeers } },
										],
									},
								],
							},
						]
					: [
							{
								[resource === "followup" ? "createdById" : "ownerId"]: {
									in: managed.owners,
								},
							},
						]
				: []),
			{ id: { in: shares.map((share) => share.recordId) } },
		],
	};
	return { AND: [boundary, recordScope] };
}
