"use client";

import Email from "@carbon/icons-react/es/Email";
import Send from "@carbon/icons-react/es/Send";
import { Button } from "@crm/ui/components/button";
import { CustomerMailCard } from "@crm/ui/components/customer-activity";
import { DocumentFileName } from "@crm/ui/components/document-file-name";
import { Icon } from "@crm/ui/components/icon";
import { TimelineMarker } from "@crm/ui/components/timeline-marker";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { attachmentSize } from "@/lib/customer-activity-groups";
import { useLanguage } from "@/lib/i18n";
import { mailReadingHref } from "@/lib/mail-quotation-customer";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useMailDateTime } from "@/lib/use-mail-date-time";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export type CustomerActivityMessage = Pick<
	RouterOutputs["google"]["thread"]["messages"][number],
	| "id"
	| "direction"
	| "fromEmail"
	| "fromName"
	| "recipients"
	| "subject"
	| "body"
	| "snippet"
	| "sentAt"
	| "attachments"
>;

export function CustomerEmailMessage({
	message,
	quotedAttachments = [],
	canDownload,
	threadId,
	companyId,
	children,
}: {
	message: CustomerActivityMessage;
	quotedAttachments?: CustomerActivityMessage["attachments"];
	canDownload: boolean;
	threadId: string;
	companyId?: string;
	children?: ReactNode;
}) {
	const { language } = useLanguage();
	const format = useMailDateTime();
	const workspaceUrl = useWorkspaceUrl();
	const [imagesOpen, setImagesOpen] = useState(false);
	const [filesOpen, setFilesOpen] = useState(false);
	const [historyOpen, setHistoryOpen] = useState(false);
	const images = message.attachments.filter((file) =>
		file.mimeType?.startsWith("image/"),
	);
	const files = message.attachments.filter(
		(file) => !file.mimeType?.startsWith("image/"),
	);
	const inbound = message.direction === "INBOUND";
	const label = localizeUiText(
		language,
		inbound ? "收到邮件" : "发送邮件",
		inbound ? "Received mail" : "Sent mail",
	);
	const attachment = (file: CustomerActivityMessage["attachments"][number]) => {
		const image = file.mimeType?.startsWith("image/");
		const preview = image || file.mimeType === "application/pdf";
		const url = `/api/mail/attachments/${encodeURIComponent(file.id)}${preview ? "?preview=1" : ""}`;
		return (
			<div data-slot="activity-attachment" key={file.id}>
				{canDownload ? (
					<a
						href={url}
						target={preview ? "_blank" : undefined}
						rel={preview ? "noreferrer" : undefined}
						download={preview ? undefined : file.filename}
						title={file.filename}
					>
						{image ? (
							<img
								data-slot="activity-attachment-thumbnail"
								loading="lazy"
								src={url}
								alt={file.filename}
							/>
						) : (
							<DocumentFileName name={file.filename} />
						)}
					</a>
				) : (
					<DocumentFileName name={file.filename} />
				)}
				{!image || !canDownload ? (
					<small>{attachmentSize(file.size)}</small>
				) : null}
			</div>
		);
	};
	return (
		<li data-slot="activity-message-row" className="flex gap-2.5 py-2">
			<TimelineMarker
				tone={inbound ? "mail" : "call"}
				role="img"
				aria-label={label}
			>
				<Icon icon={inbound ? Email : Send} />
			</TimelineMarker>
			<div className="flex min-w-0 flex-1 flex-col gap-2">
				<CustomerMailCard
					time={format(message.sentAt)}
					direction={message.direction}
					from={`${label} | ${message.fromName ? `${message.fromName} <${message.fromEmail}>` : message.fromEmail}`}
					to={`${localizeUiText(language, "发送给", "To")} ${message.recipients.map((recipient) => recipient.email).join("; ")}`}
					subject={
						<Link
							href={workspaceUrl(
								mailReadingHref(threadId, message.id, companyId),
							)}
						>
							{message.subject ||
								localizeUiText(language, "（无主题）", "(No subject)")}
						</Link>
					}
				>
					<p>
						{(message.snippet || message.body || "").slice(0, 240)}
						{quotedAttachments.length > 0 && (
							<Button
								variant="ghost"
								size="xs"
								aria-expanded={historyOpen}
								onClick={() => setHistoryOpen(!historyOpen)}
							>
								{localizeUiText(
									language,
									{
										parts: [
											historyOpen ? "收起引用附件（" : "查看引用附件（",
											"）",
										],
										values: [quotedAttachments.length],
									},
									`${historyOpen ? "Hide" : "Show"} quoted attachments (${quotedAttachments.length})`,
								)}
							</Button>
						)}
					</p>
					{images.length ? (
						<div data-slot="activity-attachments">
							{(imagesOpen ? images : images.slice(0, 1)).map(attachment)}
						</div>
					) : null}
					{images.length > 1 ? (
						<Button
							variant="ghost"
							size="xs"
							aria-expanded={imagesOpen}
							onClick={() => setImagesOpen(!imagesOpen)}
						>
							{imagesOpen
								? localizeUiText(language, "收起图片", "Collapse images")
								: `${localizeUiText(language, "展开全部图片", "Show all images")} (${images.length})`}
						</Button>
					) : null}
					{files.length ? (
						<div data-slot="activity-attachments">
							{(filesOpen ? files : files.slice(0, 2)).map(attachment)}
						</div>
					) : null}
					{files.length > 2 ? (
						<Button
							variant="ghost"
							size="xs"
							aria-expanded={filesOpen}
							onClick={() => setFilesOpen(!filesOpen)}
						>
							{filesOpen
								? localizeUiText(language, "收起附件", "Collapse attachments")
								: `${localizeUiText(language, "展开全部附件", "Show all attachments")} (${files.length})`}
						</Button>
					) : null}
					{historyOpen && (
						<section
							data-slot="activity-attachments"
							aria-label={localizeUiText(
								language,
								"引用附件",
								"Quoted attachments",
							)}
						>
							{quotedAttachments.map(attachment)}
						</section>
					)}
					{!canDownload && (message.attachments.length > 0 || historyOpen) ? (
						<p>
							{localizeUiText(
								language,
								"当前权限仅允许查看邮件，不能下载附件。",
								"Your access allows reading mail, not downloading attachments.",
							)}
						</p>
					) : null}
				</CustomerMailCard>
				{children}
			</div>
		</li>
	);
}
