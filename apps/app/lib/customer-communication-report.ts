import { z } from "zod";
import { customerSalesPeriods } from "./customer-sales-periods";

export const customerCommunicationReportRange = z
	.object({
		from: z.iso.datetime(),
		until: z.iso.datetime(),
		period: z.enum(["WEEK", "MONTH", "QUARTER", "YEAR"]),
		timezone: z
			.string()
			.min(1)
			.max(100)
			.refine((value) => {
				try {
					new Intl.DateTimeFormat("en", { timeZone: value });
					return true;
				} catch {
					return false;
				}
			}),
		weekStartsOn: z.union([
			z.number().int().min(0).max(6),
			z
				.string()
				.regex(/^[0-6]$/)
				.transform(Number),
		]),
	})
	.strict()
	.refine((value) => new Date(value.from) < new Date(value.until));

export type CommunicationReportRange = z.infer<
	typeof customerCommunicationReportRange
>;

export function customerCommunicationAuthorRows(
	authors: readonly {
		actorId: string | null;
		actorName: string | null;
		metric: string;
		count: string;
	}[],
	customerTotals: readonly {
		actorId: string | null;
		sentEmailCustomers: string;
		followupCustomers: string;
	}[],
) {
	const values = new Map<
		string | null,
		{
			actorId: string | null;
			actorName: string | null;
			sentEmails: bigint;
			followups: bigint;
		}
	>();
	for (const row of authors) {
		const value = values.get(row.actorId) ?? {
			actorId: row.actorId,
			actorName: row.actorName,
			sentEmails: BigInt(0),
			followups: BigInt(0),
		};
		if (row.metric === "EMAIL_OUTBOUND") value.sentEmails += BigInt(row.count);
		if (
			[
				"FOLLOWUP_NOTE",
				"FOLLOWUP_CALL",
				"FOLLOWUP_EMAIL",
				"FOLLOWUP_MEETING",
			].includes(row.metric)
		)
			value.followups += BigInt(row.count);
		values.set(row.actorId, value);
	}
	const customers = new Map(customerTotals.map((row) => [row.actorId, row]));
	return [...values.values()].map((row) => ({
		actorId: row.actorId,
		actorName: row.actorName,
		sentEmails: row.sentEmails.toString(),
		followups: row.followups.toString(),
		sentEmailCustomers: customers.get(row.actorId)?.sentEmailCustomers ?? "0",
		followupCustomers: customers.get(row.actorId)?.followupCustomers ?? "0",
	}));
}

export function customerCommunicationReportRows(
	range: CommunicationReportRange,
	trend: readonly { period: string; metric: string; count: string }[],
) {
	const values = new Map<
		string,
		{ period: string; sentEmails: bigint; followups: bigint }
	>();
	for (const row of trend) {
		const value = values.get(row.period) ?? {
			period: row.period,
			sentEmails: BigInt(0),
			followups: BigInt(0),
		};
		if (row.metric === "EMAIL_OUTBOUND") value.sentEmails += BigInt(row.count);
		if (
			[
				"FOLLOWUP_NOTE",
				"FOLLOWUP_CALL",
				"FOLLOWUP_EMAIL",
				"FOLLOWUP_MEETING",
			].includes(row.metric)
		)
			value.followups += BigInt(row.count);
		values.set(row.period, value);
	}
	const periods = customerSalesPeriods(
		range.from,
		range.until,
		range.timezone,
		range.period,
		range.weekStartsOn,
	);
	const keys = periods ?? [...values.keys()].sort();
	return keys.map((period) => ({
		period,
		sentEmails: (values.get(period)?.sentEmails ?? BigInt(0)).toString(),
		followups: (values.get(period)?.followups ?? BigInt(0)).toString(),
	}));
}

export function customerCommunicationTrendRows(
	range: CommunicationReportRange,
	trend: readonly { period: string; metric: string; count: string }[],
) {
	const incoming = new Map<string, bigint>();
	for (const row of trend)
		if (row.metric === "EMAIL_INBOUND")
			incoming.set(
				row.period,
				(incoming.get(row.period) ?? BigInt(0)) + BigInt(row.count),
			);
	return customerCommunicationReportRows(range, trend).map((row) => ({
		...row,
		receivedEmails: (incoming.get(row.period) ?? BigInt(0)).toString(),
	}));
}
