"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { mailSettingsQueryKey } from "./mail-settings-state";

type Preference = {
	enabled: boolean;
	subject: string;
	body: string;
	version: number | null;
};

export function MailAutoReply({
	viewerId,
	accountId,
	canSend,
	canWrite,
	isCurrent,
}: {
	viewerId: string;
	accountId: string;
	canSend: boolean;
	canWrite: boolean;
	isCurrent: () => boolean;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [revision, setRevision] = useState(0);
	const query = trpc.mailSettings.autoReply.queryOptions({
		mailboxAccountId: accountId,
	});
	const preference = useQuery({
		...query,
		queryKey: mailSettingsQueryKey(query.queryKey, viewerId),
		retry: false,
		staleTime: 0,
		refetchOnMount: "always",
		refetchOnWindowFocus: false,
	});
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? localizeUiText(language, "外出回复") : "Out of office"}
				</CardTitle>
				<CardDescription>
					{zh
						? localizeUiText(
								language,
								"同一邮箱对同一地址四天内最多回复一次。自动邮件不会触发回复。",
							)
						: "Each mailbox replies to an address at most once in four days. Automatic mail does not trigger replies."}
				</CardDescription>
			</CardHeader>
			<CardContent>
				{preference.isError ? (
					<Alert variant="destructive">
						<AlertDescription>
							{zh
								? localizeUiText(language, "无法读取外出回复设置。")
								: "Could not read automatic reply settings."}
						</AlertDescription>
					</Alert>
				) : null}
				{preference.data && preference.isFetchedAfterMount ? (
					<AutoReplyForm
						key={`${accountId}:${revision}`}
						accountId={accountId}
						initial={preference.data}
						canSend={canSend}
						canWrite={canWrite && !preference.isFetching && !preference.isError}
						isCurrent={isCurrent}
					/>
				) : (
					<p>{zh ? localizeUiText(language, "正在读取…") : "Loading…"}</p>
				)}
				<Button
					variant="outline"
					disabled={preference.isFetching}
					onClick={async () => {
						const result = await preference.refetch();
						if (result.isSuccess) setRevision((value) => value + 1);
					}}
				>
					{zh
						? localizeUiText(language, "重新读取（替换未保存内容）")
						: "Reload (replace unsaved changes)"}
				</Button>
			</CardContent>
		</Card>
	);
}

function AutoReplyForm({
	accountId,
	initial,
	canSend,
	canWrite,
	isCurrent,
}: {
	accountId: string;
	initial: Preference;
	canSend: boolean;
	canWrite: boolean;
	isCurrent: () => boolean;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [draft, setDraft] = useState(initial);
	const [saved, setSaved] = useState(false);
	const mutation = useMutation({
		...trpc.mailSettings.saveAutoReply.mutationOptions(),
		onSuccess: (result) => {
			if (!isCurrent()) return;
			setDraft(result);
			setSaved(true);
		},
	});
	const disabled = !canWrite || mutation.isPending;
	return (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor={`${id}-enabled`}>
					<Checkbox
						id={`${id}-enabled`}
						checked={draft.enabled}
						disabled={disabled || (!canSend && !draft.enabled)}
						onCheckedChange={(value) => {
							setDraft({ ...draft, enabled: value === true });
							setSaved(false);
						}}
					/>
					{zh
						? localizeUiText(language, "启用外出回复")
						: "Enable automatic replies"}
				</FieldLabel>
			</Field>
			{!canSend ? (
				<p>
					{zh
						? localizeUiText(
								language,
								"此邮箱目前不能发送邮件，可以关闭外出回复。",
							)
						: "This mailbox cannot currently send. You can disable automatic replies."}
				</p>
			) : null}
			<Field orientation="setting">
				<FieldLabel htmlFor={`${id}-subject`}>
					{zh ? localizeUiText(language, "主题") : "Subject"}
				</FieldLabel>
				<Input
					id={`${id}-subject`}
					maxLength={255}
					value={draft.subject}
					disabled={disabled}
					onChange={(event) => {
						setDraft({ ...draft, subject: event.target.value });
						setSaved(false);
					}}
				/>
			</Field>
			<Field orientation="setting">
				<FieldLabel htmlFor={`${id}-body`}>
					{zh ? localizeUiText(language, "回复内容") : "Reply text"}
				</FieldLabel>
				<Textarea
					id={`${id}-body`}
					maxLength={10000}
					value={draft.body}
					disabled={disabled}
					onChange={(event) => {
						setDraft({ ...draft, body: event.target.value });
						setSaved(false);
					}}
				/>
			</Field>
			{mutation.isError ? (
				<Alert variant="destructive">
					<AlertDescription>{mutation.error.message}</AlertDescription>
				</Alert>
			) : null}
			{saved ? (
				<p role="status">
					{zh
						? localizeUiText(language, "外出回复设置已保存")
						: "Automatic reply settings saved"}
				</p>
			) : null}
			<Button
				disabled={
					disabled ||
					(draft.enabled &&
						(!canSend || !draft.subject.trim() || !draft.body.trim()))
				}
				onClick={() => {
					if (!isCurrent()) return;
					setSaved(false);
					mutation.mutate({
						mailboxAccountId: accountId,
						expectedVersion: draft.version,
						enabled: draft.enabled,
						subject: draft.subject,
						body: draft.body,
					});
				}}
			>
				{mutation.isPending
					? zh
						? localizeUiText(language, "正在保存…")
						: "Saving…"
					: zh
						? localizeUiText(language, "保存外出回复")
						: "Save automatic reply"}
			</Button>
		</FieldGroup>
	);
}
