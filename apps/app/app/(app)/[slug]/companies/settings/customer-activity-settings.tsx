"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldLabel,
} from "@crm/ui/components/field";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { Switch } from "@crm/ui/components/switch";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerActivitySettings() {
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const permission = access.permission;
	const privileged =
		!!permission && ["owner", "admin"].includes(permission.systemRole);
	const read =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "read").includes("all")));
	const manage =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)));
	if (access.pending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取权限…")
					: "Loading permissions…"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{access.reason ||
						(zh
							? localizeUiText(language, "没有客户动态设置读取权限")
							: "You cannot read customer activity settings.")}
				</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	return <ActivitySettings key={JSON.stringify(permission)} manage={manage} />;
}

function ActivitySettings({ manage }: { manage: boolean }) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const client = useQueryClient();
	const cache = useCrmCache();
	const id = useId();
	const query = useQuery(trpc.customerSettings.activitySettings.queryOptions());
	const save = useMutation(
		trpc.customerSettings.saveActivitySettings.mutationOptions(),
	);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	if (query.isPending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取动态设置…")
					: "Loading activity settings…"}
			</p>
		);
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					variant="outline"
					disabled={query.isFetching}
					onClick={() => void query.refetch()}
				>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	const settings = query.data;
	const change = async (nonFollowerMail: boolean) => {
		if (!manage || lock.current) return;
		lock.current = true;
		setError(null);
		try {
			const result = await save.mutateAsync({
				version: settings.version,
				nonFollowerMail,
			});
			client.setQueryData(
				trpc.customerSettings.activitySettings.queryKey(),
				result,
			);
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.activitySettings.pathKey(),
			});
			await Promise.all([
				cache.activity(),
				client.invalidateQueries({
					queryKey: trpc.customerPool.mail.pathKey(),
				}),
				client.invalidateQueries({
					queryKey: trpc.customerPool.list.pathKey(),
				}),
			]);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.activitySettings.pathKey(),
			});
		} finally {
			lock.current = false;
		}
	};
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar>
				<h2>
					{zh ? localizeUiText(language, "动态设置") : "Activity settings"}
				</h2>
			</SettingsActionBar>
			{error && (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			)}
			<Field orientation="horizontal">
				<Switch
					id={id}
					checked={settings.nonFollowerMail}
					disabled={!manage || save.isPending}
					onCheckedChange={(checked) => void change(checked)}
				/>
				<FieldContent>
					<FieldLabel htmlFor={id}>
						{zh
							? localizeUiText(
									language,
									"将非客户跟进人与客户联系人的往来邮件生成客户动态",
								)
							: "Include mail between non-followers and customer contacts in customer activity"}
					</FieldLabel>
					<FieldDescription>
						{zh
							? localizeUiText(
									language,
									"关闭时，私海客户动态仅显示客户跟进人与客户联系人的往来邮件，公海客户不显示邮件动态。开启时，私海客户动态显示全部往来邮件，公海客户显示您本人可读取的往来邮件。邮件读取权限不变：只能看到自己有权读取的邮件。",
								)
							: "When off, private customer activity shows only mail held by the customer's followers, and public pool customers show no mail activity. When on, private customer activity shows all mail and public pool customers show the mail you can read. Mail permissions are unchanged: you only see mail you are allowed to read."}
					</FieldDescription>
				</FieldContent>
			</Field>
		</section>
	);
}
