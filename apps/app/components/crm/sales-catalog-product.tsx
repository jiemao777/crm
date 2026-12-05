"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "@/lib/trpc/client";

export type SalesCatalogChoice = { id: string; code: string; name: string };

export function SalesCatalogProduct({
	product,
	onChoose,
}: {
	product: SalesCatalogChoice | null;
	onChoose: (product: SalesCatalogChoice | null) => void;
}) {
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const query = useQuery({
		...trpc.products.list.queryOptions({ q: search.trim(), pageSize: 20 }),
		enabled: open,
	});
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					type="button"
					size="sm"
					variant="outline"
					className="max-w-44 justify-start truncate"
					aria-label="关联目录产品"
				>
					{product ? product.code || product.name : "关联目录产品"}
				</Button>
			</PopoverTrigger>
			<PopoverContent align="start" className="w-80 space-y-2 p-2">
				<Input
					aria-label="搜索目录产品"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					placeholder="搜索产品名称或编码"
				/>
				{product && (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => {
							onChoose(null);
							setOpen(false);
						}}
					>
						解除关联
					</Button>
				)}
				{query.isPending ? (
					<p className="text-muted-foreground text-sm">正在加载产品…</p>
				) : null}
				{query.isError ? (
					<p className="text-destructive text-sm">{query.error.message}</p>
				) : null}
				{query.data?.rows.length === 0 ? (
					<p className="text-muted-foreground text-sm">无匹配产品</p>
				) : null}
				<div className="grid max-h-60 gap-1 overflow-y-auto">
					{(query.data?.rows ?? []).map((entry) => (
						<Button
							key={entry.id}
							type="button"
							size="sm"
							variant="ghost"
							className="justify-start overflow-hidden"
							onClick={() => {
								onChoose(entry);
								setOpen(false);
							}}
						>
							<span className="truncate">
								{entry.code} · {entry.name}
							</span>
						</Button>
					))}
				</div>
			</PopoverContent>
		</Popover>
	);
}
