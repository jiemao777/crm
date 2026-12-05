export function customerDetailMergeGroups<
	T extends { members: { id: string }[] },
>(groups: T[], companyId?: string): T[] {
	return companyId
		? groups.filter((group) =>
				group.members.some((member) => member.id === companyId),
			)
		: groups;
}

export function customerMergeKeepId(
	members: { id: string }[],
	selectedId?: string,
	companyId?: string,
): string | undefined {
	if (companyId)
		return members.some((member) => member.id === companyId)
			? companyId
			: undefined;
	return selectedId && members.some((member) => member.id === selectedId)
		? selectedId
		: members[0]?.id;
}
