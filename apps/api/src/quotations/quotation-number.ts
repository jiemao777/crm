export function quotationNumber(): string {
	const now = new Date();
	const stamp = now
		.toISOString()
		.replace(/[-:TZ.]/g, "")
		.slice(0, 14);
	return `QT-${stamp}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
}
