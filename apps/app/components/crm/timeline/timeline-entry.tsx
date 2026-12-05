"use client";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { Checkbox } from "@crm/ui/components/checkbox";
import { CustomerFollowUpContent } from "@crm/ui/components/customer-follow-up-content";
import { StatusIndicator } from "@crm/ui/components/status-indicator";
import { TimelineMarker } from "@crm/ui/components/timeline-marker";
import { cn } from "@crm/ui/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { dealStageLabel } from "@/components/crm/deal-stage";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { useLanguage } from "@/lib/i18n";
import { formatRelativeTime } from "@/lib/i18n-core";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import {
	ActivityIcon,
	activityLabel,
	activityMarkerTone,
} from "./activity-icon";
import { EmailThreadEntry } from "./email-thread-entry";
import { MeetingEntry } from "./meeting-entry";
import type { TimelineAnchor } from "./timeline";

export type TimelineEntryData =
	RouterOutputs["activities"]["timeline"]["entries"][number];

function stageChange(meta: Record<string, unknown> | null) {
	const from = typeof meta?.from === "string" ? meta.from : null;
	const to = typeof meta?.to === "string" ? meta.to : null;
	return from && to ? { from, to } : null;
}

function anchorId(anchor: TimelineAnchor): string {
	if ("companyId" in anchor) return anchor.companyId;
	if ("contactId" in anchor) return anchor.contactId;
	return anchor.dealId;
}

export function TimelineEntry({
	entry,
	anchor,
}: {
	entry: TimelineEntryData;
	anchor: TimelineAnchor;
}) {
	const access = useAccess();
	const { language, locale, t } = useLanguage();
	const timeFormat = new Intl.DateTimeFormat(locale, {
		hour: "numeric",
		minute: "2-digit",
	});
	const trpc = useTRPC();
	const cache = useCrmCache();

	const complete = useMutation(
		trpc.activities.complete.mutationOptions({
			onSuccess: () => cache.activity(),
			onError: (error) => toast.error(error.message),
		}),
	);

	const isTask = entry.type === "TASK";
	const done = entry.completedAt !== null;
	const overdue =
		isTask &&
		!done &&
		entry.dueAt !== null &&
		new Date(entry.dueAt) < new Date();

	const change = entry.type === "STAGE_CHANGE" ? stageChange(entry.meta) : null;
	const when = entry.occurredAt ?? entry.createdAt;

	const synced = entry.meta?.synced === true;
	const source =
		typeof entry.meta?.source === "string" ? entry.meta.source : null;
	const author = synced
		? entry.emailThread
			? source === "zoho-imap"
				? t("timeline.viaZoho")
				: t("timeline.viaGmail")
			: t("timeline.viaCalendar")
		: entry.createdBy.name;

	const headline = change
		? `${dealStageLabel(change.from as never, language)} → ${dealStageLabel(
				change.to as never,
				language,
			)}`
		: entry.subject;

	const here = anchorId(anchor);
	const deal = entry.deal && entry.deal.id !== here ? entry.deal : null;
	const contact =
		entry.contact && entry.contact.id !== here ? entry.contact : null;

	const footnotes = Boolean(
		deal || contact || (isTask && !done && entry.dueAt),
	);

	return (
		<li className="flex gap-2.5 py-2">
			<span className="mt-0.5 shrink-0 text-muted-foreground">
				{isTask ? (
					<Checkbox
						checked={done}
						disabled={complete.isPending || !access.can("followup", "complete")}
						title={
							!access.can("followup", "complete") ? access.reason : undefined
						}
						aria-label={
							done ? t("timeline.markNotDone") : t("timeline.markDone")
						}
						onCheckedChange={(checked) =>
							complete.mutate({ id: entry.id, completed: checked === true })
						}
					/>
				) : (
					<TimelineMarker
						tone={activityMarkerTone[entry.type]}
						role="img"
						aria-label={activityLabel(entry.type, language)}
					>
						<ActivityIcon type={entry.type} />
					</TimelineMarker>
				)}
			</span>

			<div className="flex min-w-0 flex-1 flex-col gap-1">
				<div className="flex min-w-0 items-baseline gap-3">
					<div className="min-w-0 flex-1 space-y-0.5">
						{headline ? (
							<p
								className={cn(
									"wrap-anywhere font-medium",
									done && "text-muted-foreground line-through",
								)}
							>
								{headline}
							</p>
						) : null}

						{entry.meta?.kind === "CUSTOMER_FOLLOWUP" &&
						entry.meta.document &&
						entry.company?.id ? (
							<CustomerFollowUpContent
								document={entry.meta.document}
								companyId={entry.company.id}
								attachments={
									Array.isArray(entry.meta.attachments)
										? entry.meta.attachments.filter(
												(item): item is { id: string; name: string } =>
													!!item &&
													typeof item === "object" &&
													"id" in item &&
													typeof item.id === "string" &&
													"name" in item &&
													typeof item.name === "string",
											)
										: []
								}
							/>
						) : entry.body ? (
							<p
								className={cn(
									"whitespace-pre-wrap text-pretty wrap-anywhere",
									headline && "text-muted-foreground",
								)}
							>
								{entry.body}
							</p>
						) : null}

						{Array.isArray(entry.meta?.relatedEmails) &&
						entry.meta.relatedEmails.length ? (
							<div
								className="mt-1 flex flex-wrap gap-1"
								data-slot="followup-related-emails"
							>
								{entry.meta.relatedEmails.map((email) => {
									const item =
										email && typeof email === "object"
											? (email as { id?: unknown; subject?: unknown })
											: null;
									if (!item || typeof item.id !== "string") return null;
									const subject =
										typeof item.subject === "string" && item.subject.trim()
											? item.subject
											: item.id;
									return (
										<span
											key={item.id}
											className="inline-flex max-w-full items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
											title={subject}
										>
											<span className="truncate">{subject}</span>
										</span>
									);
								})}
							</div>
						) : null}

						{!headline && !entry.body ? (
							<p className="text-muted-foreground">
								{activityLabel(entry.type, language)}
							</p>
						) : null}
					</div>

					<span className="shrink-0 text-muted-foreground">
						<span className="hidden sm:inline">{author} · </span>
						<span className="tabular-nums">
							{timeFormat.format(new Date(when))}
						</span>
					</span>
				</div>

				{entry.calendarEvent ? (
					<MeetingEntry
						eventId={entry.calendarEvent.id}
						startsAt={entry.calendarEvent.startsAt}
						endsAt={entry.calendarEvent.endsAt}
						isAllDay={entry.calendarEvent.isAllDay}
						attendeeCount={entry.calendarEvent.attendeeCount}
						conferenceUrl={entry.calendarEvent.conferenceUrl}
					/>
				) : null}

				{entry.emailThread ? (
					<EmailThreadEntry
						threadId={entry.emailThread.id}
						messageCount={entry.emailThread.messageCount}
					/>
				) : null}

				{footnotes ? (
					<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
						{overdue ? (
							<StatusIndicator
								tone="error"
								label={t("timeline.overdue", {
									time: formatRelativeTime(entry.dueAt, language),
								})}
							/>
						) : isTask && !done && entry.dueAt ? (
							<StatusIndicator
								tone="info"
								label={t("timeline.due", {
									time: formatRelativeTime(entry.dueAt, language),
								})}
							/>
						) : null}

						{deal ? (
							<RecordLink kind="deal" id={deal.id}>
								{deal.name}
							</RecordLink>
						) : null}

						{contact ? (
							<RecordLink kind="contact" id={contact.id}>
								{contactDisplayName(contact) || t("contact.title")}
							</RecordLink>
						) : null}
					</div>
				) : null}
			</div>
		</li>
	);
}
