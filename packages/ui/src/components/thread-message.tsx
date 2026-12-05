"use client";

import { PersonAvatar } from "@crm/ui/components/person-avatar";
import {
	canRenderEmailAsText,
	createEmailDocument,
	EMAIL_FRAME_SANDBOX,
	type EmailInlineAttachment,
	resolveCidImages,
} from "@crm/ui/lib/email-html";
import { cn } from "@crm/ui/lib/utils";
import { UserRound, ChevronDown } from "lucide-react";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import type * as React from "react";

const subscribeToClient = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function attachEmailFrame(
	frame: HTMLIFrameElement | null,
	onMeasured?: () => void,
) {
	if (!frame) return;
	let observer: ResizeObserver | undefined;
	const measure = () => {
		const body = frame.contentDocument?.body;
		if (!body) return;
		const resize = () => {
			const root = frame.contentDocument?.documentElement;
			const horizontalBar = root
				? Math.max(0, frame.clientHeight - root.clientHeight)
				: 0;
			frame.style.height = `${Math.ceil(Math.max(body.scrollHeight, body.getBoundingClientRect().height, root?.getBoundingClientRect().height ?? 0)) + horizontalBar}px`;
		};
		observer?.disconnect();
		observer = new ResizeObserver(resize);
		observer.observe(body);
		resize();
		onMeasured?.();
	};
	let pending = 0;
	const onLoad = () => {
		cancelAnimationFrame(pending);
		measure();
	};
	const waitForDocument = () => {
		const document = frame.contentDocument;
		if (
			document?.URL === "about:srcdoc" &&
			document.body &&
			document.readyState !== "loading"
		) {
			measure();
			return;
		}
		pending = requestAnimationFrame(waitForDocument);
	};
	frame.addEventListener("load", onLoad);
	pending = requestAnimationFrame(waitForDocument);
	return () => {
		cancelAnimationFrame(pending);
		frame.removeEventListener("load", onLoad);
		observer?.disconnect();
	};
}

function ThreadMessage({
	from,
	fromEmail,
	fromImageUrl,
	sentAt,
	direction,
	body,
	html,
	attachments,
	recipientLabel,
	recipientSummary,
	readingRecipients,
	readingSenderAction,
	detailsLabel,
	attachmentContent,
	readingHeader = false,
	beforeBody,
	inlineAttachmentUrl,
	action,
	className,
	...props
}: Omit<React.ComponentProps<"article">, "children"> & {
	from: string;
	fromEmail: string;
	fromImageUrl?: string | null;
	sentAt: string;
	direction: "INBOUND" | "OUTBOUND";
	body: string | null;
	html?: string | null;
	attachments?: EmailInlineAttachment[];
	recipientLabel?: string;
	recipientSummary?: string;
	readingRecipients?: { label: string; action?: React.ReactNode }[];
	readingSenderAction?: React.ReactNode;
	detailsLabel?: string;
	attachmentContent?: React.ReactNode;
	readingHeader?: boolean;
	beforeBody?: React.ReactNode;
	inlineAttachmentUrl?: (id: string) => string;
	action?: React.ReactNode;
}) {
	const outbound = direction === "OUTBOUND";
	const [frameReady, setFrameReady] = useState(false);
	const frameCleanup = useRef<(() => void) | undefined>(undefined);
	const frameRef = useRef((frame: HTMLIFrameElement | null) => {
		frameCleanup.current?.();
		frameCleanup.current = undefined;
		if (!frame) return;
		setFrameReady(false);
		frameCleanup.current = attachEmailFrame(frame, () => setFrameReady(true));
	});
	const client = useSyncExternalStore(
		subscribeToClient,
		clientSnapshot,
		serverSnapshot,
	);
	const document = useMemo(
		() =>
			client && html && !canRenderEmailAsText(html, body)
				? createEmailDocument(
						resolveCidImages(html, attachments ?? [], "", inlineAttachmentUrl),
					)
				: null,
		[client, html, body, attachments, inlineAttachmentUrl],
	);

	return (
		<article
			data-slot="thread-message"
			data-direction={direction}
			data-reading-header={readingHeader || undefined}
			className={cn(
				"flex gap-2.5 border-l-2 py-2 pl-3",
				outbound ? "border-l-foreground/30" : "border-l-border",
				className,
			)}
			{...props}
		>
			{!readingHeader ? <PersonAvatar
				src={fromImageUrl}
				name={from}
				email={fromEmail}
				size="sm"
				className="mt-0.5"
			/> : null}

			<div
				data-slot="mail-message-content"
				className="flex min-w-0 flex-1 flex-col gap-0.5"
			>
				{readingHeader ? <div data-slot="mail-envelope-line">
					{readingSenderAction || readingRecipients?.some((recipient) => recipient.action) ? (
						<div data-slot="mail-envelope-addresses" data-customer-actions="true">
							<span data-slot="mail-envelope-address">
								<UserRound aria-hidden="true" />
								<span data-slot="mail-envelope-address-value" title={fromEmail}>{from === fromEmail ? fromEmail : `${from}<${fromEmail}>`}</span>
								{readingSenderAction}
							</span>
							<span data-slot="mail-envelope-direction" className="text-muted-foreground">发给</span>
							{readingRecipients?.map(({ label, action }, index) => (
								<span key={`${label}:${index}`} data-slot="mail-envelope-address">
									<UserRound aria-hidden="true" />
									<span data-slot="mail-envelope-address-value" title={label}>{label}</span>
									{action}
								</span>
							))}
						</div>
					) : (
						<div data-slot="mail-envelope-addresses" title={`${from}<${fromEmail}> 发给 ${recipientSummary ?? ""}`}>
							<UserRound /><span>{from === fromEmail ? fromEmail : `${from}<${fromEmail}>`}</span><span className="text-muted-foreground">发给</span><UserRound /><span>{recipientSummary}</span>
						</div>
					)}
					<details data-slot="mail-envelope-details"><summary>{detailsLabel}<ChevronDown /></summary><dl>
						<dt>发件人</dt><dd>{from} &lt;{fromEmail}&gt;</dd>
						<dt>{recipientLabel}</dt><dd>{recipientSummary}</dd>
						<dt>时间</dt><dd>{sentAt}</dd>
					</dl></details>
				</div> : <><div
					data-slot="mail-message-sender"
					className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
				>
					<span className="font-medium text-xs">{from}</span>
					<span className="truncate text-muted-foreground text-xs">
						{fromEmail}
					</span>
					<span className="ml-auto text-muted-foreground text-xs">
						{sentAt}
					</span>
				</div>

				{recipientSummary ? (
					<p
						data-slot="mail-message-recipients"
						className="break-words text-xs text-muted-foreground"
					>
						{recipientLabel}: {recipientSummary}
					</p>
				) : null}
				{detailsLabel ? (
					<details data-slot="mail-message-details">
						<summary>{detailsLabel}</summary>
						<div>
							<p>
								{from} &lt;{fromEmail}&gt;
							</p>
							{recipientSummary ? (
								<p>
									{recipientLabel}: {recipientSummary}
								</p>
							) : null}
							<p>{sentAt}</p>
						</div>
					</details>
				) : null}
				</>}
				{beforeBody}
				{attachmentContent}
				{document ? (
					<div data-slot="mail-frame-shell" style={{ position: "relative" }}>
						{frameReady ? null : (
							<div
								data-slot="mail-frame-loading"
								aria-hidden="true"
								className="pointer-events-none absolute inset-x-0 top-0 flex h-[9.375rem] flex-col gap-2.5 pt-1"
							>
								<span className="h-3 w-11/12 animate-pulse rounded-xs bg-muted motion-reduce:animate-none" />
								<span className="h-3 w-9/12 animate-pulse rounded-xs bg-muted motion-reduce:animate-none" />
								<span className="h-3 w-6/12 animate-pulse rounded-xs bg-muted motion-reduce:animate-none" />
							</div>
						)}
						<iframe
							key={document}
							ref={frameRef.current}
							title={`Message from ${from}`}
							sandbox={EMAIL_FRAME_SANDBOX}
							referrerPolicy="no-referrer"
							srcDoc={document}
							className="w-full border-0"
							style={{ visibility: frameReady ? "visible" : "hidden" }}
						/>
					</div>
				) : body ? (
					<p
						data-slot="mail-message-text"
						className="whitespace-pre-wrap text-pretty text-muted-foreground text-xs/5"
					>
						{body}
					</p>
				) : (
					<p className="text-muted-foreground text-xs italic">
						No message body.
					</p>
				)}

				{action ? <div className="flex gap-3 text-xs">{action}</div> : null}
			</div>
		</article>
	);
}

export { ThreadMessage };
