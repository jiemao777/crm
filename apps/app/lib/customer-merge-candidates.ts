export type CustomerMergeCandidate = { id: string; name: string };
export const CUSTOMER_MERGE_CANDIDATE_LIMIT = 99;

export function toggleCustomerMergeCandidate(
	currentId: string,
	selected: CustomerMergeCandidate[],
	candidate: CustomerMergeCandidate,
): CustomerMergeCandidate[] {
	if (candidate.id === currentId) return selected;
	if (selected.some((row) => row.id === candidate.id))
		return selected.filter((row) => row.id !== candidate.id);
	if (selected.length >= CUSTOMER_MERGE_CANDIDATE_LIMIT) return selected;
	return [...selected, candidate];
}
