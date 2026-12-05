"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	MailSettingsEntry,
	MailSettingsList,
} from "@crm/ui/components/mail-settings-layout";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { mailErrorMessage } from "@/lib/mail-error-message";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";

export function QuickTextPicker({
	mailboxAccountId,
	disabled = false,
	onInsert,
}: {
	mailboxAccountId?: string;
	disabled?: boolean;
	onInsert: (text: string) => void | Promise<void>;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const id = useId();
	const searchRef = useRef<HTMLInputElement>(null);
	const [open, setOpen] = useState(false);
	const [q, setQ] = useState("");
	const [inserting, setInserting] = useState(false);
	const texts = useQuery(
		trpc.mailSettings.quickTexts.queryOptions(
			{ mailboxAccountId, q, globalOnly: !mailboxAccountId },
			{ enabled: open },
		),
	);
	async function insert(textId: string) {
		if (disabled || inserting) return;
		setInserting(true);
		try {
			const text = await queryClient.fetchQuery(
				trpc.mailSettings.quickText.queryOptions(
					{ id: textId, mailboxAccountId },
					{ staleTime: 0 },
				),
			);
			if (!mailboxAccountId && text.mailboxAccountId)
				throw new Error(
					txt(
						"快速文本的邮箱范围已变更，请重新选择。",
						"The quick text mailbox scope changed. Select it again.",
					),
				);
			await onInsert(text.content);
			setOpen(false);
		} catch (error) {
			toast.error(
				mailErrorMessage(
					error,
					language,
					txt("插入失败", "Could not insert quick text"),
				),
			);
		} finally {
			setInserting(false);
		}
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next && document.activeElement instanceof HTMLElement)
					document.activeElement.blur();
				setOpen(next);
			}}
		>
			<DialogTrigger asChild>
				<Button type="button" variant="outline" size="sm" disabled={disabled}>
					{txt("快速文本", "Quick text")}
				</Button>
			</DialogTrigger>
			<DialogContent
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					searchRef.current?.focus();
				}}
			>
				<DialogHeader>
					<DialogTitle>{txt("插入快速文本", "Insert quick text")}</DialogTitle>
				</DialogHeader>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor={id}>{txt("搜索", "Search")}</FieldLabel>
						<Input
							ref={searchRef}
							id={id}
							value={q}
							maxLength={120}
							disabled={inserting}
							onChange={(event) => setQ(event.target.value)}
						/>
					</Field>
					{texts.isError ? (
						<Alert variant="destructive">
							<AlertDescription>
								{mailErrorMessage(texts.error, language)}
							</AlertDescription>
						</Alert>
					) : !texts.data ? (
						<p>{txt("正在加载…", "Loading…")}</p>
					) : !texts.data.length ? (
						<p>
							{txt(
								"没有快速文本，请先到邮件设置添加。",
								"No quick texts. Add one in Mail settings first.",
							)}
						</p>
					) : (
						<MailSettingsList>
							{texts.data.map((text) => (
								<MailSettingsEntry
									key={text.id}
									title={text.name}
									description={
										text.content.length > 180
											? `${text.content.slice(0, 180)}…`
											: text.content
									}
									actions={
										<Button
											type="button"
											size="sm"
											disabled={disabled || inserting}
											onClick={() => void insert(text.id)}
										>
											{txt("插入", "Insert")}
										</Button>
									}
								/>
							))}
						</MailSettingsList>
					)}
				</FieldGroup>
			</DialogContent>
		</Dialog>
	);
}
