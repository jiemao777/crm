import { expect, test } from "bun:test";
import {
	CustomerActivityYear,
	CustomerMailCard,
} from "@crm/ui/components/customer-activity";
import { renderToStaticMarkup } from "react-dom/server";
import {
	activityYears,
	attachmentSize,
	mergeActivityRows,
	newestMailFirst,
} from "../lib/customer-activity-groups";

test("mail order uses timestamps rather than backend array order and does not mutate data", () => {
	const input = [
		{ id: "old", sentAt: "2025-01-01T00:00:00Z" },
		{ id: "new", sentAt: "2026-01-01T00:00:00Z" },
	];
	expect(newestMailFirst(input).map((x) => x.id)).toEqual(["new", "old"]);
	expect(input[0]?.id).toBe("old");
	expect(newestMailFirst([...input].reverse()).map((x) => x.id)).toEqual([
		"new",
		"old",
	]);
});

test("year groups use the personal mail timezone across the year boundary", () => {
	const entries = [
		{ id: "a", createdAt: "2025-12-31T18:00:00Z" },
		{ id: "b", createdAt: "2025-06-01T00:00:00Z" },
	];
	expect(
		activityYears(entries, "Asia/Shanghai").map((x) => [
			x.year,
			x.entries.length,
		]),
	).toEqual([
		["2026", 1],
		["2025", 1],
	]);
	expect(
		activityYears(entries, "America/Los_Angeles").map((x) => x.year),
	).toEqual(["2025"]);
});

test("all-day meetings keep their stored calendar year", () => {
	const entry = {
		createdAt: "2026-02-01T00:00:00Z",
		calendarEvent: { isAllDay: true, startsAt: "2026-01-01T00:00:00Z" },
	};
	expect(activityYears([entry], "America/Los_Angeles")[0]?.year).toBe("2026");
});

test("occurredAt wins over createdAt and empty history invents no groups", () => {
	expect(
		activityYears(
			[
				{
					createdAt: "2026-01-01T00:00:00Z",
					occurredAt: "2024-01-01T00:00:00Z",
				},
			],
			"UTC",
		)[0]?.year,
	).toBe("2024");
	expect(activityYears([], "UTC")).toEqual([]);
});

test("messages interleave across threads and deduplicate before year grouping", () => {
	const rows = [
		{
			id: "mail:a",
			occurredAt: "2025-12-31T23:00:00Z",
			createdAt: "2025-12-31T23:00:00Z",
			thread: "one",
		},
		{
			id: "mail:b",
			occurredAt: "2026-02-01T00:00:00Z",
			createdAt: "2026-02-01T00:00:00Z",
			thread: "two",
		},
		{
			id: "mail:c",
			occurredAt: "2026-03-01T00:00:00Z",
			createdAt: "2026-03-01T00:00:00Z",
			thread: "one",
		},
	];
	const merged = mergeActivityRows([...rows, rows[0]!]);
	expect(merged.map((row) => row.id)).toEqual(["mail:c", "mail:b", "mail:a"]);
	expect(
		activityYears(merged, "UTC").map((group) => [
			group.year,
			group.entries.length,
		]),
	).toEqual([
		["2026", 2],
		["2025", 1],
	]);
	expect(rows[0]?.id).toBe("mail:a");
});

test("attachment byte sizes distinguish missing from zero", () => {
	expect(attachmentSize(null)).toBe("");
	expect(attachmentSize(0)).toBe("0 B");
	expect(attachmentSize(2048)).toBe("2.0 KB");
	expect(attachmentSize(1048576)).toBe("1.0 MB");
});

test("years expose native keyboard-accessible disclosure and honest loaded counts", () => {
	const html = renderToStaticMarkup(
		<CustomerActivityYear label="2026 · 已加载 2">
			<li>记录</li>
		</CustomerActivityYear>,
	);
	expect(html).toContain("<summary>2026 · 已加载 2</summary>");
	expect(html).toContain("<details");
	expect(html).toContain("<ul>");
});

test("mail cards escape subjects and do not claim unprovided tracking information", () => {
	const html = renderToStaticMarkup(
		<CustomerMailCard
			time="2026"
			direction="INBOUND"
			from="发件人"
			to="接收人"
			subject="<script>alert(1)</script>"
		>
			<p>摘要</p>
		</CustomerMailCard>,
	);
	expect(html).toContain("&lt;script&gt;");
	expect(html).not.toContain("<script>");
	expect(html).not.toContain("打开次数");
	expect(html).toContain('data-direction="INBOUND"');
});
