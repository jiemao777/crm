export type CustomerFollower = { id: string; name: string };

export const customerFollowingMembersSelect = {
	select: { user: { select: { id: true, name: true } } },
	orderBy: [{ createdAt: "asc" as const }, { userId: "asc" as const }],
};

export function customerFollowers(company: {
	poolState: string;
	recycled: boolean;
	owner: CustomerFollower | null;
	followingMembers: { user: CustomerFollower }[];
}): CustomerFollower[] {
	const members =
		company.poolState === "PRIVATE" && !company.recycled
			? company.followingMembers.map(({ user }) => ({
					id: user.id,
					name: user.name,
				}))
			: [];
	if (!company.owner) return members;
	const owner = { id: company.owner.id, name: company.owner.name };
	return [owner, ...members.filter((member) => member.id !== owner.id)];
}
