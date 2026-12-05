"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { Switch } from "@crm/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function MailDisplaySettings({
	settingsUrl,
	onChanged,
}: {
	settingsUrl: string;
	onChanged: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const preferences = useQuery(trpc.mailSettings.preferences.queryOptions({}));
	const { language } = useLanguage();
	const id = useId();
	const save = useMutation(
		trpc.mailSettings.savePreferences.mutationOptions({
			onSuccess: async () => {
				onChanged();
				await client.invalidateQueries({
					queryKey: trpc.mailSettings.preferences.queryKey(),
				});
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const value = preferences.data?.effective;
	const disabled = !value || save.isPending || preferences.isError;
	function update(
		key: "aggregateMail" | "showMailSummary" | "showMailAttachments",
		next: boolean,
	) {
		if (!preferences.data) return;
		save.mutate({
			expectedVersion: preferences.data.version,
			settings: { [key]: next },
		});
	}
	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					size="icon-sm"
					variant="ghost"
					aria-label={localizeUiText(language, "显示设置", "Display settings")}
				>
					<Settings />
				</Button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-64 space-y-4 text-sm">
				<label
					className="flex items-center justify-between gap-3"
					htmlFor={`${id}-aggregate`}
				>
					{localizeUiText(language, "往来邮件聚合", "Group conversations")}
					<Switch
						id={`${id}-aggregate`}
						checked={value?.aggregateMail ?? true}
						disabled={disabled}
						onCheckedChange={(next) => update("aggregateMail", next)}
					/>
				</label>
				<div className="border-t pt-3 text-muted-foreground">
					{localizeUiText(language, "列表展示内容", "List content")}
				</div>
				<label className="flex items-center gap-2" htmlFor={`${id}-summary`}>
					<Checkbox
						id={`${id}-summary`}
						checked={value?.showMailSummary ?? true}
						disabled={disabled}
						onCheckedChange={(next) => update("showMailSummary", next === true)}
					/>
					{localizeUiText(language, "邮件摘要", "Message preview")}
				</label>
				<label
					className="flex items-center gap-2"
					htmlFor={`${id}-attachments`}
				>
					<Checkbox
						id={`${id}-attachments`}
						checked={value?.showMailAttachments ?? false}
						disabled={disabled}
						onCheckedChange={(next) =>
							update("showMailAttachments", next === true)
						}
					/>
					{localizeUiText(language, "附件", "Attachments")}
				</label>
				<Link href={settingsUrl} className="block border-t pt-3 text-primary">
					{localizeUiText(language, "更多邮箱设置", "More mail settings")}
				</Link>
				{preferences.isError ? (
					<p role="alert">{preferences.error.message}</p>
				) : null}
			</PopoverContent>
		</Popover>
	);
}
