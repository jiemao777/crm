"use client";

import { DealStage } from "@crm/db/enums";
import { StageProgress } from "@crm/ui/components/stage-progress";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import {
	dealStageLabel,
	isClosedStage,
	OPEN_STAGES,
} from "@/components/crm/deal-stage";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";

const RAIL = [...OPEN_STAGES, DealStage.WON] as readonly DealStage[];

export function StageStepper({
	dealId,
	stage,
	disabled = false,
}: {
	dealId: string;
	stage: DealStage;
	disabled?: boolean;
}) {
	const { language, t } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();

	const setStage = useMutation(
		trpc.deals.setStage.mutationOptions({
			onSuccess: async (result) => {
				await cache.deal(dealId);
				if (result.changed) toast.success(t("deal.stageUpdated"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const exited = isClosedStage(stage) && stage !== DealStage.WON;
	const steps = exited ? OPEN_STAGES : RAIL;
	const currentIndex = exited ? steps.length : steps.indexOf(stage);

	return (
		<StageProgress
			steps={[
				...steps.map((option) => ({
					value: option,
					label: dealStageLabel(option, language),
				})),
				...(exited
					? [
							{
								value: stage,
								label: dealStageLabel(stage, language),
								terminal: true,
							},
						]
					: []),
			]}
			currentIndex={currentIndex}
			disabled={disabled || setStage.isPending}
			onSelect={(option) =>
				setStage.mutate({ id: dealId, stage: option as DealStage })
			}
		/>
	);
}
