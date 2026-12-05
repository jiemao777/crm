"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { useTRPC } from "@/lib/trpc/client";

export type SpecificationAxis = { specificationId: string; valueIds: string[] };

export function ProductSpecificationSelector({
	axes,
	disabled,
	onChange,
}: {
	axes: SpecificationAxis[];
	disabled: boolean;
	onChange: (axes: SpecificationAxis[]) => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const prefix = useId();
	const options = useInfiniteQuery({
		queryKey: [
			...trpc.products.specificationOptions.queryKey(),
			"creation-selector",
		],
		initialPageParam: 1,
		queryFn: ({ pageParam }) =>
			client.fetchQuery(
				trpc.products.specificationOptions.queryOptions({
					page: pageParam,
					pageSize: 100,
				}),
			),
		getNextPageParam: (last, pages) =>
			pages.reduce((count, entry) => count + entry.rows.length, 0) < last.total
				? pages.length + 1
				: undefined,
	});
	return (
		<FieldGroup>
			<FieldLabel>规格类型与规格值</FieldLabel>
			{options.isPending ? (
				<p>正在加载规格…</p>
			) : options.isError ? (
				<Alert>
					<AlertDescription>
						规格加载失败：{options.error.message}
						<Button
							type="button"
							variant="outline"
							disabled={disabled}
							onClick={() => void options.refetch()}
						>
							重新加载规格
						</Button>
					</AlertDescription>
				</Alert>
			) : options.data.pages.every((page) => page.rows.length === 0) ? (
				<p>暂无可用规格，请先在产品规格设置中添加。</p>
			) : (
				options.data.pages
					.flatMap((page) => page.rows)
					.map((specification) => (
						<Field key={specification.id}>
							<FieldLabel>{specification.name}</FieldLabel>
							{specification.values.map((value) => (
								<Field key={value.id} orientation="horizontal">
									<Checkbox
										id={`${prefix}-${value.id}`}
										checked={
											axes
												.find(
													(axis) => axis.specificationId === specification.id,
												)
												?.valueIds.includes(value.id) ?? false
										}
										disabled={disabled}
										onCheckedChange={(checked) => {
											const current = axes.find(
												(axis) => axis.specificationId === specification.id,
											);
											const values =
												checked === true
													? [...(current?.valueIds ?? []), value.id]
													: (current?.valueIds ?? []).filter(
															(id) => id !== value.id,
														);
											const next = current
												? axes.map((axis) =>
														axis.specificationId === specification.id
															? { ...axis, valueIds: values }
															: axis,
													)
												: [
														...axes,
														{
															specificationId: specification.id,
															valueIds: values,
														},
													];
											onChange(next.filter((axis) => axis.valueIds.length > 0));
										}}
									/>
									<FieldLabel htmlFor={`${prefix}-${value.id}`}>
										{value.name}
									</FieldLabel>
								</Field>
							))}
						</Field>
					))
			)}
			{options.hasNextPage && (
				<Button
					type="button"
					variant="outline"
					disabled={disabled || options.isFetchingNextPage}
					onClick={() => void options.fetchNextPage()}
				>
					加载更多规格
				</Button>
			)}
		</FieldGroup>
	);
}
