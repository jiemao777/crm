"use client";

import { MAIL_SYSTEM_TAGS } from "@crm/db/mail-system-tags";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { MailSettingsActions } from "@crm/ui/components/mail-settings-layout";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function MailSystemTagsDialog({
	messageId,
	tagIds,
	onChanged,
}: {
	messageId: string;
	tagIds: string[];
	onChanged: () => Promise<unknown>;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState(tagIds);
	const mutation = useMutation(
		trpc.google.setSystemTags.mutationOptions({
			onSuccess: async () => {
				await onChanged();
				setOpen(false);
			},
		}),
	);
	return (
		<Dialog
			open={open}
			onOpenChange={(value) => {
				if (mutation.isPending) return;
				if (value) {
					setSelected(tagIds);
					mutation.reset();
				}
				setOpen(value);
			}}
		>
			<DialogTrigger asChild>
				<Button size="sm" variant="outline">
					{zh ? localizeUiText(language, "系统邮件标签") : "System mail tags"}
				</Button>
			</DialogTrigger>
			<DialogContent scrollable>
				<DialogHeader>
					<DialogTitle>
						{zh ? localizeUiText(language, "系统邮件标签") : "System mail tags"}
					</DialogTitle>
					<DialogDescription>
						{zh
							? localizeUiText(language, "为这封邮件选择标签，便于邮件搜索。")
							: "Choose tags for this message to use in mail search."}
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						mutation.mutate({ messageId, tagIds: selected });
					}}
				>
					<FieldGroup>
						{MAIL_SYSTEM_TAGS.map((tag) => (
							<Field key={tag.id} orientation="horizontal">
								<Checkbox
									id={`${id}-${tag.id}`}
									checked={selected.includes(tag.id)}
									disabled={mutation.isPending}
									onCheckedChange={(checked) =>
										setSelected(
											checked === true
												? [...new Set([...selected, tag.id])]
												: selected.filter((value) => value !== tag.id),
										)
									}
								/>
								<FieldLabel htmlFor={`${id}-${tag.id}`}>{tag.name}</FieldLabel>
							</Field>
						))}
					</FieldGroup>
					{mutation.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{mutation.error.message}</AlertDescription>
						</Alert>
					) : null}
					<MailSettingsActions>
						<Button type="submit" disabled={mutation.isPending}>
							{zh ? localizeUiText(language, "保存") : "Save"}
						</Button>
					</MailSettingsActions>
				</form>
			</DialogContent>
		</Dialog>
	);
}
