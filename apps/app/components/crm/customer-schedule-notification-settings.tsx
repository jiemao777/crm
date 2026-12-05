"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { DesktopNotificationPermission } from "@/app/(app)/[slug]/settings/mail/desktop-notification-permission";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

export function CustomerScheduleNotificationSettings() {
	const id = useId();
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const cache = useQueryClient();
	const busy = useRef(false);
	const [error, setError] = useState("");
	const query = useQuery({
		...trpc.companies.scheduleNotificationPreferences.queryOptions(),
		staleTime: 0,
		refetchInterval: 15000,
		retry: false,
	});
	const save = useMutation(
		trpc.companies.saveScheduleNotificationPreferences.mutationOptions(),
	);
	async function change(desktopEnabled: boolean) {
		if (busy.current || !query.data || query.isError) return;
		busy.current = true;
		setError("");
		try {
			await save.mutateAsync({ desktopEnabled, version: query.data.version });
			await cache.invalidateQueries({
				queryKey: trpc.companies.scheduleNotificationPreferences.queryKey(),
			});
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			await query.refetch();
		} finally {
			busy.current = false;
		}
	}
	return (
		<>
			<Field orientation="horizontal">
				<Checkbox
					id={id}
					checked={!query.isError && (query.data?.desktopEnabled ?? false)}
					disabled={
						query.isPending ||
						query.isError ||
						query.isFetching ||
						save.isPending
					}
					onCheckedChange={(value) => void change(value === true)}
				/>
				<FieldLabel htmlFor={id}>
					{zh ? "日程桌面通知" : "Schedule desktop notifications"}
				</FieldLabel>
			</Field>
			<FieldDescription>
				{zh
					? "通知偏好仅应用于本人。浏览器授权与偏好设置分别管理。"
					: "This preference applies to you. Browser permission is managed separately."}
			</FieldDescription>
			{query.isError && (
				<>
					<p role="alert">{query.error.message}</p>
					<Button
						variant="outline"
						disabled={query.isFetching}
						onClick={() => void query.refetch()}
					>
						{zh ? "重新读取通知设置" : "Reload notification settings"}
					</Button>
				</>
			)}
			{error && <p role="alert">{error}</p>}
			<DesktopNotificationPermission />
		</>
	);
}
