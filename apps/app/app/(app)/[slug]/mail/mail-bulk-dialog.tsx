"use client";

import {
	personalizeMailDocument,
	replaceMailVariables,
} from "@crm/db/mail-bulk";
import { type MailDocument, mailDocumentText } from "@crm/db/mail-content";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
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
import {
	MailOrganizationHint,
	MailOrganizationRow,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { parseRecipientInput } from "@/lib/mail-recipients";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";

type Recipient = { email: string; name: string; company: string };
export type BulkDraftSnapshot = {
	draftId: string;
	contentVersion: string;
	attachmentIds: string[];
	expectedSender: string;
	subject: string;
	body: string;
	editorDocument?: MailDocument;
};

function recipientsFromLines(value: string): Recipient[] {
	const lines = value
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter(Boolean);
	if (!lines.length || lines.length > 500)
		throw new Error("请输入 1–500 位收件人 / Enter 1–500 recipients.");
	const seen = new Set<string>();
	return lines.map((line, index) => {
		const columns = line.split("|").map((column) => column.trim());
		const parsed = parseRecipientInput(columns[0] ?? "");
		const address = parsed.addresses[0];
		if (
			columns.length > 3 ||
			parsed.invalid.length ||
			parsed.addresses.length !== 1 ||
			!address ||
			(columns[1]?.length ?? 0) > 200 ||
			(columns[2]?.length ?? 0) > 200
		)
			throw new Error(
				`第 ${index + 1} 行格式有误 / Invalid recipient row ${index + 1}.`,
			);
		const email = address.email.toLowerCase();
		if (seen.has(email))
			throw new Error(`重复收件人 / Duplicate recipient: ${email}`);
		seen.add(email);
		return {
			email,
			name: columns[1] ?? address.name ?? "",
			company: columns[2] ?? "",
		};
	});
}

export function MailBulkDialog({
	disabled,
	defaultInterval,
	prepare,
	onQueued,
}: {
	disabled: boolean;
	defaultInterval: number;
	prepare: () => Promise<BulkDraftSnapshot>;
	onQueued: () => Promise<void>;
}) {
	const { language, locale } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const id = useId();
	const [open, setOpen] = useState(false);
	const [rows, setRows] = useState("");
	const [sendTime, setSendTime] = useState("");
	const [interval, setInterval] = useState(defaultInterval);
	const [stopOnError, setStopOnError] = useState(true);
	const [preparing, setPreparing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [review, setReview] = useState<{
		snapshot: BulkDraftSnapshot;
		recipients: Recipient[];
		scheduledAt: string;
		intervalSeconds: number;
		stopOnError: boolean;
		previews: string[];
	} | null>(null);
	const send = useMutation(trpc.mailAutomation.bulkSend.mutationOptions());
	async function preview() {
		setPreparing(true);
		setError(null);
		try {
			const recipients = recipientsFromLines(rows);
			const date = sendTime ? new Date(sendTime) : new Date(Date.now() + 5000);
			if (
				!Number.isFinite(date.getTime()) ||
				date.getTime() < Date.now() ||
				date.getTime() > Date.now() + 366 * 86400000
			)
				throw new Error(
					txt(
						"请选择一年以内的未来时间",
						"Choose a future time within the next year.",
					),
				);
			if (!Number.isInteger(interval) || interval < 30 || interval > 1800)
				throw new Error(
					txt(
						"发送间隔为 30–1800 秒",
						"The send interval must be 30–1800 seconds.",
					),
				);
			const snapshot = await prepare();
			const previews = recipients
				.slice(0, 5)
				.map((recipient) =>
					(snapshot.editorDocument
						? mailDocumentText(
								personalizeMailDocument(snapshot.editorDocument, recipient),
							)
						: replaceMailVariables(snapshot.body, recipient)
					).slice(0, 600),
				);
			setReview({
				snapshot,
				recipients,
				scheduledAt: date.toISOString(),
				intervalSeconds: interval,
				stopOnError,
				previews,
			});
		} catch (value) {
			setError(value instanceof Error ? value.message : String(value));
		} finally {
			setPreparing(false);
		}
	}
	async function submit() {
		if (!review || send.isPending) return;
		try {
			await send.mutateAsync({
				draftId: review.snapshot.draftId,
				contentVersion: review.snapshot.contentVersion,
				attachmentIds: review.snapshot.attachmentIds,
				expectedSender: review.snapshot.expectedSender,
				scheduledAt: sendTime
					? review.scheduledAt
					: new Date(Date.now() + 1000).toISOString(),
				recipients: review.recipients,
				intervalSeconds: review.intervalSeconds,
				stopOnError: review.stopOnError,
			});
			toast.success(
				txt(
					"已创建群发任务，每位收件人将单独收到邮件",
					"Bulk send queued. Each recipient will receive a separate message.",
				),
			);
			await cache.mailDelivery();
			setOpen(false);
			await onQueued();
		} catch (value) {
			setError(value instanceof Error ? value.message : String(value));
		}
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!send.isPending && !preparing) {
					setOpen(next);
					if (!next) setReview(null);
				}
			}}
		>
			<DialogTrigger asChild>
				<Button type="button" variant="outline" size="sm" disabled={disabled}>
					{txt("群发", "Bulk send")}
				</Button>
			</DialogTrigger>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>
						{review
							? txt("核对群发内容", "Review bulk send")
							: txt("创建群发", "Create bulk send")}
					</DialogTitle>
					<DialogDescription>
						{txt(
							"每封邮件分别发送，收件人不会看到其他人的地址。可使用 {{email}}、{{name}}、{{company}}。",
							"Messages are sent separately without revealing other recipients. Use {{email}}, {{name}}, and {{company}} for personalization.",
						)}
					</DialogDescription>
				</DialogHeader>
				{error ? (
					<Alert variant="destructive">
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				) : null}
				{review ? (
					<MailOrganizationStack>
						<p>
							{txt("发件人", "Sender")}: {review.snapshot.expectedSender}
						</p>
						<p>
							{txt("总收件人数", "Recipients")}: {review.recipients.length} ·{" "}
							{txt("每封间隔", "Interval")}: {review.intervalSeconds}s
						</p>
						<p>
							{txt("开始时间", "Start time")}:{" "}
							{sendTime
								? new Date(review.scheduledAt).toLocaleString(locale)
								: txt("确认后开始", "After confirmation")}
						</p>
						<p>
							{review.stopOnError
								? txt(
										"失败时暂停待发送任务",
										"Pause remaining messages on failure",
									)
								: txt(
										"失败时继续下一位收件人",
										"Continue with other recipients on failure",
									)}
						</p>
						<MailOrganizationHint>
							{txt(
								"以下是前 5 位收件人的预览；附件随每封邮件分别发送。",
								"Preview for the first five recipients. Attachments are included in each message.",
							)}
						</MailOrganizationHint>
						{review.recipients.slice(0, 5).map((recipient, index) => (
							<MailOrganizationRow key={recipient.email}>
								<p>{recipient.email}</p>
								<p>
									{replaceMailVariables(review.snapshot.subject, recipient)}
								</p>
								<MailOrganizationHint>
									{review.previews[index]}
								</MailOrganizationHint>
							</MailOrganizationRow>
						))}
						<Textarea
							readOnly
							aria-label={txt("全部收件人", "All recipients")}
							value={review.recipients
								.map(
									(recipient) =>
										`${recipient.email} | ${recipient.name} | ${recipient.company}`,
								)
								.join("\n")}
							rows={4}
						/>
						<DialogFooter>
							<Button
								type="button"
								variant="outline"
								disabled={send.isPending}
								onClick={() => setReview(null)}
							>
								{txt("返回编辑", "Back")}
							</Button>
							<Button
								type="button"
								disabled={send.isPending}
								onClick={() => void submit()}
							>
								{txt("确认群发", "Confirm bulk send")}
							</Button>
						</DialogFooter>
					</MailOrganizationStack>
				) : (
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor={`${id}-recipients`}>
								{txt(
									"收件人：每行 邮箱 | 姓名 | 公司",
									"One recipient per line: email | name | company",
								)}
							</FieldLabel>
							<Textarea
								id={`${id}-recipients`}
								value={rows}
								maxLength={500000}
								rows={7}
								disabled={preparing}
								onChange={(event) => setRows(event.target.value)}
								placeholder="buyer@example.com | Alex | Example Ltd"
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-time`}>
								{txt(
									"开始时间（浏览器时区，留空立即开始）",
									"Start time (browser time zone; blank starts immediately)",
								)}
							</FieldLabel>
							<Input
								id={`${id}-time`}
								type="datetime-local"
								value={sendTime}
								disabled={preparing}
								onChange={(event) => setSendTime(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-interval`}>
								{txt(
									"每封发送间隔（秒）",
									"Interval between messages (seconds)",
								)}
							</FieldLabel>
							<Input
								id={`${id}-interval`}
								type="number"
								value={interval}
								min={30}
								max={1800}
								disabled={preparing}
								onChange={(event) => setInterval(Number(event.target.value))}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-stop`}>
								{txt("失败时暂停", "Pause on failure")}
							</FieldLabel>
							<Checkbox
								id={`${id}-stop`}
								checked={stopOnError}
								disabled={preparing}
								onCheckedChange={(checked) => setStopOnError(checked === true)}
							/>
						</Field>
						<DialogFooter>
							<Button
								type="button"
								disabled={preparing || !rows.trim()}
								onClick={() => void preview()}
							>
								{txt("预览并核对", "Preview and review")}
							</Button>
						</DialogFooter>
					</FieldGroup>
				)}
			</DialogContent>
		</Dialog>
	);
}
