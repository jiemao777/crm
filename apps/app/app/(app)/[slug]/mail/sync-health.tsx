"use client";

import { Alert, AlertDescription, AlertTitle } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { useQuery } from "@tanstack/react-query";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { mailSyncHealth } from "@/lib/mail-sync-health";
import { useTRPC } from "@/lib/trpc/client";

export function SyncHealth({
	onRetry,
	pending,
	open,
	onOpenChange,
	hideTrigger = false,
}: {
	onRetry: () => void;
	pending: boolean;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
	hideTrigger?: boolean;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const accounts = useQuery({
		...trpc.mailAccounts.list.queryOptions(),
		refetchInterval: 30_000,
		retry: false,
	});
	const runtime = useQuery({
		...trpc.google.mailRuntime.queryOptions(),
		refetchInterval: 30_000,
		retry: false,
	});
	const health = mailSyncHealth(accounts.data?.items ?? [], runtime.data);
	const rows = (accounts.data?.items ?? []).filter(
		(row) => row.owned || row.canRead,
	);
	const failed =
		health.failed.length > 0 || accounts.isError || runtime.isError;
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			{!hideTrigger ? (
				<DialogTrigger asChild>
					<Button size="sm" variant="outline">
						{t(failed ? "mail.syncAttention" : "mail.syncStatus")}
					</Button>
				</DialogTrigger>
			) : null}
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{t("mail.syncStatus")}</DialogTitle>
					<DialogDescription>{t("mail.syncHelp")}</DialogDescription>
				</DialogHeader>
				{accounts.isError || runtime.isError ? (
					<Alert variant="destructive">
						<AlertTitle>{t("mail.syncAttention")}</AlertTitle>
						<AlertDescription>
							{accounts.error?.message ?? runtime.error?.message}
						</AlertDescription>
					</Alert>
				) : null}
				{rows.map((row) => (
					<Alert
						key={row.id}
						variant={
							health.failed.some((item) => item.id === row.id)
								? "destructive"
								: "default"
						}
					>
						<AlertTitle>
							{row.email} ·{" "}
							{row.enabled
								? t(`mail.sync.${row.status}` as TranslationKey)
								: t("mail.syncDisconnected")}
						</AlertTitle>
						<AlertDescription>
							<p>
								{t("mail.syncLastSuccess")}:{" "}
								{row.lastSyncedAt
									? new Date(row.lastSyncedAt).toLocaleString()
									: t("mail.syncNever")}
							</p>
							{row.lastError ? <p>{row.lastError}</p> : null}
							{row.retryAfter ? (
								<p>
									{t("mail.syncRetryAfter")}:{" "}
									{new Date(row.retryAfter).toLocaleString()}
								</p>
							) : null}
						</AlertDescription>
					</Alert>
				))}
				<Button
					onClick={onRetry}
					disabled={
						pending ||
						accounts.isError ||
						!health.active.some(
							(row) => row.owned && row.status !== "NEEDS_RECONNECT",
						)
					}
				>
					{t("mail.refresh")}
				</Button>
			</DialogContent>
		</Dialog>
	);
}
