"use client";

import { StarRating } from "@crm/ui/components/star-rating";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";

export function CustomerStarEditor({
	id,
	compact = false,
	value,
}: {
	id: string;
	compact?: boolean;
	value: number | null;
}) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const permission = useRecordAccess("company", id);
	const lock = useRef(false);
	const save = useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: () => cache.company(id, { settle: "record" }),
		}),
	);
	return (
		<StarRating
			size={compact ? "compact" : "default"}
			label={
				language !== "en"
					? localizeUiText(language, "客户星级")
					: "Customer rating"
			}
			value={value}
			disabled={!permission.can("update") || save.isPending}
			onValueChange={async (customerStarRating) => {
				if (
					lock.current ||
					!permission.can("update") ||
					customerStarRating === value
				)
					return;
				lock.current = true;
				try {
					await save.mutateAsync({ id, data: { customerStarRating } });
				} catch (error) {
					toast.error(error instanceof Error ? error.message : String(error));
				} finally {
					lock.current = false;
				}
			}}
		/>
	);
}
