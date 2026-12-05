import type { TRPCQueryKey } from "@trpc/tanstack-react-query";

export const TRACKING_OPENED = ["ALL", "OPENED", "UNOPENED"] as const;
export const TRACKING_OUTCOMES = [
	"ALL",
	"ACCEPTED",
	"REJECTED",
	"PARTIAL",
	"UNKNOWN",
	"SUBMITTING",
	"RELEASED",
] as const;
export type TrackingFilters = {
	opened: (typeof TRACKING_OPENED)[number];
	outcome: (typeof TRACKING_OUTCOMES)[number];
	from: string;
	to: string;
};
export const defaultTrackingFilters: TrackingFilters = {
	opened: "ALL",
	outcome: "ALL",
	from: "",
	to: "",
};
type TrackingQueryState = {
	isError: boolean;
	isFetching: boolean;
	isFetchedAfterMount: boolean;
};

function day(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
	const date = new Date(`${value}T00:00:00.000Z`);
	return Number.isFinite(date.getTime()) &&
		date.toISOString().slice(0, 10) === value
		? date
		: undefined;
}

export function trackingFilterInput(filters: TrackingFilters) {
	const from = filters.from ? day(filters.from) : undefined;
	const to = filters.to ? day(filters.to) : undefined;
	const before = to
		? new Date(to.getTime() + 86_400_000).toISOString()
		: undefined;
	if (
		(filters.from && !from) ||
		(filters.to && !to) ||
		(before && before.length !== 24) ||
		(from && to && from > to) ||
		(filters.opened === "UNOPENED" && (from || to))
	)
		return undefined;
	return {
		opened: filters.opened,
		outcome: filters.outcome,
		...(from ? { openedAfter: from.toISOString() } : {}),
		...(before ? { openedBefore: before } : {}),
	};
}

export function trackingQueryKey(
	key: TRPCQueryKey,
	userId: string,
	generation: number,
) {
	const viewerKey: [
		string[],
		NonNullable<TRPCQueryKey[1]> & {
			trackingViewerId: string;
			trackingGeneration: number;
		},
	] = [
		key[0],
		{ ...key[1], trackingViewerId: userId, trackingGeneration: generation },
	];
	return viewerKey;
}

export function currentTrackingList<Data>(
	state: TrackingQueryState & {
		open: boolean;
		userId: string;
		canRead: boolean;
		valid: boolean;
	},
	data: Data | undefined,
) {
	return state.open &&
		state.userId &&
		state.canRead &&
		state.valid &&
		!state.isError &&
		state.isFetchedAfterMount
		? data
		: undefined;
}

export function currentTrackingEvents<Data extends { id: string }>(
	state: TrackingQueryState,
	data: Data | undefined,
	selectedId: string | undefined,
) {
	return selectedId &&
		data?.id === selectedId &&
		!state.isError &&
		!state.isFetching &&
		state.isFetchedAfterMount
		? data
		: undefined;
}

export function trackingReadDenied(error: unknown) {
	if (!error || typeof error !== "object") return false;
	if ("status" in error && [401, 403, 404].includes(Number(error.status)))
		return true;
	if (
		!("data" in error) ||
		!error.data ||
		typeof error.data !== "object" ||
		!("code" in error.data)
	)
		return false;
	return ["FORBIDDEN", "UNAUTHORIZED", "NOT_FOUND"].includes(
		String(error.data.code),
	);
}
