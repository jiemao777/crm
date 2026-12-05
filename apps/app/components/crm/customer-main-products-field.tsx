"use client";

import type { CustomerProductSelection } from "@crm/db/customer-product-catalog";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerMainProductPicker } from "./customer-main-product-picker";

export function CustomerMainProductsField({
	companyId,
	values,
	selections,
}: {
	companyId: string;
	values: readonly string[];
	selections: readonly CustomerProductSelection[];
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const cache = useCrmCache();
	const access = useAccess();
	const permission = useRecordAccess("company", companyId);
	const canRead = access.can("company", "read") && permission.can("read");
	const canEdit =
		canRead && access.can("company", "update") && permission.can("update");
	const update = useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: () => cache.company(companyId, { settle: "record" }),
			onError: async (error) => {
				toast.error(error.message);
				await Promise.all([
					client.invalidateQueries({ queryKey: trpc.access.pathKey() }),
					client.invalidateQueries({
						queryKey: trpc.companies.byId.queryKey({ id: companyId }),
					}),
					client.invalidateQueries({
						queryKey: trpc.companies.mainProductCatalog.pathKey(),
					}),
				]);
			},
		}),
	);
	if (!canRead) return <EmptyCellValue />;
	if (!canEdit)
		return selections.length ? (
			<span title={selections.map((item) => item.path.join(" / ")).join("\n")}>
				{selections.map((item) => item.label).join("、")}
			</span>
		) : (
			<EmptyCellValue />
		);
	return (
		<CustomerMainProductPicker
			key={companyId}
			values={values}
			disabled={update.isPending}
			onChange={(mainProductCategoryIds) => {
				if (
					!canEdit ||
					update.isPending ||
					JSON.stringify(values) === JSON.stringify(mainProductCategoryIds)
				)
					return;
				update.mutate({ id: companyId, data: { mainProductCategoryIds } });
			}}
		/>
	);
}
