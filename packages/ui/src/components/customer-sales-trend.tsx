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

export function CustomerSalesTrend({
	rows,
	currency,
	label,
	integerTicks = false,
	view = "line",
}: {
	rows: { period: string; amount: string }[];
	currency: string;
	label: string;
	integerTicks?: boolean;
	view?: "line" | "vertical-bar" | "horizontal-bar";
}) {
	const horizontal = view === "horizontal-bar";
	const data = rows.map((row) => ({ ...row, amount: Number(row.amount) }));
	const contents = (
		<>
			<CartesianGrid vertical={false} />
			<XAxis
				dataKey={horizontal ? undefined : "period"}
				type={horizontal ? "number" : "category"}
				tickLine={false}
				axisLine={false}
				minTickGap={32}
				allowDecimals={!integerTicks}
			/>
			<YAxis
				dataKey={horizontal ? "period" : undefined}
				type={horizontal ? "category" : "number"}
				tickLine={false}
				axisLine={false}
				width={88}
				allowDecimals={!integerTicks}
			/>
			<ChartTooltip
				content={
					<ChartTooltipContent
						formatter={(_value, _name, item) => {
							const period = String(item.payload?.period ?? "");
							return (
								<span>
									{currency}{" "}
									{rows.find((row) => row.period === period)?.amount ?? "—"}
								</span>
							);
						}}
					/>
				}
			/>
			{view === "line" ? (
				<Line
					dataKey="amount"
					type="linear"
					stroke="var(--color-amount)"
					strokeWidth={2}
					isAnimationActive={false}
					dot={{ r: 3 }}
				/>
			) : (
				<Bar
					dataKey="amount"
					fill="var(--color-amount)"
					isAnimationActive={false}
				/>
			)}
		</>
	);
	return (
		<ChartContainer
			className="h-60 w-full"
			config={{ amount: { label, color: "var(--chart-1)" } }}
		>
			{view === "line" ? (
				<LineChart data={data} accessibilityLayer>
					{contents}
				</LineChart>
			) : (
				<BarChart
					data={data}
					layout={horizontal ? "vertical" : "horizontal"}
					accessibilityLayer
				>
					{contents}
				</BarChart>
			)}
		</ChartContainer>
	);
}
