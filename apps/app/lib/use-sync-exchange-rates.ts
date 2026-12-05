import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

export function useSyncExchangeRates() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { t } = useLanguage();
	return useMutation(
		trpc.exchangeRates.syncToday.mutationOptions({
			onSuccess: async ({ date, inserted, available, status }) => {
				if (status === "unpublished") {
					toast.info(t("exchangeRates.unpublished", { date }));
					return;
				}
				toast.success(
					inserted > 0
						? t("exchangeRates.synced", { date, count: inserted })
						: t("exchangeRates.alreadySaved", { date, count: available }),
				);
				await Promise.all([
					client.invalidateQueries({ queryKey: trpc.exchangeRates.pathKey() }),
					client.invalidateQueries({ queryKey: trpc.quotations.pathKey() }),
					client.invalidateQueries({ queryKey: trpc.dashboard.pathKey() }),
				]);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
}
