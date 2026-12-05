import { formatMoney } from "@crm/ui/lib/format";
import type { RouterOutputs } from "./trpc/types";

type Quotation = RouterOutputs["deals"]["byId"]["quotations"][number];

export function quotationMailDetails(quotation: Quotation): string {
	const money = (cents: number) => formatMoney(cents, quotation.currency);
	const divider = "--------------------------------";
	const lines = quotation.items.map((item) => {
		const spec = item.specification ? ` (${item.specification})` : "";
		const unit = item.unit ? ` ${item.unit}` : "";
		return `${item.productName}${spec}\n  ${item.quantity}${unit} × ${money(item.unitPriceCents)} = ${money(item.lineTotalCents)}`;
	});
	const terms = [
		quotation.incoterm
			? `Terms: ${[quotation.incoterm, quotation.originPort, quotation.destinationPort].filter(Boolean).join(" ")}`
			: null,
		quotation.paymentTerms ? `Payment: ${quotation.paymentTerms}` : null,
		quotation.leadTimeDays ? `Lead time: ${quotation.leadTimeDays} days` : null,
		quotation.validUntil
			? `Valid until: ${quotation.validUntil.slice(0, 10)}`
			: null,
	].filter(Boolean);

	return [
		`Quotation No.: ${quotation.quoteNumber} (v${quotation.version})`,
		divider,
		...lines,
		divider,
		`Total: ${money(quotation.totalCents)}`,
		...(terms.length > 0 ? ["", ...terms] : []),
	].join("\n");
}
