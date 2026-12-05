export const customerSheetWidthLimits = {
	min: 480,
	max: 1100,
	defaultWidth: 600,
	viewportGutter: 320,
} as const;

export function clampCustomerSheetWidth(
	requested: number,
	viewport: number,
): number {
	const upper = Math.max(
		customerSheetWidthLimits.min,
		Math.min(
			customerSheetWidthLimits.max,
			viewport - customerSheetWidthLimits.viewportGutter,
		),
	);
	const width = Number.isFinite(requested)
		? requested
		: customerSheetWidthLimits.defaultWidth;
	return Math.round(
		Math.min(Math.max(width, customerSheetWidthLimits.min), upper),
	);
}

export function customerSheetWidthFromPointer(
	startWidth: number,
	startX: number,
	clientX: number,
	viewport: number,
): number {
	return clampCustomerSheetWidth(startWidth + (startX - clientX), viewport);
}

export function parseStoredCustomerSheetWidth(
	raw: string | null,
): number | null {
	if (!raw) return null;
	const value = Number(raw);
	return Number.isFinite(value) ? Math.round(value) : null;
}
