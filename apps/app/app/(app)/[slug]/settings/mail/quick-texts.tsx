"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { MailSettingSelect } from "@crm/ui/components/mail-setting-select";
import {
	MailSettingsActions,
	MailSettingsEntry,
	MailSettingsList,
} from "@crm/ui/components/mail-settings-layout";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { mailErrorMessage } from "@/lib/mail-error-message";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import {
	mailSettingsAccessDenied,
	mailSettingsQueryKey,
} from "./mail-settings-state";

type Account = { id: string; email: string; label: string };
type QuickText = {
	id: string;
	name: string;
	content: string;
	mailboxAccountId: string | null;
	version: number;
};

export function QuickTexts({
	accounts,
	viewerId,
	canWrite = true,
	isCurrent = () => true,
	onAccessDenied,
}: {
	accounts: Account[];
	viewerId?: string;
	canWrite?: boolean;
	isCurrent?: () => boolean;
	onAccessDenied?: () => void;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const searchId = useId();
	const [q, setQ] = useState("");
	const [editing, setEditing] = useState<QuickText | "new" | null>(null);
	const [accessDenied, setAccessDenied] = useState(false);
	const textQuery = trpc.mailSettings.quickTexts.queryOptions({ q });
	const texts = useQuery({
		...textQuery,
		queryKey: viewerId
			? mailSettingsQueryKey(textQuery.queryKey, viewerId)
			: textQuery.queryKey,
		staleTime: 0,
		retry: false,
		refetchOnMount: "always",
	});
	const currentTexts =
		!accessDenied && !texts.isError && texts.isFetchedAfterMount
			? texts.data
			: undefined;
	const writable = !!currentTexts && canWrite && !texts.isFetching;
	const currentAction = useRef(writable);
	currentAction.current = writable;
	function allowed() {
		return currentAction.current && isCurrent();
	}
	function failed(error: unknown) {
		if (mailSettingsAccessDenied(error)) {
			setAccessDenied(true);
			onAccessDenied?.();
		}
		toast.error(
			mailErrorMessage(error, language, txt("操作失败", "Operation failed")),
		);
	}
	const currentEditing =
		currentTexts && editing
			? editing === "new"
				? "new"
				: currentTexts?.find(
						(text) =>
							text.id === editing.id && text.version === editing.version,
					)
			: null;
	const remove = useMutation(
		trpc.mailSettings.removeQuickText.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries({
					queryKey: trpc.mailSettings.quickTexts.queryKey(),
				}),
			onError: failed,
		}),
	);
	return (
		<Card>
			<CardHeader>
				<CardTitle>{txt("快速文本", "Quick texts")}</CardTitle>
				<CardDescription className="block">
					{txt(
						"保存常用文字，在写信时插入。快速文本仅你可见，可限定在某个邮箱使用。",
						"Save frequently used text to insert while composing. Quick texts are private and can be limited to one mailbox.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<FieldGroup>
					<MailSettingsActions>
						<Button
							type="button"
							disabled={!writable}
							onClick={() => {
								if (allowed()) setEditing("new");
							}}
						>
							{txt("新增快速文本", "New quick text")}
						</Button>
					</MailSettingsActions>
					<Field orientation="setting">
						<FieldLabel htmlFor={searchId}>
							{txt("搜索快速文本", "Search quick texts")}
						</FieldLabel>
						<Input
							id={searchId}
							value={q}
							maxLength={120}
							disabled={accessDenied || texts.isError}
							onChange={(event) => setQ(event.target.value)}
						/>
					</Field>
					{texts.isError || accessDenied ? (
						<Alert variant="destructive">
							<AlertDescription>
								{txt(
									"无法读取当前快速文本，请刷新邮件设置。",
									"Current quick texts are unavailable. Refresh mail settings.",
								)}
							</AlertDescription>
						</Alert>
					) : !currentTexts ? (
						<p>{txt("正在加载…", "Loading…")}</p>
					) : !currentTexts.length ? (
						<p>{txt("没有匹配的快速文本。", "No matching quick texts.")}</p>
					) : (
						<MailSettingsList>
							{currentTexts.map((text) => (
								<MailSettingsEntry
									key={text.id}
									title={`${text.name} · ${text.mailboxAccountId ? (accounts.find((account) => account.id === text.mailboxAccountId)?.email ?? txt("已移除的邮箱", "Removed mailbox")) : txt("所有邮箱", "All mailboxes")}`}
									description={
										text.content.length > 180
											? `${text.content.slice(0, 180)}…`
											: text.content
									}
									actions={
										<>
											<Button
												type="button"
												variant="outline"
												size="sm"
												disabled={!writable}
												onClick={() => {
													if (allowed()) setEditing(text);
												}}
											>
												{txt("编辑", "Edit")}
											</Button>
											<AlertDialog key={writable ? "writable" : "readonly"}>
												<AlertDialogTrigger asChild>
													<Button
														type="button"
														variant="outline"
														size="sm"
														disabled={remove.isPending || !writable}
													>
														{txt("删除", "Delete")}
													</Button>
												</AlertDialogTrigger>
												<AlertDialogContent>
													<AlertDialogHeader>
														<AlertDialogTitle>
															{txt("删除快速文本？", "Delete this quick text?")}
														</AlertDialogTitle>
														<AlertDialogDescription>
															{txt(
																"删除后无法再插入此快速文本。已写入草稿的文字会保留。",
																"This quick text will no longer be available to insert. Text already inserted in drafts is preserved.",
															)}
														</AlertDialogDescription>
													</AlertDialogHeader>
													<AlertDialogFooter>
														<AlertDialogCancel>
															{txt("取消", "Cancel")}
														</AlertDialogCancel>
														<AlertDialogAction
															disabled={!writable}
															onClick={() => {
																if (!allowed()) return;
																remove.mutate({
																	id: text.id,
																	expectedVersion: text.version,
																});
															}}
														>
															{txt("删除", "Delete")}
														</AlertDialogAction>
													</AlertDialogFooter>
												</AlertDialogContent>
											</AlertDialog>
										</>
									}
								/>
							))}
						</MailSettingsList>
					)}
					<Dialog
						open={!!currentEditing}
						onOpenChange={(open) => {
							if (!open) setEditing(null);
						}}
					>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>
									{currentEditing === "new"
										? txt("新增快速文本", "New quick text")
										: txt("编辑快速文本", "Edit quick text")}
								</DialogTitle>
							</DialogHeader>
							{currentEditing ? (
								<QuickTextForm
									key={
										currentEditing === "new"
											? "new"
											: `${currentEditing.id}:${currentEditing.version}`
									}
									existing={currentEditing === "new" ? null : currentEditing}
									accounts={accounts}
									disabled={!writable}
									isCurrent={allowed}
									onError={failed}
									onClose={() => setEditing(null)}
								/>
							) : null}
						</DialogContent>
					</Dialog>
				</FieldGroup>
			</CardContent>
		</Card>
	);
}

function QuickTextForm({
	existing,
	accounts,
	onClose,
	isCurrent,
	onError,
	disabled,
}: {
	existing: QuickText | null;
	accounts: Account[];
	onClose: () => void;
	isCurrent: () => boolean;
	onError: (error: unknown) => void;
	disabled: boolean;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const nameId = useId();
	const contentId = useId();
	const [name, setName] = useState(existing?.name ?? "");
	const [content, setContent] = useState(existing?.content ?? "");
	const [mailboxAccountId, setAccountId] = useState(
		existing?.mailboxAccountId ?? null,
	);
	const save = useMutation(
		trpc.mailSettings.saveQuickText.mutationOptions({
			onSuccess: async () => {
				if (!isCurrent()) return;
				await queryClient.invalidateQueries({
					queryKey: trpc.mailSettings.quickTexts.queryKey(),
				});
				onClose();
			},
			onError,
		}),
	);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (
					!isCurrent() ||
					disabled ||
					save.isPending ||
					!name.trim() ||
					!content.trim() ||
					(mailboxAccountId &&
						!accounts.some((account) => account.id === mailboxAccountId))
				)
					return;
				save.mutate({
					id: existing?.id,
					expectedVersion: existing?.version ?? null,
					mailboxAccountId,
					name,
					content,
				});
			}}
		>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={nameId}>{txt("名称", "Name")}</FieldLabel>
					<Input
						id={nameId}
						value={name}
						maxLength={120}
						required
						autoFocus
						disabled={save.isPending || disabled}
						onChange={(event) => setName(event.target.value)}
					/>
				</Field>
				<MailSettingSelect
					label={txt("可用邮箱", "Available mailbox")}
					value={mailboxAccountId ?? "__all__"}
					disabled={save.isPending || disabled}
					onChange={(value) => setAccountId(value === "__all__" ? null : value)}
					choices={[
						{ value: "__all__", label: txt("所有邮箱", "All mailboxes") },
						...accounts.map((account) => ({
							value: account.id,
							label: account.label || account.email,
						})),
					]}
				/>
				<Field>
					<FieldLabel htmlFor={contentId}>
						{txt("文本内容", "Text content")}
					</FieldLabel>
					<Textarea
						id={contentId}
						value={content}
						maxLength={20000}
						rows={8}
						required
						disabled={save.isPending || disabled}
						onChange={(event) => setContent(event.target.value)}
					/>
				</Field>
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={save.isPending}
						onClick={onClose}
					>
						{txt("取消", "Cancel")}
					</Button>
					<Button
						type="submit"
						disabled={
							save.isPending || disabled || !name.trim() || !content.trim()
						}
					>
						{save.isPending ? txt("正在保存…", "Saving…") : txt("保存", "Save")}
					</Button>
				</DialogFooter>
			</FieldGroup>
		</form>
	);
}
