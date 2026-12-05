import { expect, test } from "bun:test";
import {
	finalizeMeetingInvite,
	localMeetingInstant,
	meetingInviteDraft,
	meetingInviteMimeType,
	removeMeetingParticipants,
} from "@crm/db/mail-meeting-invite";
import { simpleParser } from "mailparser";
import { compileMail } from "../src/zoho/mail-mime";

const now = new Date("2026-11-20T18:00:00Z");
const fields = {
	title: "跟进，讨论;报价",
	location: "Discovery Room, 2F",
	description: `Welcome\\back\r\nATTENDEE:spoof@example.test\n${"會議".repeat(40)}`,
	start: new Date("2026-11-22T08:30:00-08:00"),
	end: new Date("2026-11-22T09:00:00-08:00"),
};

function invitationDraft() {
	const result = meetingInviteDraft(fields, now, "meeting-example");
	if (result === null) throw new Error("Expected a meeting draft");
	return result;
}

test("meeting drafts preserve UTC time, escape event text and fold UTF-8 lines", () => {
	const draft = invitationDraft();
	const unfolded = draft.replace(/\r\n /g, "");
	expect(unfolded).toContain("DTSTART:20261122T163000Z");
	expect(unfolded).toContain("DTEND:20261122T170000Z");
	expect(unfolded).toContain("SUMMARY:跟进，讨论\\;报价");
	expect(unfolded).toContain("LOCATION:Discovery Room\\, 2F");
	expect(unfolded).toContain(
		"DESCRIPTION:Welcome\\\\back\\nATTENDEE:spoof@example.test\\n",
	);
	expect(draft).not.toMatch(/^ATTENDEE|^ORGANIZER|^METHOD/m);
	for (const line of draft.split("\r\n"))
		expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
	expect(meetingInviteDraft({ ...fields, end: fields.start }, now)).toBeNull();
	expect(localMeetingInstant("2026-02-30T14:00")).toBeNull();
	expect(localMeetingInstant("2026-11-22T14:00")?.getHours()).toBe(14);
});

test("submission uses the final sender and visible attendees after Bcc edits", async () => {
	const prior = finalizeMeetingInvite(
		invitationDraft(),
		{
			organizer: "old-sender@example.test",
			visibleRecipients: ["current@example.test", "moved@example.test"],
			blindRecipients: [],
		},
		now,
	);
	if (!prior)
		throw new Error("Expected the first attempt to contain a REQUEST");
	const retry = removeMeetingParticipants(prior);
	if (!retry) throw new Error("Expected a safe retry draft");
	expect(retry).not.toContain("moved@example.test");
	expect(retry).not.toContain("old-sender@example.test");
	const request = finalizeMeetingInvite(
		prior,
		{
			organizer: "new-sender@example.test",
			visibleRecipients: [
				"current@example.test",
				"CURRENT@example.test",
				"moved@example.test",
			],
			blindRecipients: ["MOVED@example.test"],
		},
		now,
	);
	if (!request)
		throw new Error("Expected the final attempt to contain a REQUEST");
	expect(request.match(/^ATTENDEE/gm)).toHaveLength(1);
	expect(request).toContain("ORGANIZER:mailto:new-sender@example.test");
	expect(request).toContain("RSVP=TRUE:mailto:current@example.test");
	expect(request).not.toContain("moved@example.test");
	expect(request).not.toContain("old-sender@example.test");
	const compiled = await compileMail({
		from: "new-sender@example.test",
		to: "current@example.test",
		bcc: "moved@example.test",
		text: "Meeting details attached.",
		attachments: [
			{
				filename: "meeting-invitation.ics",
				content: request,
				contentType: meetingInviteMimeType,
			},
		],
	});
	const parsed = await simpleParser(compiled.raw);
	expect(compiled.raw.toString()).toMatch(
		/Content-Type: text\/calendar;[^\r\n]*method=REQUEST/i,
	);
	expect(parsed.attachments[0]?.content.toString()).toBe(request);
});

test("a Bcc-only meeting cannot produce a scheduling request", () => {
	expect(
		finalizeMeetingInvite(
			invitationDraft(),
			{
				organizer: "organizer@example.test",
				visibleRecipients: ["hidden@example.test"],
				blindRecipients: ["hidden@example.test"],
			},
			now,
		),
	).toBeNull();
});
