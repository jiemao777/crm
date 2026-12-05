import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { CustomerScheduleSummary } from "../components/crm/customer-schedule-summary";

const now = new Date("2026-10-18T12:00:00.000Z");
const rows = [
	{
		id: "a",
		source: "NATIVE",
		title: "拜访 A",
		startsAt: "2026-10-20T06:00:00.000Z",
		endsAt: "2026-10-20T07:00:00.000Z",
		isAllDay: false,
	},
	{
		id: "b",
		source: "GOOGLE",
		title: "拜访 B",
		startsAt: "2026-10-21T00:00:00.000Z",
		endsAt: "2026-10-22T00:00:00.000Z",
		isAllDay: true,
	},
	{
		id: "c",
		source: "NATIVE",
		title: null,
		startsAt: "2026-10-22T06:00:00.000Z",
		endsAt: "2026-10-22T07:00:00.000Z",
		isAllDay: false,
	},
	{
		id: "d",
		source: "NATIVE",
		title: "拜访 D",
		startsAt: "2026-10-23T06:00:00.000Z",
		endsAt: "2026-10-23T07:00:00.000Z",
		isAllDay: false,
	},
];

const zh = (zhText: string) => zhText;
const en = (_zhText: string, enText: string) => enText;

function render(
	overrides: Partial<Parameters<typeof CustomerScheduleSummary>[0]> = {},
) {
	return renderToStaticMarkup(
		<CustomerScheduleSummary
			title="计划日程 (4)"
			rows={rows}
			language="zh"
			locale="zh-CN"
			onOpen={() => undefined}
			text={zh}
			now={now}
			{...overrides}
		/>,
	);
}

test("a long schedule list starts compact with three rows and an expand control", () => {
	const html = render();
	expect(html).toContain("拜访 A");
	expect(html).toContain("拜访 B");
	expect(html).toContain("未命名日程");
	expect(html).not.toContain("拜访 D");
	expect(html).toContain("展开全部 4 条");
	expect(html).toContain('aria-expanded="false"');
});

test("compact rows read as one date plus times, and all-day rows say so", () => {
	const html = render();
	expect(html).toContain("10月20日");
	expect(html).toContain("全天");
});

test("three or fewer schedules keep the card compact without a toggle", () => {
	const html = render({ rows: rows.slice(0, 2) });
	expect(html).toContain("拜访 A");
	expect(html).toContain("拜访 B");
	expect(html).not.toContain("展开全部");
	expect(html).not.toContain("Show all");
});

test("the english surface labels the toggle and the missing title", () => {
	const html = render({ language: "en", locale: "en-US", text: en });
	expect(html).toContain("Untitled schedule");
	expect(html).toContain("Show all 4");
	expect(html).toContain("All day");
});

test("only native schedules expose the detail action", () => {
	const html = render();
	expect(html).toContain("查看日程：拜访 A");
	expect(html).not.toContain("查看日程：拜访 B");
});
