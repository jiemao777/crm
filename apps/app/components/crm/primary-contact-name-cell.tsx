"use client";

import { Button } from "@crm/ui/components/button";
import { CustomerCellEditTrigger } from "@crm/ui/components/customer-cell-edit";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { Input } from "@crm/ui/components/input";
import { useMutation } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";

export function PrimaryContactNameCell({
	contactId,
	name,
	editable,
	required,
}: {
	contactId: string;
	name: string;
	editable: boolean;
	required: boolean;
}) {
	const { language, t } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const permissions = useRecordAccess("contact", contactId, editable);
	const canEdit =
		editable && permissions.can("read") && permissions.can("update");
	const [draft, setDraft] = useState<string | null>(null);
	const restoreFocus = useRef(false);
	const label = localizeUiText(
		language,
		"编辑主要联系人名称",
		"Edit primary contact name",
	);
	const close = () => {
		restoreFocus.current = true;
		setDraft(null);
	};
	const focusField = useCallback((input: HTMLInputElement | null) => {
		input?.focus({ preventScroll: true });
		input?.select();
	}, []);
	const focusTrigger = useCallback((button: HTMLButtonElement | null) => {
		if (button && restoreFocus.current) {
			restoreFocus.current = false;
			button.focus({ preventScroll: true });
		}
	}, []);
	const update = useMutation(
		trpc.contacts.update.mutationOptions({
			onSuccess: async () => {
				await cache.contact(contactId);
				close();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	if (draft === null || !canEdit) {
		return (
			<CustomerCellEditTrigger
				ref={focusTrigger}
				label={label}
				disabled={!canEdit}
				onClick={() => setDraft(name)}
			>
				{name || <EmptyCellValue />}
			</CustomerCellEditTrigger>
		);
	}
	return (
		<form
			className="flex min-w-0 items-center gap-1"
			onClick={(event) => event.stopPropagation()}
			onKeyDown={(event) => {
				event.stopPropagation();
				if (
					event.nativeEvent.isComposing ||
					event.nativeEvent.keyCode === 229
				) {
					if (event.key === "Enter") event.preventDefault();
					return;
				}
				if (event.key === "Escape" && !update.isPending) {
					event.preventDefault();
					close();
				}
			}}
			onSubmit={(event) => {
				event.preventDefault();
				event.stopPropagation();
				if (!canEdit || update.isPending) return;
				const next = draft.trim();
				if (next === name) {
					close();
					return;
				}
				if (required && !next) return;
				update.mutate({ id: contactId, data: { nickname: next || null } });
			}}
		>
			<Input
				ref={focusField}
				aria-label={label}
				className="h-7 min-w-0 text-xs"
				value={draft}
				maxLength={200}
				required={required}
				readOnly={update.isPending}
				onChange={(event) => setDraft(event.target.value)}
			/>
			<Button
				type="submit"
				size="icon-xs"
				variant="ghost"
				aria-label={t("common.save")}
				disabled={update.isPending}
			>
				<Check aria-hidden="true" />
			</Button>
		</form>
	);
}
