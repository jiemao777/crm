"use client";

import {
	Bar,
	BarChart,
	CartesianGrid,
	Line,
	LineChart,
	XAxis,
	YAxis,
} from "recharts";
import {
	ChartContainer,
	ChartTooltip,
	ChartTooltipContent,
} from "@crm/ui/components/chart";

export type CustomerProductTrendRow = {
	period: string;
	values: Record<string, string>;
};

export function CustomerProductTrend({
	rows,
	series,
	view,
}: {
	rows: CustomerProductTrendRow[];
	series: { key: string; label: string }[];
	view: "line" | "vertical-bar" | "horizontal-bar";
}) {
	const config = Object.fromEntries(
		series.map((item, index) => [
			item.key,
			{ label: item.label, color: `var(--chart-${(index % 5) + 1})` },
		]),
	);
	const data = rows.map((row) => ({
		period: row.period,
		...Object.fromEntries(
			series.map((item) => [item.key, Number(row.values[item.key] ?? "0")]),
		),
	}));
	const horizontal = view === "horizontal-bar";
	const contents = (
		<>
			<CartesianGrid vertical={false} />
			<XAxis
				dataKey={horizontal ? undefined : "period"}
				type={horizontal ? "number" : "category"}
				tickLine={false}
				axisLine={false}
				minTickGap={32}
			/>
			<YAxis
				dataKey={horizontal ? "period" : undefined}
				type={horizontal ? "category" : "number"}
				tickLine={false}
				axisLine={false}
				width={88}
			/>
			<ChartTooltip
				content={
					<ChartTooltipContent
						formatter={(_value, name, item) => {
							const key = series.find((series) => series.key === name)?.key;
							return (
								<span>
									{key ? config[key]?.label : name}：
									{key
										? (rows.find((row) => row.period === item.payload?.period)
												?.values[key] ?? "0")
										: "—"}
								</span>
							);
						}}
					/>
				}
			/>
			{series.map((item, index) =>
				view === "line" ? (
					<Line
						key={item.key}
						name={item.key}
						dataKey={item.key}
						type="linear"
						stroke={`var(--color-${item.key})`}
						strokeWidth={2}
						strokeDasharray={index < 5 ? undefined : `${index + 2} 3`}
						dot={{ r: 3 }}
						isAnimationActive={false}
					/>
				) : (
					<Bar
						key={item.key}
						name={item.key}
						dataKey={item.key}
						fill={`var(--color-${item.key})`}
						isAnimationActive={false}
					/>
				),
			)}
		</>
	);
	return (
		<div data-slot="customer-product-chart">
		<ChartContainer className="h-60 w-full" config={config}>
			{view === "line" ? (
				<LineChart accessibilityLayer data={data}>
					{contents}
				</LineChart>
			) : (
				<BarChart
					accessibilityLayer
					data={data}
					layout={horizontal ? "vertical" : "horizontal"}
				>
					{contents}
				</BarChart>
			)}
		</ChartContainer>
            <ul data-slot="customer-product-legend">
                {series.map((item, index) => (
                    <li key={item.key}><span aria-hidden="true" style={{ backgroundColor: `var(--chart-${(index % 5) + 1})` }} /><span>{item.label}</span></li>
                ))}
            </ul>
        </div>
	);
}
