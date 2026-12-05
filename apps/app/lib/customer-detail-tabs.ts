const customerDetailTabOrder = [
	"activity",
	"overview",
	"deals",
	"tips",
	"research",
	"analytics",
	"documents",
	"history",
	"agent",
	"contacts",
	"custom-fields",
];

export function orderCustomerDetailTabs<T extends { value: string }>(
	tabs: T[],
): T[] {
	const rank = (value: string) => {
		const index = customerDetailTabOrder.indexOf(value);
		return index === -1 ? customerDetailTabOrder.length : index;
	};
	return [...tabs].sort((a, b) => rank(a.value) - rank(b.value));
}
