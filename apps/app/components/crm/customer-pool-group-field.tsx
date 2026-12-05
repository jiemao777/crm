"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { InlineSelectField } from "@/components/crm/inline-field";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";

export function CustomerPoolGroupField({
	companyId,
	group,
}: {
	companyId: string;
	group: { id: string; name: string } | null;
}) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const permission = useRecordAccess("company", companyId);
	const cache = useCrmCache();
	const groups = useQuery({
		...trpc.companies.poolGroupOptions.queryOptions({ id: companyId }),
		enabled: permission.can("update"),
	});
	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["companies"]["update"]
	>((input, duplicateConfirmation) =>
		update.mutate({ ...input, data: { ...input.data, duplicateConfirmation } }),
	);
	const update = useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: () => cache.company(companyId, { settle: "record" }),
			onError: (error, input) => {
				if (!duplicate.handle(error, input)) toast.error(error.message);
			},
		}),
	);
	if (!group && !groups.data?.enabled) return null;
	const options =
		groups.data?.groups.map((item) => ({ value: item.id, label: item.name })) ??
		[];
	if (group && !options.some((item) => item.value === group.id))
		options.unshift({ value: group.id, label: group.name });
	return (
		<>
			{duplicate.dialog}
			<InlineSelectField
				label={
					language !== "en" ? localizeUiText(language, "公海组") : "Pool group"
				}
				value={group?.id ?? ""}
				options={options}
				disabled={
					!permission.can("update") ||
					!groups.data?.enabled ||
					!groups.data.groups.length ||
					update.isPending ||
					groups.isError
				}
				disabledReason={
					groups.isError
						? language !== "en"
							? localizeUiText(language, "无法读取可选公海组，请刷新后重试")
							: "Unable to load available groups"
						: permission.reason
				}
				placeholder={
					language !== "en"
						? localizeUiText(language, "选择公海组")
						: "Select pool group"
				}
				onSave={(poolGroupId) =>
					update.mutate({ id: companyId, data: { poolGroupId } })
				}
			/>
		</>
	);
}
