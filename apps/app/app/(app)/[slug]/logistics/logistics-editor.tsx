"use client";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PartnerProfileForm } from "@/components/partner-profile-form";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	ShippingAccessNotice,
	useShippingAccess,
} from "../shipments/shipping-ui";
type Logistics = RouterOutputs["shipments"]["logisticsDetail"];
export function LogisticsEditor({
	company,
	onCancel,
	onSaved,
}: {
	company?: Logistics;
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
					id: company?.id,
					version: company?.version,
					active: company ? values.active === "true" : true,
				});
				await cache.partner("logistics");
				if ("reviewPending" in saved) {
					toast.success("已提交档案审核");
					onSaved(null);
				} else {
					toast.success("物流公司已保存");
					onSaved(saved.id);
				}
			}}
		/>
	);
}

export function CreateLogistics() {
	const access = useShippingAccess("logistics");
	const router = useRouter();
	const url = useWorkspaceUrl();
	if (!access.read || !access.create)
		return <ShippingAccessNotice access={access} />;
	return (
		<LogisticsEditor
			onCancel={() => router.push(url("/logistics"))}
			onSaved={(id) =>
				router.replace(
					url(id ? `/logistics/${encodeURIComponent(id)}` : "/logistics"),
				)
			}
		/>
	);
}
