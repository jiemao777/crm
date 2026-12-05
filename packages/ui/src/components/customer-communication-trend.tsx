"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import {
	ChartContainer,
	ChartLegend,
	ChartLegendContent,
	ChartTooltip,
	ChartTooltipContent,
} from "@crm/ui/components/chart";

type Key = "followups" | "sentEmails" | "receivedEmails";
type Row = {
	period: string;
	followups: string;
	sentEmails: string;
	receivedEmails: string;
};

export function CustomerCommunicationTrend({
	rows,
	series,
}: {
	rows: Row[];
	series: { key: Key; label: string }[];
}) {
	const config = Object.fromEntries(
		series.map((item, index) => [
			item.key,
			{ label: item.label, color: `var(--chart-${index + 1})` },
		]),
	);
	return (
		<ChartContainer className="h-60 w-full" config={config}>
			<LineChart
				accessibilityLayer
				data={rows.map((row) => ({
					period: row.period,
					...Object.fromEntries(
						series.map((item) => [item.key, Number(row[item.key])]),
					),
				}))}
			>
				<CartesianGrid vertical={false} />
				<XAxis
					dataKey="period"
					tickLine={false}
					axisLine={false}
					minTickGap={32}
				/>
				<YAxis
					tickLine={false}
					axisLine={false}
					width={72}
					allowDecimals={false}
				/>
				<ChartTooltip
					content={
						<ChartTooltipContent
							formatter={(_value, name, item) => {
								const key = series.find((series) => series.key === name)?.key;
								const period = String(item.payload?.period ?? "");
								return (
									<span>
										{key ? config[key]?.label : name}：
										{key
											? (rows.find((row) => row.period === period)?.[key] ??
												"—")
											: "—"}
									</span>
								);
							}}
						/>
					}
				/>
				<ChartLegend content={<ChartLegendContent />} />
				{series.map((item) => (
					<Line
						key={item.key}
						name={item.key}
						dataKey={item.key}
						type="linear"
						stroke={`var(--color-${item.key})`}
						strokeWidth={2}
						dot={{ r: 3 }}
						isAnimationActive={false}
					/>
				))}
			</LineChart>
		</ChartContainer>
	);
}
