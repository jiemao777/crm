import { Badge } from "@crm/ui/components/badge";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@crm/ui/components/empty";
import { Spinner } from "@crm/ui/components/spinner";
import { ChevronDown, Info, Mail } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import "./mail-state.css";

export function MailStateBadge({
	tone,
	children,
}: {
	tone: "reply" | "waiting" | "done" | "due" | "error";
	children: ReactNode;
}) {
	return (
		<Badge variant="outline" data-slot="mail-state-badge" data-tone={tone}>
			{children}
		</Badge>
	);
}

export function MailUnreadMark({ label }: { label: string }) {
	return (
		<span
			data-slot="mail-unread-mark"
			role="img"
			aria-label={label}
			className="size-1.5 shrink-0 rounded-full bg-primary"
		/>
	);
}

export function MailSyncIndicator({
	tone,
	label,
	title,
}: {
	tone: "healthy" | "error" | "pending" | "manual";
	label: string;
	title?: string;
}) {
	return (
		<span
			data-slot="mail-sync-indicator"
			data-tone={tone}
			title={title}
			className="inline-flex items-center gap-1.5"
		>
			<span
				data-slot="mail-sync-dot"
				aria-hidden="true"
				className="size-1.5 shrink-0 rounded-full"
			/>
			<span>{label}</span>
		</span>
	);
}

export function MailAttachmentSurface(props: ComponentProps<"span">) {
	return (
		<span
			data-slot="mail-attachment-surface"
			className="inline-flex max-w-full items-center gap-1.5 rounded-md border px-2 py-1 text-xs"
			{...props}
		/>
	);
}

export function MailListState({
	loading = false,
	title,
	description,
}: {
	loading?: boolean;
	title?: string;
	description?: string;
}) {
	return (
		<Empty role="status" aria-live="polite" aria-busy={loading}>
			<EmptyHeader>
				<EmptyMedia variant="icon">
					{loading ? (
						<Spinner aria-label="正在加载" />
					) : (
						<Mail aria-hidden="true" />
					)}
				</EmptyMedia>
				<EmptyTitle>
					{loading ? "正在加载邮件" : (title ?? "当前没有邮件")}
				</EmptyTitle>
				<EmptyDescription>
					{loading
						? "正在读取邮件列表，请稍候。"
						: (description ??
							"当前文件夹或筛选条件下没有邮件，可切换文件夹或调整筛选条件。")}
				</EmptyDescription>
			</EmptyHeader>
		</Empty>
	);
}
export function MailConnectionNotice({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<details
			data-slot="mail-connection-notice"
			className="shrink-0 border-b bg-card text-sm text-muted-foreground"
		>
			<summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
				<Info aria-hidden="true" className="size-4 shrink-0" />
				<span>{title}</span>
				<ChevronDown aria-hidden="true" className="ml-auto size-4" />
			</summary>
			<div className="px-4 pb-3 leading-relaxed">{children}</div>
		</details>
	);
}
