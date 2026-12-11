"use client";

import Ai from "@carbon/icons-react/es/Ai";
import Email from "@carbon/icons-react/es/Email";
import Idea from "@carbon/icons-react/es/Idea";
import PinFilled from "@carbon/icons-react/es/PinFilled";
import {
	Alert,
	AlertAction,
	AlertDescription,
	AlertTitle,
} from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Icon } from "@crm/ui/components/icon";
import { useQuery } from "@tanstack/react-query";
import { extractPinnedTipSummary } from "@/lib/customer-detail-v5-tabs";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { Timeline } from "./timeline";

export type CustomerV5TimelineProps = {
	companyId: string;
	hasDomain?: boolean;
	onOpenTips?: () => void;
	onOpenResearch?: () => void;
	onCompose?: () => void;
};

export function CustomerV5Timeline({
	companyId,
	hasDomain = false,
	onOpenTips,
	onOpenResearch,
	onCompose,
}: CustomerV5TimelineProps) {
	const access = useAccess();
	const trpc = useTRPC();
	const canReadCustomer = access.can("company", "read");
	const canReadMail = access.can("mail", "read");
	const tips = useQuery({
		...trpc.customerMailTrail.tips.queryOptions({ companyId }),
		enabled: canReadCustomer && canReadMail,
		retry: false,
		staleTime: 60_000,
	});
	const activityCounts = useQuery({
		...trpc.activities.timelineCounts.queryOptions({ companyId }),
		enabled: canReadCustomer,
		retry: false,
		staleTime: 30_000,
	});
	const pinnedTip = extractPinnedTipSummary(tips.data?.rows);
	const showStarter =
		activityCounts.data?.all === 0 && Boolean(onOpenResearch || onCompose);
	const starterDescription = !onOpenResearch
		? "这个客户还没有互动动态，先写下第一封开发信吧。"
		: !onCompose
			? "这个客户还没有互动动态，可以先运行 AI 背调。"
			: hasDomain
				? "这个客户还没有互动动态，可以先运行 AI 背调，或写下第一封开发信。"
				: "这个客户还没有互动动态。补充客户域名后可运行 AI 背调；也可以先写下第一封开发信。";

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			{pinnedTip || showStarter ? (
				<div className="flex shrink-0 flex-col gap-2 border-b px-4 py-3 sm:px-8">
					{pinnedTip ? (
						<Alert variant="settings">
							<Icon icon={PinFilled} />
							<AlertTitle>置顶合作须知</AlertTitle>
							<AlertDescription>{pinnedTip.text}</AlertDescription>
							{onOpenTips ? (
								<AlertAction>
									<Button
										variant="ghost"
										size="xs"
										aria-label="查看或编辑置顶合作须知"
										onClick={onOpenTips}
									>
										查看 / 编辑
									</Button>
								</AlertAction>
							) : null}
						</Alert>
					) : null}
					{showStarter ? (
						<Alert variant="settings">
							<Icon icon={Idea} />
							<AlertTitle>从第一条互动开始</AlertTitle>
							<AlertDescription>{starterDescription}</AlertDescription>
							<div className="col-start-2 flex flex-wrap gap-2 pt-1">
								{onOpenResearch ? (
									<Button
										variant="outline"
										size="sm"
										disabled={!hasDomain}
										title={
											hasDomain ? undefined : "补充客户域名后可运行 AI 背调"
										}
										onClick={onOpenResearch}
									>
										<Icon icon={Ai} data-icon="inline-start" />
										运行 AI 背调
									</Button>
								) : null}
								{onCompose ? (
									<Button size="sm" onClick={onCompose}>
										<Icon icon={Email} data-icon="inline-start" />
										写第一封开发信
									</Button>
								) : null}
							</div>
						</Alert>
					) : null}
				</div>
			) : null}
			<Timeline anchor={{ companyId }} />
		</div>
	);
}
