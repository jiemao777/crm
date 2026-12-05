export function mailReceivedAt(value: Date | null | undefined): Date | null {
	return value instanceof Date && Number.isFinite(value.getTime())
		? new Date(value.getTime())
		: null;
}

export function gmailReceivedAt(value: string | null | undefined): Date | null {
	if (!value || !/^\d+$/.test(value)) return null;
	const milliseconds = Number(value);
	if (!Number.isSafeInteger(milliseconds)) return null;
	return mailReceivedAt(new Date(milliseconds));
}
