"use client";

import { CustomerCellEditScope } from "@crm/ui/components/customer-cell-edit";
import { CustomerCellSelect } from "@crm/ui/components/customer-cell-select";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { CustomerBusinessTypePicker } from "@/components/crm/customer-business-type-picker";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { CustomerStagePicker } from "@/components/crm/customer-stage-picker";
import {
	CUSTOMER_TYPE_KEYS,
	type CustomerTypeValue,
	customerTypeOptions,
} from "@/lib/customer-type-options";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";

type UpdateInput = RouterInputs["companies"]["update"];

function useCustomerFieldSave(
	companyId: string,
	onError?: (error: unknown, input: UpdateInput) => boolean,
) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	return useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: () => cache.company(companyId, { settle: "record" }),
			onError: (error, input) => {
				if (!onError?.(error, input)) toast.error(error.message);
			},
		}),
	);
}

export function CustomerStageEditor({
	companyId,
	value,
}: {
	companyId: string;
	value: { id: string; name: string; color: string } | null;
}) {
	const permission = useRecordAccess("company", companyId);
	const save = useCustomerFieldSave(companyId);
	return (
		<CustomerCellEditScope>
			<CustomerStagePicker
				variant="cell"
				value={value}
				disabled={!permission.can("update")}
				pending={save.isPending}
				onChange={(stage) =>
					save.mutate({
						id: companyId,
						data: { customerStageId: stage?.id ?? null },
					})
				}
			/>
		</CustomerCellEditScope>
	);
}

export function CustomerBusinessTypeEditor({
	companyId,
	value,
}: {
	companyId: string;
	value: { id: string; name: string } | null;
}) {
	const permission = useRecordAccess("company", companyId);
	const save = useCustomerFieldSave(companyId);
	return (
		<CustomerCellEditScope>
			<CustomerBusinessTypePicker
				variant="cell"
				value={value}
				disabled={!permission.can("update")}
				pending={save.isPending}
				onChange={(businessType) =>
					save.mutate({
						id: companyId,
						data: { businessTypeId: businessType?.id ?? null },
					})
				}
			/>
		</CustomerCellEditScope>
	);
}

export function CustomerTypeEditor({
	companyId,
	value,
}: {
	companyId: string;
	value: CustomerTypeValue;
}) {
	const { t, language } = useLanguage();
	const permission = useRecordAccess("company", companyId);
	const [open, setOpen] = useState(false);
	const duplicate = useCustomerDuplicateConfirmation<UpdateInput>(
		(input, duplicateConfirmation) =>
			save.mutate({
				...input,
				data: { ...input.data, duplicateConfirmation },
			}),
	);
	const save = useCustomerFieldSave(companyId, duplicate.handle);
	return (
		<CustomerCellEditScope>
			<CustomerCellSelect
				label={localizeUiText(language, "编辑客户分类", "Edit classification")}
				display={t(CUSTOMER_TYPE_KEYS[value])}
				value={value}
				options={customerTypeOptions(t)}
				open={open}
				onOpenChange={setOpen}
				onValueChange={(customerType) =>
					save.mutate({
						id: companyId,
						data: { customerType: customerType as CustomerTypeValue },
					})
				}
				disabled={!permission.can("update")}
				pending={save.isPending}
			/>
			{duplicate.dialog}
		</CustomerCellEditScope>
	);
}
