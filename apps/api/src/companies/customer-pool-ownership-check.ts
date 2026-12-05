export type PoolOwnershipReason =
	| "NO_FOLLOWER"
	| "INACTIVE_FOLLOWER"
	| "GROUP_MISMATCH"
	| "GROUP_AMBIGUOUS"
	| "NO_COMMON_GROUP"
	| "DEFAULT_GROUP_MISSING";

export type PoolOwnershipCustomer = {
	id: string;
	poolGroupId: string | null;
	poolState: "PRIVATE" | "PUBLIC";
	ownerId: string | null;
	followerIds: string[];
};

export function checkPoolOwnership(
	customers: PoolOwnershipCustomer[],
	groups: { id: string; userIds: string[] }[],
	activeMemberIds: string[],
	defaultGroupId: string | null,
) {
	const active = new Set(activeMemberIds);
	const groupIds = new Set(groups.map((group) => group.id));
	const memberships = new Map<string, Set<string>>();
	for (const group of groups)
		for (const userId of group.userIds) {
			if (!active.has(userId)) continue;
			const assigned = memberships.get(userId) ?? new Set<string>();
			assigned.add(group.id);
			memberships.set(userId, assigned);
		}
	return customers.map((customer) => {
		const reasons: PoolOwnershipReason[] = [];
		let suggestedGroupId: string | null = customer.poolGroupId;
		if (customer.poolState === "PUBLIC") {
			if (customer.poolGroupId === null)
				suggestedGroupId =
					defaultGroupId && groupIds.has(defaultGroupId)
						? defaultGroupId
						: null;
			if (!suggestedGroupId) reasons.push("DEFAULT_GROUP_MISSING");
		} else {
			const followers = [
				...new Set([
					...customer.followerIds,
					...(customer.ownerId ? [customer.ownerId] : []),
				]),
			];
			if (!followers.length) reasons.push("NO_FOLLOWER");
			else if (followers.some((userId) => !active.has(userId)))
				reasons.push("INACTIVE_FOLLOWER");
			else {
				const common = groups
					.filter((group) =>
						followers.every((userId) => memberships.get(userId)?.has(group.id)),
					)
					.map((group) => group.id);
				if (customer.poolGroupId !== null) {
					if (!common.includes(customer.poolGroupId))
						reasons.push("GROUP_MISMATCH");
				} else if (common.length === 1) suggestedGroupId = common[0] ?? null;
				else
					reasons.push(common.length ? "GROUP_AMBIGUOUS" : "NO_COMMON_GROUP");
			}
		}
		return {
			companyId: customer.id,
			status: reasons.length
				? ("REVIEW" as const)
				: suggestedGroupId !== customer.poolGroupId
					? ("ASSIGNABLE" as const)
					: ("READY" as const),
			suggestedGroupId,
			reasons,
		};
	});
}
