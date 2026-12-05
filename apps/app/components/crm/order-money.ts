const CNY = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function formatCny(cents: number): string {
	return `CNY ${CNY.format(cents / 100)}`;
}

export function formatExchangeRate(
	currency: string,
	rate: number | null,
): string | null {
	if (rate === null) return null;
	return `100${currency} = ${CNY.format(rate)}CNY`;
}
