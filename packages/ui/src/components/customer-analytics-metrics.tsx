export function CustomerAnalyticsMetrics({
	items,
}: {
	items: ReadonlyArray<{ label: string; value: string | number }>;
}) {
	return (
		<dl data-slot="customer-analytics-metrics">
			{items.map((item) => (
				<div key={item.label}>
					<dt>{item.label}</dt>
					<dd>{item.value}</dd>
				</div>
			))}
		</dl>
	);
}
