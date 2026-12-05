"use client";

import { AttendeeList } from "@crm/ui/components/attendee-list";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";
import { formatMeetingRange } from "@/lib/meeting-range";
import { useTRPC } from "@/lib/trpc/client";

export function MeetingEntry({
	eventId,
	startsAt,
	endsAt,
	isAllDay,
	attendeeCount,
	conferenceUrl,
}: {
	eventId: string;
	startsAt: string;
	endsAt: string;
	isAllDay: boolean;
	attendeeCount: number;
	conferenceUrl: string | null;
}) {
	const trpc = useTRPC();
	const { locale, t } = useLanguage();

	const event = useQuery({
		...trpc.google.event.queryOptions({ eventId }),
		enabled: attendeeCount > 0,
	});

	return (
		<div className="flex flex-wrap items-center gap-x-4 gap-y-2">
			<span className="text-muted-foreground text-xs">
				{formatMeetingRange(
					startsAt,
					endsAt,
					isAllDay,
					locale,
					t("timeline.allDay"),
				)}
			</span>

			{event.data?.attendees && event.data.attendees.length > 0 ? (
				<AttendeeList attendees={event.data.attendees} />
			) : null}

			{conferenceUrl ? (
				<a
					href={conferenceUrl}
					target="_blank"
					rel="noreferrer"
					className="text-muted-foreground text-xs underline underline-offset-3 hover:text-foreground"
				>
					{t("timeline.joinCall")}
				</a>
			) : null}
		</div>
	);
}
