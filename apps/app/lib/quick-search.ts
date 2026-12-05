export const QUICK_SEARCH_KINDS = [
	"company",
	"contact",
	"deal",
	"salesOrder",
	"supplier",
	"purchaseOrder",
	"shipment",
	"paymentRequest",
	"receipt",
] as const;

export type QuickSearchKind = (typeof QUICK_SEARCH_KINDS)[number];

export type QuickSearchRequest = { text: string; kind: QuickSearchKind | null };

const QUICK_SEARCH_EVENT = "crm:quick-search";

export function requestQuickSearch(request: QuickSearchRequest) {
	window.dispatchEvent(
		new CustomEvent<QuickSearchRequest>(QUICK_SEARCH_EVENT, {
			detail: request,
		}),
	);
}

export function onQuickSearchRequest(
	listener: (request: QuickSearchRequest) => void,
) {
	const handle = (event: Event) =>
		listener((event as CustomEvent<QuickSearchRequest>).detail);
	window.addEventListener(QUICK_SEARCH_EVENT, handle);
	return () => window.removeEventListener(QUICK_SEARCH_EVENT, handle);
}

export const quickSearchPaths = {
	salesOrder: "/orders",
	supplier: "/suppliers",
	purchaseOrder: "/purchase-orders",
	shipment: "/shipments",
	paymentRequest: "/payment-requests",
	receipt: "/receipts",
} as const;

const VISIBLE_QUICK_SEARCH_KINDS: QuickSearchKind[] = QUICK_SEARCH_KINDS.filter(
	(kind) => kind !== "deal",
);

export function quickSearchKinds(kind: QuickSearchKind | null) {
	if (kind) return VISIBLE_QUICK_SEARCH_KINDS.includes(kind) ? [kind] : [];
	return [...VISIBLE_QUICK_SEARCH_KINDS];
}
