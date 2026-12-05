import type { TRPCQueryKey } from "@trpc/tanstack-react-query";

export type ImportQueryState = {
	isError: boolean;
	isFetchedAfterMount: boolean;
	isFetching?: boolean;
};

export function importQueryKey(
	key: TRPCQueryKey,
	userId: string | undefined,
): [
	string[],
	NonNullable<TRPCQueryKey[1]> & { importViewerId: string | undefined },
] {
	return [key[0], { ...key[1], importViewerId: userId }];
}

export function importHistoryQueryKey(
	key: TRPCQueryKey,
	userId: string | undefined,
	generation: number,
): [
	string[],
	NonNullable<TRPCQueryKey[1]> & {
		importViewerId: string | undefined;
		importHistoryGeneration: number;
	},
] {
	const [path, query] = importQueryKey(key, userId);
	return [path, { ...query, importHistoryGeneration: generation }];
}

export function currentImportSources<Organization, Job>(
	state: {
		open: boolean;
		userId: string | undefined;
		canRead: boolean;
		accessDenied?: boolean;
		organization: ImportQueryState;
		jobs: ImportQueryState;
	},
	organization: Organization | undefined,
	jobs: Job[] | undefined,
) {
	if (
		!state.open ||
		!state.userId ||
		!state.canRead ||
		state.accessDenied ||
		state.organization.isError ||
		state.jobs.isError ||
		!state.organization.isFetchedAfterMount ||
		!state.jobs.isFetchedAfterMount ||
		!organization ||
		!jobs
	)
		return undefined;
	return { organization, jobs };
}

export function currentImportLedger<Data>(
	state: ImportQueryState,
	data: Data | undefined,
	selectedId: string | undefined,
) {
	return selectedId &&
		!state.isError &&
		!state.isFetching &&
		state.isFetchedAfterMount
		? data
		: undefined;
}

export function currentImportReview<
	Job extends { id: string; version: number },
>(
	jobs: Job[],
	review: { job: { id: string; version: number } } | null,
	canWrite: boolean,
) {
	return canWrite && review
		? jobs.find(
				(job) => job.id === review.job.id && job.version === review.job.version,
			)
		: undefined;
}

export function validImportTarget(
	canWrite: boolean,
	accounts: { id: string; enabled: boolean }[],
	folders: { id: string; mailboxAccountId: string | null }[],
	options: { mailboxAccountId: string; folderId: string | null },
) {
	return (
		canWrite &&
		accounts.some(
			(account) => account.id === options.mailboxAccountId && account.enabled,
		) &&
		(!options.folderId ||
			folders.some(
				(folder) =>
					folder.id === options.folderId &&
					(!folder.mailboxAccountId ||
						folder.mailboxAccountId === options.mailboxAccountId),
			))
	);
}

export function importAccessDenied(error: unknown) {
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
