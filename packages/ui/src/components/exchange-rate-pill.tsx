import { cn } from "@crm/ui/lib/utils";
import { type ComponentProps, Fragment } from "react";

export type ExchangeRatePillGroup = {
	effectiveDate: string;
	rates: { currency: string; symbol: string; value: string }[];
};

function Divider() {
	return <span aria-hidden="true" className="h-3.5 w-px bg-border" />;
}

export function ExchangeRatePill({
	groups,
	effectiveLabel,
	className,
	...props
}: ComponentProps<"span"> & {
	groups: ExchangeRatePillGroup[];
	effectiveLabel: string;
}) {
	return (
		<span
			data-slot="exchange-rate-pill"
			className={cn(
				"inline-flex h-7 items-center gap-2.5 whitespace-nowrap rounded-full border border-primary/20 bg-primary/5 pr-3 pl-1.5 text-muted-foreground text-xs tabular-nums transition-colors hover:border-primary/40 hover:bg-primary/10",
				className,
			)}
			{...props}
		>
			{groups.map((group, index) => (
				<Fragment key={group.effectiveDate}>
					{index > 0 ? <Divider /> : null}
					{group.rates.map((rate, position) => (
						<Fragment key={rate.currency}>
							{position > 0 ? <Divider /> : null}
							<span className="inline-flex items-center gap-1.5">
								<span
									aria-hidden="true"
									className="grid size-4.5 place-items-center rounded-full bg-primary/15 font-semibold text-primary text-xs"
								>
									{rate.symbol}
								</span>
								<span>{rate.currency}</span>
								<span className="font-semibold text-foreground text-sm">
									{rate.value}
								</span>
							</span>
						</Fragment>
					))}
					{group.effectiveDate ? (
						<span className="opacity-80">
							{group.effectiveDate} {effectiveLabel}
						</span>
					) : null}
				</Fragment>
			))}
		</span>
	);
}
