"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Skeleton } from "@crm/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { useMailDateTime } from "@/lib/use-mail-date-time";

export function GmailSentBackfill({
	accountId,
	email,
	disabled,
}: {
	accountId: string;
	email: string;
	disabled: boolean;
}) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const { language } = useLanguage();
	const formatDateTime = useMailDateTime();
	const text = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const id = useId();
	const [open, setOpen] = useState(false);
	const [after, setAfter] = useState("");
	const [before, setBefore] = useState("");
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const state = useQuery({
		...trpc.google.gmailSentBackfillState.queryOptions({
			mailboxAccountId: accountId,
		}),
		enabled: open && !disabled,
		refetchInterval: (query) => (query.state.data?.pending ? 2000 : false),
	});
	const refreshed = async (result: {
		status: string;
		messagesWritten: number;
	}) => {
		setError(
			result.status === "synced"
				? null
				: text(
						"本批尚未完成，请查看同步状态后继续。",
						"This batch did not finish. Check the status before continuing.",
					),
		);
		setNotice(
			result.status === "synced"
				? text(
						{
							parts: ["本批新增 ", " 封邮件。"],
							values: [result.messagesWritten],
						},
						`${result.messagesWritten} messages added in this batch.`,
					)
				: null,
		);
		await Promise.all([
			cache.invalidateQueries(
				trpc.google.gmailSentBackfillState.queryFilter({
					mailboxAccountId: accountId,
				}),
			),
			cache.invalidateQueries(trpc.mailAccounts.list.queryFilter()),
		]);
	};
	const start = useMutation(
		trpc.google.backfillGmailSent.mutationOptions({
			onSuccess: refreshed,
			onError: (failure) => setError(failure.message),
		}),
	);
	const resume = useMutation(
		trpc.google.continueGmailSentBackfill.mutationOptions({
			onSuccess: refreshed,
			onError: (failure) => setError(failure.message),
		}),
	);
	const working = start.isPending || resume.isPending;
	const unavailable =
		disabled ||
		working ||
		state.isFetching ||
		state.isError ||
		!state.data?.connected;
	const validRange =
		/^\d{4}-\d{2}-\d{2}$/.test(after) &&
		/^\d{4}-\d{2}-\d{2}$/.test(before) &&
		after <= before;
	return (
		<Dialog
			open={open}
			onOpenChange={(value) => {
				if (!working) {
					setOpen(value);
					setNotice(null);
					setError(null);
				}
			}}
		>
			<DialogTrigger asChild>
				<Button size="sm" variant="outline" disabled={disabled}>
					{text("回填历史已发送", "Import sent history")}
				</Button>
			</DialogTrigger>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						{text("回填历史已发送邮件", "Import historical sent mail")}
					</DialogTitle>
					<DialogDescription>
						{email} ·{" "}
						{text(
							"仅导入本人邮箱已发送邮件，不触发自动回复或客户建档。",
							"Imports your sent mail without automatic replies or customer creation.",
						)}
					</DialogDescription>
				</DialogHeader>
				{disabled ? (
					<Alert>
						<AlertDescription>
							{text("当前无法操作此邮箱。", "This mailbox is unavailable.")}
						</AlertDescription>
					</Alert>
				) : state.isError ? (
					<Alert variant="destructive">
						<AlertDescription>{state.error.message}</AlertDescription>
					</Alert>
				) : !state.data ? (
					<Skeleton />
				) : (
					<FieldGroup>
						{state.data.pending ? (
							<Alert>
								<AlertDescription>
									{text(
										"回填尚未完成，可以继续处理下一批。",
										"Import is pending. Continue with the next batch.",
									)}{" "}
									{state.data.after && formatDateTime(state.data.after)} —{" "}
									{state.data.before && formatDateTime(state.data.before)}
								</AlertDescription>
							</Alert>
						) : (
							<>
								<Field>
									<FieldLabel htmlFor={`${id}-after`}>
										{text("开始日期", "Start date")}
									</FieldLabel>
									<Input
										id={`${id}-after`}
										type="date"
										value={after}
										disabled={unavailable}
										onChange={(event) => setAfter(event.target.value)}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor={`${id}-before`}>
										{text("结束日期（含当天）", "End date (inclusive)")}
									</FieldLabel>
									<Input
										id={`${id}-before`}
										type="date"
										value={before}
										disabled={unavailable}
										onChange={(event) => setBefore(event.target.value)}
									/>
								</Field>
							</>
						)}
						{!state.data.connected ? (
							<Alert>
								<AlertDescription>
									{text(
										"请启用并重新授权此Gmail邮箱后继续。",
										"Enable and reconnect this Gmail account to continue.",
									)}
								</AlertDescription>
							</Alert>
						) : null}
						{state.data.error ? (
							<Alert variant="destructive">
								<AlertDescription>{state.data.error}</AlertDescription>
							</Alert>
						) : null}
						{notice ? (
							<Alert>
								<AlertDescription>
									{notice}
									{!state.data.pending && state.data.status === "IDLE"
										? text(" 当前回填已完成。", " Import complete.")
										: ""}
								</AlertDescription>
							</Alert>
						) : null}
						{error ? (
							<Alert variant="destructive">
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						) : null}
					</FieldGroup>
				)}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={working}
						onClick={() => setOpen(false)}
					>
						{text("关闭", "Close")}
					</Button>
					{!disabled &&
						(state.data?.pending ? (
							<Button
								disabled={unavailable}
								onClick={() => resume.mutate({ mailboxAccountId: accountId })}
							>
								{working
									? text("正在处理…", "Processing…")
									: text("继续回填", "Continue import")}
							</Button>
						) : (
							<Button
								disabled={unavailable || !validRange}
								onClick={() => {
									const first = new Date(`${after}T00:00:00`);
									const last = new Date(`${before}T00:00:00`);
									last.setDate(last.getDate() + 1);
									setError(null);
									setNotice(null);
									start.mutate({
										mailboxAccountId: accountId,
										after: first,
										before: last,
									});
								}}
							>
								{working
									? text("正在处理…", "Processing…")
									: text("开始回填", "Start import")}
							</Button>
						))}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
