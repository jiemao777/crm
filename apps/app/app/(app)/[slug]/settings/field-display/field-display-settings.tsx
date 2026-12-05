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
import { Field, FieldLabel } from "@crm/ui/components/field";
import { SettingsRowActions } from "@crm/ui/components/settings-page";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

type Result = RouterOutputs["access"]["fieldDisplay"];
type Row =
	| { kind: "builtin"; field: Result["fields"][number] }
	| { kind: "custom"; field: Result["custom"][number] };

function EditField({
	row,
	onClose,
	onCloseAutoFocus,
}: {
	row: Row;
	onClose: () => void;
	onCloseAutoFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const queries = useQueryClient();
	const { language, t } = useLanguage();
	const visibleId = useId();
	const requiredId = useId();
	const [visible, setVisible] = useState(row.field.visible);
	const [required, setRequired] = useState(row.field.required);
	const [error, setError] = useState("");
	const field = row.field;
	const builtin = useMutation(trpc.access.saveBuiltinField.mutationOptions());
	const custom = useMutation(trpc.customerFields.save.mutationOptions());
	const pending = builtin.isPending || custom.isPending;
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const title =
		row.kind === "builtin"
			? text(row.field.name, row.field.english)
			: row.field.name;
	const canRequire = row.kind === "custom" || row.field.canRequire;
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !pending) onClose();
			}}
		>
			<DialogContent onCloseAutoFocus={onCloseAutoFocus}>
				<DialogHeader>
					<DialogTitle>{title}</DialogTitle>
					<DialogDescription>
						{text(
							"设置字段的全局可见和必填状态。",
							"Set workspace-wide visibility and requirement.",
						)}
					</DialogDescription>
				</DialogHeader>
				<form
					className="grid gap-4"
					onSubmit={async (event) => {
						event.preventDefault();
						setError("");
						try {
							if (row.kind === "builtin")
								await builtin.mutateAsync({
									key: row.field.key,
									version: field.version,
									visible,
									required,
								});
							else
								await custom.mutateAsync({ ...row.field, visible, required });
							await Promise.all([
								queries.invalidateQueries({
									queryKey: trpc.access.fieldDisplay.queryKey(),
								}),
								queries.invalidateQueries({
									queryKey: trpc.access.myFieldPermissions.queryKey(),
								}),
								queries.invalidateQueries({
									queryKey: trpc.customerFields.pathKey(),
								}),
								queries.invalidateQueries({
									queryKey: trpc.companies.pathKey(),
								}),
								queries.invalidateQueries({
									queryKey: trpc.contacts.pathKey(),
								}),
								queries.invalidateQueries({
									queryKey: trpc.customerExportJobs.pathKey(),
								}),
							]);
							onClose();
						} catch (failure) {
							setError(
								failure instanceof Error
									? failure.message
									: text("保存失败，请重试", "Could not save. Try again."),
							);
						}
					}}
				>
					<Field orientation="horizontal">
						<Checkbox
							id={visibleId}
							checked={visible}
							disabled={pending || (row.kind === "builtin" && required)}
							onCheckedChange={(value) => setVisible(value === true)}
						/>
						<FieldLabel htmlFor={visibleId}>
							{text("可见", "Visible")}
						</FieldLabel>
					</Field>
					<Field orientation="horizontal">
						<Checkbox
							id={requiredId}
							checked={required}
							disabled={
								pending || !canRequire || (row.kind === "builtin" && !visible)
							}
							onCheckedChange={(value) => setRequired(value === true)}
						/>
						<FieldLabel htmlFor={requiredId}>
							{text("必填", "Required")}
						</FieldLabel>
					</Field>
					{error && (
						<Alert variant="destructive">
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							type="button"
							disabled={pending}
							onClick={onClose}
						>
							{t("common.cancel")}
						</Button>
						<Button
							type="submit"
							disabled={
								pending ||
								(visible === field.visible && required === field.required)
							}
						>
							{t("common.save")}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

export function FieldDisplaySettings() {
	const trpc = useTRPC();
	const { language, t } = useLanguage();
	const lifecycle = useQuery(trpc.access.fieldDisplay.queryOptions());
	const [editing, setEditing] = useState<Row>();
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const yesNo = (value: boolean) =>
		value ? text("是", "Yes") : text("否", "No");
	if (lifecycle.isPending) return <p role="status">{t("common.loading")}</p>;
	if (lifecycle.isError)
		return (
			<Alert variant="destructive">
				<AlertDescription>{lifecycle.error.message}</AlertDescription>
				<Button variant="outline" onClick={() => void lifecycle.refetch()}>
					{t("common.retry")}
				</Button>
			</Alert>
		);
	const result = lifecycle.data;
	return (
		<Tabs defaultValue="company" className="min-w-0 gap-4">
			<SettingsTabs
				aria-label={t("nav.fieldDisplay")}
				previousLabel={text("向左滚动标签", "Scroll tabs left")}
				nextLabel={text("向右滚动标签", "Scroll tabs right")}
			>
				<TabsTrigger value="company">
					{text("公司信息", "Company information")}
				</TabsTrigger>
				<TabsTrigger value="contact">
					{text("联系信息", "Contact information")}
				</TabsTrigger>
			</SettingsTabs>
			{(["company", "contact"] as const).map((section) => (
				<TabsContent key={section} value={section} className="min-w-0">
					<Table density="settings" surface>
						<TableHeader>
							<TableRow>
								<TableHead scope="col">
									{text("字段名称", "Field name")}
								</TableHead>
								<TableHead scope="col">{text("必填", "Required")}</TableHead>
								<TableHead scope="col">{text("可见", "Visible")}</TableHead>
								<TableHead scope="col" className="text-right">
									{text("操作", "Actions")}
								</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{result.fields
								.filter((field) => field.section === section)
								.map((field) => (
									<TableRow key={field.key}>
										<TableCell>{text(field.name, field.english)}</TableCell>
										<TableCell>{yesNo(field.required)}</TableCell>
										<TableCell>{yesNo(field.visible)}</TableCell>
										<TableCell className="text-right">
											{field.editable ? (
												<SettingsRowActions>
													<Button
														variant="link"
														size="sm"
														disabled={!result.available}
														onClick={(event) => {
															rememberTrigger(event.currentTarget);
															setEditing({ kind: "builtin", field });
														}}
													>
														{text("编辑", "Edit")}
													</Button>
												</SettingsRowActions>
											) : (
												text("系统固定", "Fixed")
											)}
										</TableCell>
									</TableRow>
								))}
							{result.custom.map((field) => (
								<TableRow key={field.id}>
									<TableCell className="whitespace-normal wrap-anywhere">
										{field.name}{" "}
										<span className="text-muted-foreground">
											{text("自定义字段", "Custom field")}
										</span>
									</TableCell>
									<TableCell>{yesNo(field.required)}</TableCell>
									<TableCell>{yesNo(field.visible)}</TableCell>
									<TableCell className="text-right">
										<SettingsRowActions>
											<Button
												variant="link"
												size="sm"
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													setEditing({ kind: "custom", field });
												}}
											>
												{text("编辑", "Edit")}
											</Button>
										</SettingsRowActions>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</TabsContent>
			))}
			{editing && (
				<EditField
					row={editing}
					onClose={() => setEditing(undefined)}
					onCloseAutoFocus={restoreFocus}
				/>
			)}
		</Tabs>
	);
}
