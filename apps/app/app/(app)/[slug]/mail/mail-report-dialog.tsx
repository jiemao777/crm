"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import {
	MailOrganizationHint,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText, type UiText } from "@/lib/ui-text";

export function MailReportDialog({
	senders,
	count,
	pending,
	onOpenChange,
	onConfirm,
}: {
	senders: string[];
	count: number;
	pending: boolean;
	onOpenChange: (open: boolean) => void;
	onConfirm: (blockSender: boolean) => Promise<void>;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const id = useId();
	const [block, setBlock] = useState(true);
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!pending) onOpenChange(open);
			}}
		>
			<DialogContent scrollable>
				<DialogHeader>
					<DialogTitle>{txt("举报垃圾邮件", "Report spam")}</DialogTitle>
					<DialogDescription>
						{txt(
							{
								parts: ["将 ", " 封收到的邮件移入你的 CRM 回收站并关闭通知。"],
								values: [count],
							},
							`Move ${count} received messages to your CRM trash and mute notifications.`,
						)}
					</DialogDescription>
				</DialogHeader>
				<MailOrganizationStack>
					<MailOrganizationHint>
						{txt(
							"原邮箱中的邮件与其他成员的视图会保留。",
							"Provider messages and other members' views are preserved.",
						)}
					</MailOrganizationHint>
					<Field orientation="horizontal">
						<Checkbox
							id={id}
							checked={block}
							disabled={pending}
							onCheckedChange={(value) => setBlock(value === true)}
						/>
						<FieldLabel htmlFor={id}>
							{txt(
								"同时将以下发件人加入我的所有邮箱的黑名单",
								"Block these senders across my mailboxes",
							)}
						</FieldLabel>
					</Field>
					{senders.map((sender) => (
						<p key={sender}>{sender}</p>
					))}
				</MailOrganizationStack>
				<DialogFooter>
					<Button
						variant="outline"
						disabled={pending}
						onClick={() => onOpenChange(false)}
					>
						{txt("取消", "Cancel")}
					</Button>
					<Button
						variant="destructive"
						disabled={pending}
						onClick={() => void onConfirm(block)}
					>
						{pending
							? txt("处理中…", "Reporting…")
							: txt("确认举报", "Confirm report")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
