"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";

export function ContactNotesField({
	contactId,
	notes,
}: {
	contactId: string;
	notes: string | null;
}) {
	const { language } = useLanguage();
	const id = useId();
	const [draft, setDraft] = useState(notes ?? "");
	const access = useRecordAccess("contact", contactId);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const update = useMutation(
		trpc.contacts.update.mutationOptions({
			onSuccess: () => cache.contact(contactId, { settle: "record" }),
			onError: (error) => toast.error(error.message),
		}),
	);
	const changed = draft.trim() !== (notes ?? "");
	const zh = language !== "en";
	return (
		<Field>
			<FieldLabel htmlFor={id}>
				{zh ? localizeUiText(language, "联系人备注") : "Contact notes"}
			</FieldLabel>
			<Textarea
				id={id}
				value={draft}
				maxLength={10000}
				readOnly={!access.can("update")}
				disabled={update.isPending}
				onChange={(event) => setDraft(event.target.value)}
			/>
			{access.can("update") && changed ? (
				<>
					<Button
						disabled={update.isPending}
						onClick={() =>
							update.mutate({ id: contactId, data: { notes: draft.trim() } })
						}
					>
						{zh ? localizeUiText(language, "保存备注") : "Save notes"}
					</Button>
					<Button
						variant="outline"
						disabled={update.isPending}
						onClick={() => setDraft(notes ?? "")}
					>
						{zh ? localizeUiText(language, "取消") : "Cancel"}
					</Button>
				</>
			) : null}
		</Field>
	);
}
