"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

export function CustomerImportRecovery({
	job,
	disabled,
	onSaved,
}: {
	job: { id: string; rows: Array<{ status: string; data: unknown }> };
	disabled: boolean;
	onSaved: () => Promise<unknown>;
}) {
	const trpc: ReturnType<typeof useTRPC> = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState<string | null>(null);
	const [preview, setPreview] = useState<{
		previewToken: string;
		total: number;
		valid: number;
		rows: Array<{
			rowId: string;
			recordNumber: number;
			errors: string[];
			data: unknown;
		}>;
	} | null>(null);
	const [error, setError] = useState<string | null>(null);
	const requestId = useRef<string>("");
	const busy = useRef(false);
	const source = job.rows.find((row) => row.status === "PENDING")?.data;
	const target =
		source &&
		typeof source === "object" &&
		!Array.isArray(source) &&
		"importTarget" in source &&
		source.importTarget === "PUBLIC"
			? "PUBLIC"
			: "PRIVATE";
	const groups = useQuery({
		...trpc.customerImport.poolGroups.queryOptions({ target }),
		enabled: open,
	});
	const read = useMutation(
		trpc.customerImport.remainingPreview.mutationOptions(),
	);
	const apply = useMutation(
		trpc.customerImport.remainingApply.mutationOptions(),
	);
	const oldGroup =
		source &&
		typeof source === "object" &&
		!Array.isArray(source) &&
		"poolGroupId" in source &&
		typeof source.poolGroupId === "string"
			? source.poolGroupId
			: null;
	const groupId =
		selected ??
		(groups.data?.groups.some((group) => group.id === oldGroup)
			? oldGroup
			: groups.data?.groups.length === 1
				? groups.data.groups[0]?.id
				: target === "PUBLIC"
					? groups.data?.defaultGroupId
					: null);
	const pending = read.isPending || apply.isPending;
	async function inspect() {
		if (busy.current || !groups.data || (groups.data.enabled && !groupId))
			return;
		busy.current = true;
		setError(null);
		setPreview(null);
		try {
			const result = await read.mutateAsync({
				jobId: job.id,
				poolGroupId: groups.data.enabled ? groupId : null,
			});
			requestId.current = crypto.randomUUID();
			setPreview(result);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			busy.current = false;
		}
	}
	async function confirm() {
		if (busy.current || !preview || !preview.valid) return;
		busy.current = true;
		setError(null);
		try {
			await apply.mutateAsync({
				jobId: job.id,
				poolGroupId: groups.data?.enabled ? groupId : null,
				requestId: requestId.current,
				previewToken: preview.previewToken,
				expectedValidRowIds: preview.rows
					.filter((row) => row.data)
					.map((row) => row.rowId),
			});
			await onSaved();
			setOpen(false);
			setPreview(null);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			busy.current = false;
		}
	}
	return (
		<>
			<Button
				variant="outline"
				disabled={disabled}
				onClick={() => {
					setPreview(null);
					setError(null);
					setSelected(null);
					setOpen(true);
				}}
			>
				{zh
					? localizeUiText(language, "重新预览剩余记录")
					: "Preview remaining records"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!pending) setOpen(value);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "恢复剩余导入")
								: "Recover remaining import"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"保留已导入记录，按当前配置重新核对剩余记录及联系人归属。确认后请继续执行原任务。",
									)
								: "Keep imported records and validate remaining records and contact links against current settings. Resume the original task after confirming."}
						</DialogDescription>
					</DialogHeader>
					{groups.isError && (
						<Alert>
							<AlertDescription>{groups.error.message}</AlertDescription>
							<Button onClick={() => void groups.refetch()}>
								{zh ? localizeUiText(language, "重试") : "Retry"}
							</Button>
						</Alert>
					)}
					{groups.data?.enabled && (
						<Select
							value={groupId ?? ""}
							disabled={pending}
							onValueChange={(value) => {
								setSelected(value);
								setPreview(null);
								setError(null);
							}}
						>
							<SelectTrigger
								aria-label={
									zh ? localizeUiText(language, "公海组") : "Pool group"
								}
							>
								<SelectValue
									placeholder={
										zh
											? localizeUiText(language, "选择公海组")
											: "Select pool group"
									}
								/>
							</SelectTrigger>
							<SelectContent>
								{groups.data.groups.map((group) => (
									<SelectItem key={group.id} value={group.id}>
										{group.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					)}
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<Button
						disabled={
							pending || !groups.data || (groups.data.enabled && !groupId)
						}
						onClick={() => void inspect()}
					>
						{zh ? localizeUiText(language, "重新预览") : "Preview"}
					</Button>
					{preview && (
						<>
							<p>
								{zh
									? localizeUiText(language, {
											parts: [
												"可继续 ",
												" 条，错误 ",
												" 条。确认后错误记录将标为失败，可下载错误报告。",
											],
											values: [preview.valid, preview.total - preview.valid],
										})
									: `${preview.valid} valid, ${preview.total - preview.valid} invalid. Confirming marks invalid records as failed; download their error report.`}
							</p>
							<SimpleTable
								density="settings"
								columns={[
									{
										header: zh ? localizeUiText(language, "记录号") : "Record",
									},
									{ header: zh ? localizeUiText(language, "错误") : "Errors" },
								]}
							>
								{preview.rows.map((row) => (
									<SimpleTableRow key={row.rowId}>
										<TableCell>{row.recordNumber}</TableCell>
										<TableCell>
											{row.errors.join("; ") ||
												(zh ? localizeUiText(language, "通过") : "Valid")}
										</TableCell>
									</SimpleTableRow>
								))}
							</SimpleTable>
							<Button
								disabled={pending || !preview.valid}
								onClick={() => void confirm()}
							>
								{zh
									? localizeUiText(language, "确认恢复原任务")
									: "Confirm recovery"}
							</Button>
						</>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
