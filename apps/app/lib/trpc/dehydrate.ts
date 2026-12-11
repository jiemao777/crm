import {
	type DehydratedState,
	dehydrate,
	type QueryClient,
} from "@tanstack/react-query";

export function dehydrateForBrowser(
	client: QueryClient,
	now = Date.now(),
): DehydratedState {
	const state = dehydrate(client);
	return {
		...state,
		queries: state.queries.map((query) =>
			query.state.dataUpdateCount > 0
				? { ...query, state: { ...query.state, dataUpdateCount: now } }
				: query,
		),
	};
}
