import { expect, test } from "bun:test";
import {
	customerCommunicationAuthorRows,
	customerCommunicationReportRange,
	customerCommunicationReportRows,
	customerCommunicationTrendRows,
} from "../lib/customer-communication-report";

const range = customerCommunicationReportRange.parse({
	from: "2026-01-01T00:00:00Z",
	until: "2026-03-01T00:00:00Z",
	period: "MONTH",
	timezone: "Asia/Shanghai",
	weekStartsOn: "1",
});

test("author reporting merges manual types without assigning unconfirmed mail to its sync user", () => {
	expect(
		customerCommunicationAuthorRows(
			[
				{
					actorId: "actor",
					actorName: "Actor",
					metric: "FOLLOWUP_NOTE",
					count: "9007199254740993",
				},
				{
					actorId: "actor",
					actorName: "Actor",
					metric: "FOLLOWUP_CALL",
					count: "2",
				},
				{
					actorId: null,
					actorName: null,
					metric: "EMAIL_OUTBOUND",
					count: "3",
				},
			],
			[
				{ actorId: "actor", sentEmailCustomers: "0", followupCustomers: "2" },
				{ actorId: null, sentEmailCustomers: "1", followupCustomers: "0" },
			],
		),
	).toEqual([
		{
			actorId: "actor",
			actorName: "Actor",
			followups: "9007199254740995",
			sentEmails: "0",
			sentEmailCustomers: "0",
			followupCustomers: "2",
		},
		{
			actorId: null,
			actorName: null,
			followups: "0",
			sentEmails: "3",
			sentEmailCustomers: "1",
			followupCustomers: "0",
		},
	]);
});

test("combined communication series keep received, sent and manual counts separate with zero periods", () => {
	expect(
		customerCommunicationTrendRows(range, [
			{
				period: "2026-02-01",
				metric: "FOLLOWUP_NOTE",
				count: "9007199254740993",
			},
			{ period: "2026-02-01", metric: "FOLLOWUP_CALL", count: "2" },
			{ period: "2026-02-01", metric: "EMAIL_INBOUND", count: "3" },
			{ period: "2026-02-01", metric: "EMAIL_OUTBOUND", count: "1" },
		]),
	).toEqual([
		{
			period: "2026-01-01",
			followups: "0",
			sentEmails: "0",
			receivedEmails: "0",
		},
		{
			period: "2026-02-01",
			followups: "9007199254740995",
			sentEmails: "1",
			receivedEmails: "3",
		},
		{
			period: "2026-03-01",
			followups: "0",
			sentEmails: "0",
			receivedEmails: "0",
		},
	]);
});

test("followup report combines authorized manual types without counting inbound mail and preserves integer precision", () => {
	expect(
		customerCommunicationReportRows(range, [
			{
				period: "2026-02-01",
				metric: "FOLLOWUP_NOTE",
				count: "9007199254740993",
			},
			{ period: "2026-02-01", metric: "FOLLOWUP_CALL", count: "2" },
			{ period: "2026-02-01", metric: "EMAIL_OUTBOUND", count: "3" },
			{ period: "2026-02-01", metric: "EMAIL_INBOUND", count: "4" },
		]),
	).toEqual([
		{ period: "2026-01-01", followups: "0", sentEmails: "0" },
		{ period: "2026-02-01", followups: "9007199254740995", sentEmails: "3" },
		{ period: "2026-03-01", followups: "0", sentEmails: "0" },
	]);
});

test("report URL rejects omitted week start, duplicate parameters, invalid calendars and extra fields", () => {
	for (const invalid of [
		{ ...range, weekStartsOn: undefined },
		{ ...range, weekStartsOn: "" },
		{ ...range, weekStartsOn: ["1", "1"] },
		{ ...range, from: [range.from, range.from] },
		{ ...range, from: range.until },
		{ ...range, timezone: "invalid/timezone" },
		{ ...range, statuses: ["CONFIRMED"] },
	])
		expect(customerCommunicationReportRange.safeParse(invalid).success).toBe(
			false,
		);
});
