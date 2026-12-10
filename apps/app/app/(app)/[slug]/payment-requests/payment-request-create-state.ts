import { z } from "zod";

export const paymentAmountPattern = /^[\d,]{1,20}(\.\d{1,4})?$/;

const applyDateSchema = z.iso
	.date()
	.refine((value) => Number(value.slice(0, 4)) >= 1900);

export function paymentRequestReadiness({
	payee,
	currency,
	amount,
	applyDate,
	contractCount,
	hasPurchase,
	hasAttachment,
}: {
	payee: string;
	currency: string;
	amount: string;
	applyDate: string;
	contractCount: number;
	hasPurchase: boolean;
	hasAttachment: boolean;
}) {
	const normalizedAmount = amount.trim().replace(/,/g, "");
	return {
		required:
			payee.trim().length > 0 &&
			/^[A-Z]{3}$/.test(currency) &&
			paymentAmountPattern.test(amount) &&
			/^\d{1,14}(\.\d{1,4})?$/.test(normalizedAmount) &&
			/[1-9]/.test(normalizedAmount) &&
			applyDateSchema.safeParse(applyDate).success,
		basis: contractCount > 0 || hasPurchase,
		attachment: hasAttachment,
	};
}

export function linkedContractTotals(
	rows: readonly { currency: string; amount: string }[],
) {
	const totals = new Map<string, number>();
	for (const { currency, amount } of rows) {
		const cents = Math.round(Number(amount) * 100);
		totals.set(currency, (totals.get(currency) ?? 0) + cents);
	}
	return [...totals].map(([currency, cents]) => ({
		currency,
		amount: (cents / 100).toFixed(2),
	}));
}

export function paymentRequestFileSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
