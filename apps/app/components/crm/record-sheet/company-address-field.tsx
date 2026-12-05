"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";

export function CompanyAddressField({
	companyId,
	address,
}: {
	companyId: string;
	address: string | null;
}) {
	const { language } = useLanguage();
	const id = useId();
	const [draft, setDraft] = useState(address ?? "");
	const access = useRecordAccess("company", companyId);
	const trpc = useTRPC();
	const cache = useCrmCache();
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
	const zh = language !== "en";
	return (
		<Field>
			{duplicate.dialog}
			<FieldLabel htmlFor={id}>
				{zh ? localizeUiText(language, "详细地址") : "Address"}
			</FieldLabel>
			<Textarea
				id={id}
				value={draft}
				maxLength={2000}
				readOnly={!access.can("update")}
				disabled={update.isPending}
				onChange={(event) => setDraft(event.target.value)}
			/>
			{access.can("update") && draft.trim() !== (address ?? "") ? (
				<>
					<Button
						disabled={update.isPending}
						onClick={() =>
							update.mutate({ id: companyId, data: { address: draft.trim() } })
						}
					>
						{zh ? localizeUiText(language, "保存地址") : "Save address"}
					</Button>
					<Button
						variant="outline"
						disabled={update.isPending}
						onClick={() => setDraft(address ?? "")}
					>
						{zh ? localizeUiText(language, "取消") : "Cancel"}
					</Button>
				</>
			) : null}
		</Field>
	);
}
