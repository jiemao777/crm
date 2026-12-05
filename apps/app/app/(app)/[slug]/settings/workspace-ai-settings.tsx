"use client";

import {
	Card,
	CardAction,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Switch } from "@crm/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

export function WorkspaceAiSettings() {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const client = useQueryClient();
	const title = useId();
	const description = useId();
	const options = trpc.settings.aiStatus.queryOptions();
	const status = useQuery(options);
	const save = useMutation(
		trpc.settings.setWorkspaceAi.mutationOptions({
			onSuccess(value) {
				client.setQueryData(options.queryKey, value);
				void client.invalidateQueries({
					queryKey: trpc.google.mailRuntime.queryKey(),
				});
				toast.success(t(value.enabled ? "settings.aiOn" : "settings.aiOff"));
			},
			onError(error) {
				toast.error(error.message);
				void client.invalidateQueries({ queryKey: options.queryKey });
			},
		}),
	);
	const enabled = status.data?.enabled;

	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle id={title}>{t("settings.workspaceAi")}</CardTitle>
				<CardDescription id={description}>
					{t("settings.workspaceAiDescription")}
					{enabled === undefined
						? null
						: ` ${t(enabled ? "settings.aiOn" : "settings.aiOff")}`}
					{status.data?.canManage === false
						? ` ${t("settings.aiAdminOnly")}`
						: null}
					{status.isError ? (
						<span role="alert"> {status.error.message}</span>
					) : null}
				</CardDescription>
				<CardAction>
					<Switch
						aria-labelledby={title}
						aria-describedby={description}
						aria-busy={status.isPending || save.isPending}
						checked={enabled === true}
						disabled={status.data?.canManage !== true || save.isPending}
						onCheckedChange={(next) => save.mutate({ enabled: next })}
					/>
				</CardAction>
			</CardHeader>
		</Card>
	);
}
