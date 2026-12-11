"use client";

import { ExchangeRatePill } from "@crm/ui/components/exchange-rate-pill";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import { useQuery } from "@tanstack/react-query";
import { IntentLink as Link } from "@/components/intent-link";
import { exchangeRateGroups } from "@/lib/exchange-rate-display";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

const refresh = { staleTime: 5 * 60_000, refetchInterval: 5 * 60_000 };

export function ExchangeRateChip() {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const workspaceUrl = useWorkspaceUrl();
	const usd = useQuery({
		...trpc.exchangeRates.orderDefault.queryOptions({ currency: "USD" }),
		...refresh,
	});
	const eur = useQuery({
		...trpc.exchangeRates.orderDefault.queryOptions({ currency: "EUR" }),
		...refresh,
	});
	const groups = exchangeRateGroups([
		{ currency: "USD", ...usd.data },
		{ currency: "EUR", ...eur.data },
	]);
	if (!groups.length) return null;
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Link
					href={workspaceUrl("/settings/exchange-rates")}
					className="rounded-full"
				>
					<ExchangeRatePill
						groups={groups}
						effectiveLabel={localizeUiText(language, "生效", "effective")}
					/>
				</Link>
			</TooltipTrigger>
			<TooltipContent>
				{localizeUiText(
					language,
					"1 外币可兑换的人民币金额，与订单和报价的默认汇率一致（点击前往维护）",
					"CNY per unit of currency. Default rates for orders and quotations (click to manage)",
				)}
			</TooltipContent>
		</Tooltip>
	);
}
