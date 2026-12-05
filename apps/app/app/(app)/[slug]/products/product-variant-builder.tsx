"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";

export function ProductVariantBuilder({
	productId,
	version,
	onSaved,
	disabled,
	busy = false,
	onWorking,
}: {
	productId: string;
	version: number;
	onSaved: () => Promise<unknown>;
	disabled: boolean;
	busy?: boolean;
	onWorking: (working: boolean) => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const prefix = useId();
	const [selected, setSelected] = useState<Record<string, string[]>>({});
	const [page, setPage] = useState(1);
	const options = useInfiniteQuery({
		queryKey: [
			...trpc.products.specificationOptions.queryKey(),
			"builder",
			productId,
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
	const specifications =
		options.data?.pages.flatMap((entry) => entry.rows) ?? [];
	const axes = Object.entries(selected)
		.filter(([, values]) => values.length > 0)
		.map(([specificationId, valueIds]) => ({ specificationId, valueIds }));
	const total = axes.length
		? axes.reduce((count, axis) => count * axis.valueIds.length, 1)
		: 0;
	const preview = useQuery({
		...trpc.products.previewVariants.queryOptions({ productId, axes }),
		enabled: total > 0 && total <= 1000 && axes.length <= 32,
		staleTime: 0,
	});
	const save = useMutation({
		...trpc.products.createVariants.mutationOptions(),
		retry: false,
		onMutate: () => {
			onWorking(true);
			return undefined;
		},
		onSettled: () => onWorking(false),
		onSuccess: async () => {
			await client.invalidateQueries({
				queryKey: trpc.products.list.queryKey(),
			});
			await onSaved();
		},
	});
	return (
		<FieldGroup>
			<FieldLabel>设置规格</FieldLabel>
			{busy ? (
				<p>正在保存基本信息，请等待保存完成后再设置规格。</p>
			) : (
				disabled && (
					<p>基本信息有未保存的修改，请先保存基本信息，再设置规格。</p>
				)
			)}
			<p>选择规格值生成组合，最多 1000 个 SKU。</p>
			{options.isPending ? (
				<p>正在加载规格…</p>
			) : options.isError ? (
				<Alert>
					<AlertDescription>
						规格加载失败：{options.error.message}
						<Button variant="outline" onClick={() => void options.refetch()}>
							重试
						</Button>
					</AlertDescription>
				</Alert>
			) : specifications.length === 0 ? (
				<p>暂无可用规格，请先在产品规格设置中添加。</p>
			) : (
				specifications.map((specification) => (
					<Field key={specification.id}>
						<FieldLabel>{specification.name}</FieldLabel>
						{specification.values.map((value) => (
							<Field key={value.id} orientation="horizontal">
								<Checkbox
									id={`${prefix}-${value.id}`}
									checked={
										selected[specification.id]?.includes(value.id) ?? false
									}
									disabled={disabled || save.isPending || save.isSuccess}
									onCheckedChange={(checked) => {
										save.reset();
										setPage(1);
										setSelected((current) => ({
											...current,
											[specification.id]:
												checked === true
													? [...(current[specification.id] ?? []), value.id]
													: (current[specification.id] ?? []).filter(
															(id) => id !== value.id,
														),
										}));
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
					variant="outline"
					disabled={options.isFetchingNextPage || save.isPending}
					onClick={() => void options.fetchNextPage()}
				>
					加载更多规格
				</Button>
			)}
			{total > 1000 || axes.length > 32 ? (
				<Alert>
					<AlertDescription>
						规格组合超出支持范围，请减少所选规格值。
					</AlertDescription>
				</Alert>
			) : total === 0 ? (
				<p>请选择至少一个规格值。</p>
			) : preview.isPending ? (
				<p>正在预览规格组合…</p>
			) : preview.isError ? (
				<Alert>
					<AlertDescription>
						预览失败：{preview.error.message}
						<Button variant="outline" onClick={() => void preview.refetch()}>
							重新预览
						</Button>
					</AlertDescription>
				</Alert>
			) : (
				preview.data && (
					<Field>
						<FieldLabel>明细预览（{preview.data.total}）</FieldLabel>
						<SimpleTable columns={[{ header: "序号" }, { header: "规格" }]}>
							{preview.data.rows
								.slice((page - 1) * 50, page * 50)
								.map((row, index) => (
									<SimpleTableRow
										key={row.map((value) => value.valueId).join(":")}
									>
										<TableCell>{(page - 1) * 50 + index + 1}</TableCell>
										<TableCell>
											{row
												.map(
													(value) =>
														`${value.specificationName}：${value.valueName}`,
												)
												.join(" / ")}
										</TableCell>
									</SimpleTableRow>
								))}
						</SimpleTable>
						<Button
							variant="outline"
							disabled={page === 1}
							onClick={() => setPage((value) => value - 1)}
						>
							上一页
						</Button>
						<span>第 {page} 页</span>
						<Button
							variant="outline"
							disabled={page * 50 >= preview.data.total}
							onClick={() => setPage((value) => value + 1)}
						>
							下一页
						</Button>
					</Field>
				)
			)}
			{save.isError && (
				<Alert>
					<AlertDescription>
						保存未确认：{save.error.message}
						<Button
							variant="outline"
							disabled={disabled}
							onClick={() => {
								void onSaved();
								void options.refetch();
								void preview.refetch();
								save.reset();
							}}
						>
							重新加载
						</Button>
					</AlertDescription>
				</Alert>
			)}
			<Button
				disabled={
					disabled ||
					!preview.data ||
					preview.isFetching ||
					preview.isError ||
					total === 0 ||
					total > 1000 ||
					axes.length > 32 ||
					save.isPending ||
					save.isError ||
					save.isSuccess
				}
				onClick={() => {
					const first = preview.data?.rows[0];
					if (!first) return;
					save.mutate({
						productId,
						version,
						axes: axes.map((axis) => ({
							...axis,
							specificationVersion:
								first.find(
									(value) => value.specificationId === axis.specificationId,
								)?.specificationVersion ?? 0,
						})),
					});
				}}
			>
				{save.isPending ? "正在保存…" : "保存规格明细"}
			</Button>
		</FieldGroup>
	);
}
