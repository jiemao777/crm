export const meetingDraftMimeType = "text/calendar; charset=UTF-8";
export const meetingInviteMimeType =
	"text/calendar; method=REQUEST; charset=UTF-8";

const calendarHeader = [
	"BEGIN:VCALENDAR",
	"PRODID:-//AIcrm//Meeting Invitation//EN",
	"VERSION:2.0",
	"X-AICRM-MEETING:1",
];

export function localMeetingInstant(value: string): Date | null {
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
	const date = new Date(value);
	if (!Number.isFinite(date.getTime())) return null;
	const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
	return local.toISOString().slice(0, 16) === value ? date : null;
}

function utcCalendarDate(date: Date) {
	return date.toISOString().replace(/[-:]|\.\d{3}/g, "");
}

function calendarText(text: string) {
	return text
		.replace(/\p{Cc}/gu, (character) =>
			"\t\r\n".includes(character) ? character : "",
		)
		.replace(/\\/g, "\\\\")
		.replace(/\r\n|\r|\n/g, "\\n")
		.replace(/[,;]/g, "\\$&");
}

function foldCalendarLine(line: string) {
	const encoder = new TextEncoder();
	const segments: string[] = [];
	let segment = "";
	let bytes = 0;
	for (const character of line) {
		const size = encoder.encode(character).length;
		if (bytes + size > 75) {
			segments.push(segment);
			segment = " ";
			bytes = 1;
		}
		segment += character;
		bytes += size;
	}
	return [...segments, segment].join("\r\n");
}

function calendarAddress(email: string) {
	return /^[^\s@]+@[^\s@]+$/.test(email)
		? `mailto:${email.split("@").map(encodeURIComponent).join("@")}`
		: null;
}

export function meetingInviteDraft(
	input: {
		title: string;
		location: string;
		description: string;
		start: Date;
		end: Date;
	},
	now = new Date(),
	uid: string = crypto.randomUUID(),
): string | null {
	if (
		!input.title.trim() ||
		!Number.isFinite(input.start.getTime()) ||
		!Number.isFinite(input.end.getTime()) ||
		input.end <= input.start
	)
		return null;
	return [
		...calendarHeader,
		"BEGIN:VEVENT",
		`UID:${calendarText(uid)}`,
		`DTSTAMP:${utcCalendarDate(now)}`,
		`DTSTART:${utcCalendarDate(input.start)}`,
		`DTEND:${utcCalendarDate(input.end)}`,
		`SUMMARY:${calendarText(input.title.trim())}`,
		...(input.location.trim()
			? [`LOCATION:${calendarText(input.location.trim())}`]
			: []),
		...(input.description.trim()
			? [`DESCRIPTION:${calendarText(input.description.trim())}`]
			: []),
		"END:VEVENT",
		"END:VCALENDAR",
		"",
	]
		.map(foldCalendarLine)
		.join("\r\n");
}

function meetingLines(content: string) {
	const unfolded = content.replace(/\r?\n[ \t]/g, "");
	const lines = unfolded.split(/\r?\n/);
	if (!calendarHeader.every((line, index) => lines[index] === line))
		return null;
	return lines.filter(
		(line) => !/^(ATTENDEE|ORGANIZER|METHOD)[:;]/i.test(line),
	);
}

export function removeMeetingParticipants(content: string): string | null {
	return meetingLines(content)?.map(foldCalendarLine).join("\r\n") ?? null;
}

export function finalizeMeetingInvite(
	content: string,
	envelope: {
		organizer: string;
		visibleRecipients: string[];
		blindRecipients: string[];
	},
	now: Date,
): string | null {
	const lines = meetingLines(content);
	const organizer = calendarAddress(envelope.organizer);
	const excluded = new Set(
		[envelope.organizer, ...envelope.blindRecipients].map((email) =>
			email.toLowerCase(),
		),
	);
	const attendees: string[] = [];
	for (const email of envelope.visibleRecipients) {
		const key = email.toLowerCase();
		if (excluded.has(key)) continue;
		const address = calendarAddress(email);
		if (!address) return null;
		attendees.push(`ATTENDEE;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:${address}`);
		excluded.add(key);
	}
	if (!lines || !organizer || !attendees.length) return null;
	const eventStart = lines.indexOf("BEGIN:VEVENT");
	const eventEnd = lines.indexOf("END:VEVENT");
	const timestamp = lines.findIndex((line) => line.startsWith("DTSTAMP:"));
	if (
		eventStart < 0 ||
		eventEnd <= eventStart ||
		timestamp <= eventStart ||
		timestamp >= eventEnd
	)
		return null;
	lines[timestamp] = `DTSTAMP:${utcCalendarDate(now)}`;
	lines.splice(eventEnd, 0, `ORGANIZER:${organizer}`, ...attendees);
	lines.splice(eventStart, 0, "METHOD:REQUEST");
	return lines.map(foldCalendarLine).join("\r\n");
}
