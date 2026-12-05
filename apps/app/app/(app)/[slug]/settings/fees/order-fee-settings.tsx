"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsNotice,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { Textarea } from "@crm/ui/components/textarea";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";

type Draft = RouterInputs["orderFeeItems"]["save"];
const initial = { name: "", description: "", active: true, version: 0 };

export function OrderFeeSettings() {
	const { t, language } = useLanguage();
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [page, setPage] = useState(1);
	const [draft, setDraft] = useState<Draft | null>(null);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const query = useQuery(trpc.orderFeeItems.list.queryOptions({ page }));
	const save = useMutation(
		trpc.orderFeeItems.save.mutationOptions({
			onSuccess: (item) => {
				setDraft(null);
				toast.success(t("common.saved", { name: item.name }));
			},
			onSettled: () =>
				cache.invalidateQueries({ queryKey: trpc.orderFeeItems.pathKey() }),
		}),
	);
	const edit = (item: Draft) => {
		save.reset();
		setDraft(item);
	};

	if (query.isPending) return <p role="status">{t("common.loading")}</p>;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					size="sm"
					variant="outline"
					onClick={() => void query.refetch()}
				>
					{t("common.retry")}
				</Button>
			</Alert>
		);
	const { rows, total, pageSize, canManage } = query.data;
	const english = language === "en";
	const traditional = language === "zh-Hant";
	const labels = {
		previous: english ? "Previous" : traditional ? "上一頁" : "上一页",
		next: english ? "Next" : traditional ? "下一頁" : "下一页",
		page: english ? "Page" : traditional ? "頁碼" : "页码",
		jump: english ? "Go to" : "跳到",
		total: (total: string) =>
			english ? `${total} total` : `共 ${total} ${traditional ? "條" : "条"}`,
	};

	return (
		<div className="grid min-w-0 gap-4">
			<SettingsNotice>{t("orderFee.settingsHint")}</SettingsNotice>
			{canManage && (
				<SettingsActionBar
					actions={
						<Button
							onClick={(event) => {
								rememberTrigger(event.currentTarget);
								edit(initial);
							}}
						>
							{t("orderFee.createItem")}
						</Button>
					}
				/>
			)}
			<Table density="settings" surface>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">{t("orderFee.name")}</TableHead>
						<TableHead scope="col">{t("orderFee.document")}</TableHead>
						<TableHead scope="col">{t("orderFee.description")}</TableHead>
						<TableHead scope="col">{t("orderFee.status")}</TableHead>
						{canManage && (
							<TableHead scope="col" className="text-right">
								{t("orderFee.actions")}
							</TableHead>
						)}
					</TableRow>
				</TableHeader>
				<TableBody>
					{!rows.length && (
						<TableRow>
							<TableCell colSpan={canManage ? 5 : 4}>
								<SettingsEmpty>{t("orderFee.emptySettings")}</SettingsEmpty>
							</TableCell>
						</TableRow>
					)}
					{rows.map((row) => (
						<TableRow key={row.id}>
							<TableCell className="max-w-56 whitespace-normal wrap-anywhere">
								{row.name}
							</TableCell>
							<TableCell>{t("orderFee.salesOrder")}</TableCell>
							<TableCell className="max-w-80 whitespace-normal wrap-anywhere">
								{row.description ?? "—"}
							</TableCell>
							<TableCell>
								{t(row.active ? "orderFee.active" : "orderFee.inactive")}
							</TableCell>
							{canManage && (
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											size="sm"
											variant="link"
											onClick={(event) => {
												rememberTrigger(event.currentTarget);
												edit({ ...row, description: row.description ?? "" });
											}}
										>
											{t("common.edit")}
										</Button>
									</SettingsRowActions>
								</TableCell>
							)}
						</TableRow>
					))}
				</TableBody>
			</Table>
			{total > pageSize && (
				<TablePagination
					variant="pages"
					page={page}
					total={total}
					pageSize={pageSize}
					totalPages={Math.ceil(total / pageSize)}
					onPageChange={setPage}
					labels={labels}
				/>
			)}
			<Dialog
				open={canManage && !!draft}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setDraft(null);
				}}
			>
				{draft && (
					<DialogContent scrollable onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>
								{t(draft.id ? "orderFee.editItem" : "orderFee.createItem")}
							</DialogTitle>
							<DialogDescription>
								{t("orderFee.settingsHint")}
							</DialogDescription>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								if (!save.isPending && canManage) save.mutate(draft);
							}}
						>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="fee-name">
										{t("orderFee.name")}
									</FieldLabel>
									<Input
										id="fee-name"
										required
										maxLength={100}
										disabled={save.isPending}
										value={draft.name}
										onChange={(event) =>
											setDraft({ ...draft, name: event.target.value })
										}
									/>
								</Field>
								<Field>
									<FieldLabel>{t("orderFee.document")}</FieldLabel>
									<p className="text-sm">{t("orderFee.salesOrder")}</p>
								</Field>
								<Field>
									<FieldLabel htmlFor="fee-description">
										{t("orderFee.description")}
									</FieldLabel>
									<Textarea
										id="fee-description"
										maxLength={2000}
										disabled={save.isPending}
										value={draft.description}
										onChange={(event) =>
											setDraft({ ...draft, description: event.target.value })
										}
									/>
								</Field>
								<Field orientation="horizontal">
									<Checkbox
										id="fee-active"
										disabled={save.isPending}
										checked={draft.active}
										onCheckedChange={(active) =>
											setDraft({ ...draft, active: active === true })
										}
									/>
									<FieldLabel htmlFor="fee-active">
										{t("orderFee.enable")}
									</FieldLabel>
								</Field>
							</FieldGroup>
							{save.error && (
								<Alert variant="destructive">
									<AlertDescription>{save.error.message}</AlertDescription>
								</Alert>
							)}
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									disabled={save.isPending}
									onClick={() => setDraft(null)}
								>
									{t("common.cancel")}
								</Button>
								<Button type="submit" disabled={save.isPending}>
									{t("common.save")}
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				)}
			</Dialog>
		</div>
	);
}
