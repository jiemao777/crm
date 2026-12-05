import type { Prisma } from "@crm/db";
import { assertCustomerCapacityAvailable } from "@crm/db/customer-capacity";
import {
	assertStoredCustomerPoolOwnership,
	readCustomerDuplicateScope,
} from "@crm/db/customer-duplicate-check";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException } from "@nestjs/common";

type Client = Prisma.TransactionClient;

type MergeCompany = {
	id: string;
	ownerId: string | null;
	customerType: string;
	poolGroupId: string | null;
	followingMembers: { userId: string }[];
};

export type MergeFollowerStatus =
	| "RETAINED"
	| "CARRIED"
	| "INACTIVE"
	| "LEAD_NOT_SUPPORTED";

async function activeMembers(tx: Client, userIds: string[]) {
	if (!userIds.length) return new Set<string>();
	const rows = await tx.user.findMany({
		where: {
			id: { in: userIds },
			disabledAt: null,
			members: { some: { organizationId: WORKSPACE_ID } },
		},
		select: { id: true },
	});
	return new Set(rows.map((row) => row.id));
}

async function poolGroupMembers(tx: Client, groupId: string | null) {
	if (!groupId) return null;
	const rows = await tx.customerPoolGroupMember.findMany({
		where: { groupId },
		select: { userId: true },
	});
	return new Set(rows.map((row) => row.userId));
}

export async function planMergeFollowers(
	tx: Client,
	keep: MergeCompany,
	merges: MergeCompany[],
	finalCustomerType: string,
) {
	const settings = await readCustomerDuplicateScope(tx);
	const groupCheck = settings.activeDuplicateScope === "POOL_GROUP";
	const retained = [
		...new Set([
			...(keep.ownerId ? [keep.ownerId] : []),
			...keep.followingMembers.map((member) => member.userId),
		]),
	];
	const incoming = [
		...new Set(
			merges.flatMap((company) => [
				...(company.ownerId ? [company.ownerId] : []),
				...company.followingMembers.map((member) => member.userId),
			]),
		),
	].filter((userId) => !retained.includes(userId));
	const active = await activeMembers(tx, incoming);
	const members = groupCheck
		? await poolGroupMembers(tx, keep.poolGroupId)
		: null;
	const followers = [
		...retained.map((userId) => ({
			userId,
			from: "KEEP" as const,
			owner: userId === keep.ownerId,
			status: "RETAINED" as MergeFollowerStatus,
		})),
		...incoming.map((userId) => ({
			userId,
			from: "MERGE" as const,
			owner: false,
			status: (finalCustomerType === "LEAD"
				? "LEAD_NOT_SUPPORTED"
				: active.has(userId)
					? "CARRIED"
					: "INACTIVE") as MergeFollowerStatus,
		})),
	].map((entry) => ({
		...entry,
		groupCompatible:
			members &&
			entry.status !== "INACTIVE" &&
			entry.status !== "LEAD_NOT_SUPPORTED"
				? members.has(entry.userId)
				: null,
	}));
	return { groupCheck, poolGroupId: keep.poolGroupId, followers };
}

export async function carryMergeFollowers(
	tx: Client,
	input: {
		keep: MergeCompany;
		merges: MergeCompany[];
		finalCustomerType: string;
		actorId: string;
		addFollowersToPoolGroup: boolean;
	},
) {
	const plan = await planMergeFollowers(
		tx,
		input.keep,
		input.merges,
		input.finalCustomerType,
	);
	const carried = plan.followers
		.filter((entry) => entry.status === "CARRIED")
		.map((entry) => entry.userId);
	const outside = plan.followers
		.filter((entry) => entry.groupCompatible === false)
		.map((entry) => entry.userId);
	let addedToPoolGroup: string[] = [];
	if (outside.length && input.addFollowersToPoolGroup) {
		const groupId = plan.poolGroupId;
		if (!groupId)
			throw new ConflictException("主客户没有公海分组，请先设置归属后再合并");
		await tx.customerPoolGroupMember.createMany({
			data: outside.map((userId) => ({
				groupId,
				userId,
				addedById: input.actorId,
			})),
			skipDuplicates: true,
		});
		await tx.customerPoolGroup.update({
			where: { id: groupId },
			data: { version: { increment: 1 } },
		});
		addedToPoolGroup = outside;
	}
	for (const userId of carried)
		await assertCustomerCapacityAvailable(tx, userId);
	if (carried.length) {
		await tx.customerFollower.createMany({
			data: carried.map((userId) => ({
				companyId: input.keep.id,
				userId,
				grantedById: input.actorId,
			})),
			skipDuplicates: true,
		});
		await tx.company.update({
			where: { id: input.keep.id },
			data: { followingVersion: { increment: 1 } },
		});
	}
	if (outside.length && !input.addFollowersToPoolGroup) {
		const settings = await readCustomerDuplicateScope(tx);
		await tx.customerPoolOwnershipReview.upsert({
			where: { companyId: input.keep.id },
			create: {
				companyId: input.keep.id,
				settingsVersion: settings.version,
				reasons: {
					source: "MERGE",
					outsideFollowerIds: outside,
					poolGroupId: plan.poolGroupId,
				},
				status: "PENDING",
			},
			update: {
				settingsVersion: settings.version,
				reasons: {
					source: "MERGE",
					outsideFollowerIds: outside,
					poolGroupId: plan.poolGroupId,
				},
				status: "PENDING",
				version: { increment: 1 },
				resolvedAt: null,
				resolvedById: null,
			},
		});
	}
	if (plan.groupCheck)
		await assertStoredCustomerPoolOwnership(tx, input.keep.id);
	return {
		carriedFollowerIds: carried,
		addedToPoolGroupIds: addedToPoolGroup,
		droppedFollowerIds: plan.followers
			.filter(
				(entry) =>
					entry.status === "INACTIVE" || entry.status === "LEAD_NOT_SUPPORTED",
			)
			.map((entry) => entry.userId),
	};
}
