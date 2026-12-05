"use client";

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useRecordStack } from "./record-stack";

export function CompanyRecycleAction({
	companyId,
	name,
	onDeleted,
}: {
	companyId: string;
	name: string;
	onDeleted?: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const stack = useRecordStack();
	const [open, setOpen] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const request = useRef<{ version: number; id: string } | null>(null);
	const lock = useRef(false);
	const allowed =
		access.can("company", "delete") &&
		access.can("settings", "manage_recycle_bin");
	const state = useQuery({
		...trpc.customerRecycle.prepare.queryOptions({ companyId }),
		enabled: open && allowed,
		staleTime: 0,
	});
	const recycle = useMutation(trpc.customerRecycle.recycle.mutationOptions());
	async function confirm() {
		if (!allowed || !state.data || state.data.recycled || lock.current) return;
		lock.current = true;
		const version = state.data.expectedVersion;
		if (request.current?.version !== version)
			request.current = { version, id: crypto.randomUUID() };
		setError(null);
		try {
			await recycle.mutateAsync({
				companyId,
				expectedVersion: version,
				requestId: request.current.id,
			});
			request.current = null;
			setOpen(false);
			toast.success("客户已移入回收箱");
			await client.invalidateQueries();
			if (onDeleted) onDeleted();
			else stack.close();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : "回收失败，请重试");
		} finally {
			lock.current = false;
		}
	}
	return (
		<AlertDialog
			open={open}
			onOpenChange={(value) => {
				if (!recycle.isPending) {
					setOpen(value);
					setError(null);
				}
			}}
		>
			<AlertDialogTrigger asChild>
				<Button
					variant="outline"
					size="sm"
					disabled={!allowed}
					title={!allowed ? access.reason : undefined}
				>
					移入回收箱
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>回收「{name}」？</AlertDialogTitle>
					<AlertDialogDescription>
						客户及关联记录将从普通客户页面隐藏，可在客户回收箱恢复。
					</AlertDialogDescription>
				</AlertDialogHeader>
				{state.isPending && <p role="status">正在检查客户状态…</p>}
				{state.isError && (
					<>
						<p role="alert">{state.error.message}</p>
						<Button variant="outline" onClick={() => void state.refetch()}>
							重试
						</Button>
					</>
				)}
				{state.data?.recycled && (
					<p role="status">客户已在回收箱，请刷新页面。</p>
				)}
				{error && <p role="alert">{error}</p>}
				<AlertDialogFooter>
					<AlertDialogCancel disabled={recycle.isPending}>
						取消
					</AlertDialogCancel>
					<AlertDialogAction
						disabled={
							!allowed ||
							!state.data ||
							state.data.recycled ||
							recycle.isPending
						}
						onClick={(event) => {
							event.preventDefault();
							void confirm();
						}}
					>
						{recycle.isPending ? "正在回收…" : "确认回收"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
