"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

type Reason = RouterOutputs["customerSettings"]["poolReasons"]["rows"][number];

export function CustomerPoolReasons({
	read,
	manage,
}: {
	read: boolean;
	manage: boolean;
}) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [page, setPage] = useState(1);
	const [editing, setEditing] = useState<Reason | "new" | null>(null);
	const [removing, setRemoving] = useState<Reason | null>(null);
	const [name, setName] = useState("");
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const query = useQuery({
		...trpc.customerSettings.poolReasons.queryOptions({
			page,
			pageSize: 20,
			q: "",
		}),
		enabled: read,
	});
	const save = useMutation(
		trpc.customerSettings.savePoolReason.mutationOptions(),
	);
	const remove = useMutation(
		trpc.customerSettings.deletePoolReason.mutationOptions(),
	);
	const submit = async (deleting: boolean) => {
		if (
			lock.current ||
			!manage ||
			(deleting
				? !removing
				: !editing || !name.trim() || name.trim().length > 50)
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (deleting && removing)
				await remove.mutateAsync({
					id: removing.id,
					version: removing.version,
				});
			else if (editing === "new")
				await save.mutateAsync({ mode: "create", name: name.trim() });
			else if (editing)
				await save.mutateAsync({
					mode: "update",
					id: editing.id,
					version: editing.version,
					name: name.trim(),
				});
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.pathKey(),
			});
			if (deleting && query.data?.rows.length === 1 && page > 1)
				setPage(page - 1);
			if (!deleting && editing === "new")
				setPage(Math.floor((query.data?.total ?? 0) / 20) + 1);
			setEditing(null);
			setRemoving(null);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	const draft = () => (
		<SimpleTableRow key={editing === "new" ? "new" : editing?.id}>
			<TableCell>
				<form
					id={`${id}-form`}
					onSubmit={(event) => {
						event.preventDefault();
						void submit(false);
					}}
				>
					<Input
						aria-label={
							zh
								? localizeUiText(language, "移入公海原因名称")
								: "Release reason name"
						}
						value={name}
						placeholder={
							zh ? localizeUiText(language, "请输入") : "Enter a reason"
						}
						maxLength={50}
						disabled={!manage || working}
						onChange={(event) => setName(event.target.value)}
					/>
				</form>
			</TableCell>
			<TableCell>
				<Button
					type="submit"
					form={`${id}-form`}
					disabled={
						!manage || working || !name.trim() || name.trim().length > 50
					}
				>
					{working
						? zh
							? localizeUiText(language, "正在保存…")
							: "Saving…"
						: zh
							? localizeUiText(language, "保存")
							: "Save"}
				</Button>
				<Button
					type="button"
					variant="outline"
					disabled={working}
					onClick={(event) => {
						event.preventDefault();
						setEditing(null);
						setError(null);
					}}
				>
					{zh ? localizeUiText(language, "取消") : "Cancel"}
				</Button>
			</TableCell>
		</SimpleTableRow>
	);
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar
				actions={
					<Button
						type="button"
						disabled={
							!manage || working || editing !== null || removing !== null
						}
						onClick={(event) => {
							event.preventDefault();
							setName("");
							setEditing("new");
							setError(null);
						}}
					>
						{zh ? localizeUiText(language, "添加原因") : "Add reason"}
					</Button>
				}
			>
				<h2>
					{zh ? localizeUiText(language, "移入公海原因") : "Release reasons"}
				</h2>
			</SettingsActionBar>
			{query.isPending && (
				<p>
					{zh
						? localizeUiText(language, "正在读取移入公海原因…")
						: "Loading release reasons…"}
				</p>
			)}
			{query.isError && (
				<Alert>
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						type="button"
						variant="outline"
						disabled={query.isFetching || working}
						onClick={() => query.refetch()}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			)}
			{read && !query.isError && query.data && (
				<>
					<SimpleTable
						density="settings"
						columns={[
							{ header: zh ? localizeUiText(language, "原因") : "Reason" },
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{query.data.rows.map((row) =>
							editing !== null && editing !== "new" && editing.id === row.id ? (
								draft()
							) : (
								<SimpleTableRow key={row.id}>
									<TableCell>{row.name}</TableCell>
									<TableCell className="text-right">
										<SettingsRowActions>
											<Button
												type="button"
												variant="link"
												size="sm"
												disabled={
													!manage ||
													working ||
													editing !== null ||
													removing !== null
												}
												onClick={(event) => {
													event.preventDefault();
													setName(row.name);
													setEditing(row);
													setError(null);
												}}
											>
												{zh ? localizeUiText(language, "编辑") : "Edit"}
											</Button>
											<Button
												type="button"
												variant="destructive-link"
												size="sm"
												disabled={
													!manage ||
													working ||
													editing !== null ||
													removing !== null
												}
												onClick={(event) => {
													rememberTrigger(event.currentTarget);

													event.preventDefault();
													setRemoving(row);
													setError(null);
												}}
											>
												{zh ? localizeUiText(language, "删除") : "Delete"}
											</Button>
										</SettingsRowActions>
									</TableCell>
								</SimpleTableRow>
							),
						)}
						{editing === "new" && draft()}
						{!query.data.rows.length && editing === null && (
							<SimpleTableRow>
								<TableCell colSpan={2}>
									<SettingsEmpty>
										{zh ? localizeUiText(language, "暂无数据") : "No reasons"}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						)}
					</SimpleTable>

					{query.data.total > 20 && (
						<SettingsActionBar
							actions={
								<>
									<Button
										type="button"
										variant="outline"
										disabled={working || editing !== null || page <= 1}
										onClick={() => setPage(page - 1)}
									>
										{zh ? localizeUiText(language, "上一页") : "Previous"}
									</Button>
									<span>
										{page} / {Math.ceil(query.data.total / 20)}
									</span>
									<Button
										type="button"
										variant="outline"
										disabled={
											working ||
											editing !== null ||
											page * 20 >= query.data.total
										}
										onClick={() => setPage(page + 1)}
									>
										{zh ? localizeUiText(language, "下一页") : "Next"}
									</Button>
								</>
							}
						/>
					)}
				</>
			)}
			{error && !removing && (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			)}
			<Dialog
				open={removing !== null}
				onOpenChange={(open) => {
					if (!open && !working) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "删除移入公海原因")
								: "Delete release reason"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["确定删除“", "”？"],
										values: [removing?.name ?? ""],
									})
								: `Delete “${removing?.name ?? ""}”?`}
						</DialogDescription>
					</DialogHeader>
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={working}
							onClick={() => setRemoving(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							type="button"
							disabled={!manage || working}
							onClick={() => void submit(true)}
						>
							{working
								? zh
									? localizeUiText(language, "正在删除…")
									: "Deleting…"
								: zh
									? localizeUiText(language, "删除")
									: "Delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}
