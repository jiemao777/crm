import type { RouterOutputs } from "@/lib/trpc/types";

type Preview = RouterOutputs["access"]["preview"];
type Detail = RouterOutputs["access"]["mailImpact"];

export type PreviewRequestState = {
	started: boolean;
	fetching: boolean;
	error: boolean;
	fetchedAfterMount: boolean;
	expectedFingerprint?: string;
	detailError?: boolean;
	detailFingerprint?: string;
};

export function currentMailPreview(
	state: PreviewRequestState,
	data: Preview | undefined,
) {
	if (
		!state.started ||
		state.fetching ||
		state.error ||
		state.detailError ||
		!state.fetchedAfterMount ||
		!data ||
		(state.expectedFingerprint &&
			state.expectedFingerprint !== data.fingerprint) ||
		(state.detailFingerprint && state.detailFingerprint !== data.fingerprint)
	)
		return undefined;
	return data;
}

export function currentMailImpact(
	preview: Preview | undefined,
	memberId: string | undefined,
	state: { fetching: boolean; error: boolean; fetchedAfterMount: boolean },
	data: Detail | undefined,
) {
	if (
		!preview ||
		!memberId ||
		state.fetching ||
		state.error ||
		!state.fetchedAfterMount ||
		data?.fingerprint !== preview.fingerprint ||
		data.member.userId !== memberId
	)
		return undefined;
	return data;
}

export function nextMailImpactPage(history: string[], cursor: string | null) {
	return cursor && !history.includes(cursor) ? [...history, cursor] : history;
}
