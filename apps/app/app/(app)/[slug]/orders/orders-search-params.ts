import { createListSearchParams } from "@/components/data-table/list-search-params";

export const ordersSearchParams = createListSearchParams({
	defaultSort: "createdAt",
	defaultDir: "desc",
	facetIds: ["owner", "status", "merchandiser"] as const,
	searchIds: [
		"customerName",
		"customerShortName",
		"orderNumber",
		"orderName",
		"orderDate",
	] as const,
});
