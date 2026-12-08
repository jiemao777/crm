import type { PdfRemoval } from "@crm/db/pdf-tools-contracts";
import { useQuery } from "@tanstack/react-query";

export type LoadRemovalPreview = (
	page: number,
	removals: PdfRemoval[],
	signal: AbortSignal,
) => Promise<string | null>;
export type PreviewSource = {
	sourceKey: string;
	load?: LoadRemovalPreview;
	pages: Map<number, PdfRemoval[]>;
};

export function useRemovalPreview(
	source: PreviewSource | undefined,
	page: number,
	visible = true,
) {
	const edits = source?.pages.get(page);
	const active = !!edits?.length && visible;
	const query = useQuery({
		queryKey: ["pdf-removal-preview", source?.sourceKey, page, edits],
		enabled: active && !!source?.load,
		queryFn: async ({ signal }) => {
			const deadline = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
			const url = await source!.load!(page, edits!, deadline);
			if (!url) throw new Error("Preview unavailable");
			const image = new Image();
			image.src = url;
			await image.decode();
			deadline.throwIfAborted();
			return { url, ids: edits!.map((e) => e.id) };
		},
		staleTime: Infinity,
		gcTime: 15_000,
		placeholderData: (previous, previousQuery) =>
			previousQuery?.queryKey[1] === source?.sourceKey &&
			previousQuery?.queryKey[2] === page
				? previous
				: undefined,
		retry: false,
	});
	return {
		url: active ? query.data?.url : undefined,
		applied: active ? query.data?.ids : undefined,
		loading: active && query.isFetching,
		failed: active && (!source?.load || query.isError),
	};
}
