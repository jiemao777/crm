import { cn } from "@crm/ui/lib/utils";

export function orderDisplayName(
	orderName: string | null | undefined,
	dealName: string | null | undefined,
): { text: string; fromDeal: boolean } {
	const own = orderName?.trim();
	if (own) return { text: own, fromDeal: false };
	const deal = dealName?.trim();
	if (deal) return { text: deal, fromDeal: true };
	return { text: "—", fromDeal: false };
}

export function OrderName({
	orderName,
	dealName,
	className,
	muted = false,
}: {
	orderName?: string | null;
	dealName?: string | null;
	className?: string;
	muted?: boolean;
}) {
	const { text } = orderDisplayName(orderName, dealName);
	return (
		<span className={cn("min-w-0", className)} title={text}>
			<span className={cn("truncate", muted && "text-muted-foreground")}>
				{text}
			</span>
		</span>
	);
}
