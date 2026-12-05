"use client";

import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess, useRecordAccess } from "@/lib/use-access";

export function CustomerScheduleComplete({
	companyId,
	scheduleId,
	version,
	recurring,
	allowed,
	onCompleted,
}: {
	companyId: string;
	scheduleId: string;
	version: number;
	recurring: boolean;
	allowed: boolean;
	onCompleted: () => void;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const cache = useQueryClient();
	const access = useAccess();
	const recordAccess = useRecordAccess("company", companyId);
	const [open, setOpen] = useState(false);
	const [error, setError] = useState("");
	const busy = useRef(false);
	const mutation = useMutation({
		...trpc.companies.completeSchedule.mutationOptions(),
		retry: false,
	});
	const canComplete =
		allowed &&
		access.can("followup", "update") &&
		access.can("company", "read") &&
		recordAccess.can("read");
	async function complete() {
		if (!canComplete || busy.current) return;
		busy.current = true;
		setError("");
		try {
			await mutation.mutateAsync({ companyId, scheduleId, version });
			setOpen(false);
			onCompleted();
			await cache.invalidateQueries({ queryKey: trpc.companies.pathKey() });
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			await Promise.all([
				access.retry(),
				cache.invalidateQueries({
					queryKey: trpc.access.recordPermissions.pathKey(),
				}),
				cache.invalidateQueries({
					queryKey: trpc.companies.scheduleDetail.pathKey(),
				}),
			]);
		} finally {
			busy.current = false;
		}
	}
	return (
		<>
			<Button
				disabled={!canComplete || mutation.isPending}
				onClick={() => {
					setError("");
					setOpen(true);
				}}
			>
				{recurring
					? zh
						? "完成整个重复日程"
						: "Complete recurring series"
					: zh
						? "完成日程"
						: "Complete schedule"}
			</Button>
			<AlertDialog
				open={open}
				onOpenChange={(value) => {
					if (!mutation.isPending) setOpen(value);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{zh ? "确认完成日程" : "Confirm schedule completion"}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{recurring
								? zh
									? "整个重复日程将标为完成，后续计划实例和提醒将停止。"
									: "The entire series will be completed; future occurrences and reminders will stop."
								: zh
									? "此日程将标为完成，并停止后续提醒。"
									: "This schedule will be completed and future reminders will stop."}
						</AlertDialogDescription>
					</AlertDialogHeader>
					{error && <p role="alert">{error}</p>}
					<AlertDialogFooter>
						<AlertDialogCancel disabled={mutation.isPending}>
							{zh ? "返回" : "Back"}
						</AlertDialogCancel>
						<Button
							disabled={!canComplete || mutation.isPending}
							onClick={() => void complete()}
						>
							{mutation.isPending
								? zh
									? "完成中…"
									: "Completing…"
								: zh
									? "确认完成"
									: "Confirm completion"}
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
