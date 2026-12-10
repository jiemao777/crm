"use client";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { PartnerProfileForm } from "@/components/partner-profile-form";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";

type Logistics = RouterOutputs["shipments"]["logisticsDetail"];
export function LogisticsEditor({
	company,
	onCancel,
	onSaved,
}: {
	company: Logistics;
	onCancel: () => void;
	onSaved: (id: string | null) => void;
}) {
	const trpc = useTRPC(),
		cache = useCrmCache();
	const save = useMutation(trpc.shipments.logisticsSave.mutationOptions());
	return (
		<PartnerProfileForm
			kind="logistics"
			row={company}
			onCancel={onCancel}
			onSave={async (values) => {
				const saved = await save.mutateAsync({
					...values,
					id: company.id,
					version: company.version,
					active: values.active === "true",
				});
				await cache.partner("logistics");
				const reviewPending = "reviewPending" in saved;
				toast.success(reviewPending ? "已提交档案审核" : "物流公司已保存", {
					richColors: false,
					classNames: { icon: "text-primary" },
				});
				onSaved(reviewPending ? null : saved.id);
			}}
		/>
	);
}
