"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	CustomerBatchDialogBody,
	CustomerBatchDialogContent,
} from "@crm/ui/components/customer-batch-dialog";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";
import { useRecordStack } from "./record-stack";

export function CustomerPoolRelease({
	companyId,
	onReleased,
}: {
	companyId: string;
	onReleased?: () => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const text = (zh: string, en: string) =>
		language === "en" ? en : localizeUiText(language, zh);
	const client = useQueryClient();
	const { close } = useRecordStack();
	const permission = useRecordAccess("company", companyId);
	const [open, setOpen] = useState(false);
	const [reasonId, setReasonId] = useState<string | null>(null);
	const request = useRef<{
		companyId: string;
		version: number;
		reasonId: string | null;
		requestId: string;
	} | null>(null);
	const locked = useRef(false);
	const options = useQuery({
		...trpc.companies.poolReleaseOptions.queryOptions({ id: companyId }),
		enabled: open && permission.can("release"),
		staleTime: 0,
	});
	const save = useMutation(
		trpc.companies.releaseToPool.mutationOptions({
			onSuccess: async () => {
				setOpen(false);
				if (onReleased) onReleased();
				else close();
				await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
				await client.invalidateQueries({ queryKey: trpc.access.pathKey() });
				toast.success(text("客户已移入公海", "Customer moved to public pool"));
			},
		}),
	);
	return (
		<>
			<Button
				type="button"
				variant="outline"
				disabled={!permission.can("release")}
				title={permission.can("release") ? undefined : permission.reason}
				onClick={() => {
					request.current = null;
					setReasonId(null);
					save.reset();
					setOpen(true);
				}}
			>
				{text("移入公海", "Move to public pool")}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!locked.current) setOpen(value);
				}}
			>
				<CustomerBatchDialogContent kind="pool-release">
					<DialogHeader>
						<DialogTitle>{text("移入公海", "Move to public pool")}</DialogTitle>
					</DialogHeader>
					<CustomerBatchDialogBody>
						<DialogDescription>
							{text(
								"客户将进入公海并清空负责人。请选择原因后确认。",
								"The customer will enter the public pool with no owner. Choose a reason to confirm.",
							)}
						</DialogDescription>
						{options.isPending ? (
							<p>
								{text("正在读取移入公海配置", "Loading public-pool settings")}
							</p>
						) : null}
						{options.error ? (
							<Alert variant="destructive">
								<AlertDescription>
									{options.error.message}
									<Button
										type="button"
										variant="outline"
										onClick={() => void options.refetch()}
									>
										{text("重试", "Retry")}
									</Button>
								</AlertDescription>
							</Alert>
						) : null}
						{options.data ? (
							<Field>
								<FieldLabel>
									{text("移入公海原因", "Reason")}
									{options.data.reasonRequired ? " *" : ""}
								</FieldLabel>
								<Select
									value={reasonId ?? "__none__"}
									disabled={save.isPending}
									onValueChange={(value) => {
										setReasonId(value === "__none__" ? null : value);
										request.current = null;
									}}
								>
									<SelectTrigger
										aria-label={
											options.data.reasonRequired
												? text("移入公海原因（必填）", "Reason (required)")
												: text("移入公海原因", "Reason")
										}
									>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="__none__">
											{text("请选择原因", "Select a reason")}
											{options.data.reasonRequired
												? text("（必填）", " (required)")
												: text("（可选）", " (optional)")}
										</SelectItem>
										{options.data.reasons.map((reason) => (
											<SelectItem key={reason.id} value={reason.id}>
												{reason.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
						) : null}
						{save.error ? (
							<Alert variant="destructive">
								<AlertDescription>{save.error.message}</AlertDescription>
							</Alert>
						) : null}
					</CustomerBatchDialogBody>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={save.isPending}
							onClick={() => setOpen(false)}
						>
							{text("取消", "Cancel")}
						</Button>
						<Button
							type="button"
							disabled={
								save.isPending ||
								options.isFetching ||
								!options.data ||
								!permission.can("release") ||
								(options.data.reasonRequired && !reasonId)
							}
							onClick={async () => {
								if (
									locked.current ||
									!options.data ||
									!permission.can("release") ||
									(options.data.reasonRequired && !reasonId)
								)
									return;
								locked.current = true;
								request.current ??= {
									companyId,
									version: options.data.version,
									reasonId,
									requestId: crypto.randomUUID(),
								};
								try {
									await save.mutateAsync(request.current);
								} catch {
								} finally {
									locked.current = false;
								}
							}}
						>
							{save.isPending
								? text("正在移入", "Moving")
								: text("确认移入公海", "Confirm move to public pool")}
						</Button>
					</DialogFooter>
				</CustomerBatchDialogContent>
			</Dialog>
		</>
	);
}
