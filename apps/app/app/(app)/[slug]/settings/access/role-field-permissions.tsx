"use client";

import {
	FIELD_ACTIONS,
	type FieldAction,
	type FieldObject,
	type FieldRules,
} from "@crm/db/customer-field-access";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { roleFieldText } from "./role-field-text";

export function RoleFieldPermissions({
	roleId,
	object,
}: {
	roleId: string;
	object: FieldObject;
}) {
	const [open, setOpen] = useState(false);
	const [revision, setRevision] = useState(0);
	const trpc = useTRPC();
	const { language } = useLanguage();
	const text = (zh: string, en: string) => roleFieldText(language, zh, en);
	const query = useQuery({
		...trpc.access.roleFieldPermissions.queryOptions({ roleId }),
		enabled: open,
		staleTime: 0,
	});
	return (
		<>
			<Button variant="outline" type="button" onClick={() => setOpen(true)}>
				{text("设置字段权限", "Field permissions")}
			</Button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent size="wide" scrollable>
					<DialogHeader>
						<DialogTitle>
							{object === "company"
								? text("设置客户字段权限", "Customer field permissions")
								: text("设置公海客户字段权限", "Public-pool field permissions")}
						</DialogTitle>
					</DialogHeader>
					{query.isPending ? (
						<p>{text("正在读取权限…", "Loading permissions…")}</p>
					) : query.isError ? (
						<p role="alert">{query.error.message}</p>
					) : query.data.available ? (
						<FieldMatrix
							key={`${roleId}:${query.data.version}:${query.data.roleVersion}:${object}:${revision}`}
							data={query.data}
							object={object}
							close={() => setOpen(false)}
							refresh={async () => {
								const result = await query.refetch();
								if (!result.isError) setRevision((value) => value + 1);
							}}
						/>
					) : (
						<p>
							{text(
								"字段权限迁移尚未应用，当前保留原有字段权限。",
								"The field policy migration is not installed. Existing field access is preserved.",
							)}
						</p>
					)}
				</DialogContent>
			</Dialog>
		</>
	);
}
function FieldMatrix({
	data,
	object,
	close,
	refresh,
}: {
	data: RouterOutputs["access"]["roleFieldPermissions"];
	object: FieldObject;
	close: () => void;
	refresh: () => Promise<unknown>;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => roleFieldText(language, zh, en);
	const trpc = useTRPC();
	const cache = useQueryClient();
	const id = useId();
	const [search, setSearch] = useState("");
	const [rules, setRules] = useState<FieldRules>(
		() =>
			Object.fromEntries(
				(["company", "customer_pool"] as const).map((object) => [
					object,
					Object.fromEntries(
						data.fields.map((field) => [
							field.key,
							data.rules
								? [
										...new Set([
											...(data.rules[object][field.key] ?? []),
											...(field.locked
												? (["read", "create", "update"] as FieldAction[])
												: []),
										]),
									]
								: [...FIELD_ACTIONS],
						]),
					),
				]),
			) as FieldRules,
	);
	const save = useMutation(
		trpc.access.saveRoleFieldPermissions.mutationOptions({
			onError: (error) => toast.error(error.message),
			onSuccess: async () => {
				await cache.invalidateQueries({ queryKey: trpc.access.pathKey() });
				close();
			},
		}),
	);
	const visible = data.fields.filter((field) =>
		`${field.name} ${field.english} ${field.key.startsWith("custom_") ? field.name : text(field.name, field.english)}`
			.toLowerCase()
			.includes(search.toLowerCase()),
	);
	const change = (keys: string[], action: FieldAction, checked: boolean) =>
		setRules((previous) => {
			const next = { ...previous, [object]: { ...previous[object] } };
			for (const key of keys) {
				if (
					data.fields.find((field) => field.key === key)?.locked &&
					action !== "export"
				)
					continue;
				let values = next[object][key] ?? [];
				values = checked
					? [
							...new Set([
								...values,
								action,
								...(action !== "read" ? ["read" as const] : []),
							]),
						]
					: action === "read"
						? []
						: values.filter((value) => value !== action);
				next[object][key] = values;
			}
			return next;
		});
	const actionLabels = {
		read: text("查看", "Read"),
		create: text("新建", "Create"),
		update: text("编辑", "Edit"),
		export: text("导出", "Export"),
	};
	return (
		<div className="flex flex-col gap-4">
			<p>
				{text(
					"多个角色按授权并集合并；未配置的旧角色保留完整权限。勾选编辑、新建或导出会同时勾选查看。",
					"Access is the union of roles. Legacy unconfigured roles remain unrestricted. Create, edit and export also require read access.",
				)}
			</p>
			<p>
				{text(
					"必填字段不能随意取消新建权限，否则会导致建档失败。",
					"Required fields must remain available when the role can create customers.",
				)}
			</p>
			<Input
				aria-label={text("搜索字段", "Search fields")}
				value={search}
				onChange={(event) => setSearch(event.target.value)}
			/>
			<div className="max-h-96 overflow-y-auto">
				<Table surface>
					<TableHeader>
						<TableRow>
							<TableHead>{text("字段", "Field")}</TableHead>
							{FIELD_ACTIONS.map((action) => {
								const editable = visible.filter(
									(field) => !field.locked || action === "export",
								);
								const count = editable.filter((field) =>
									rules[object][field.key]?.includes(action),
								).length;
								return (
									<TableHead key={action}>
										<label htmlFor={`${id}-all-${action}`}>
											<Checkbox
												id={`${id}-all-${action}`}
												disabled={save.isPending || !editable.length}
												checked={
													count && count === editable.length
														? true
														: count
															? "indeterminate"
															: false
												}
												onCheckedChange={(value) =>
													change(
														editable.map((field) => field.key),
														action,
														value === true,
													)
												}
											/>{" "}
											{actionLabels[action]}
										</label>
									</TableHead>
								);
							})}
						</TableRow>
					</TableHeader>
					<TableBody>
						{visible.length === 0 && (
							<TableRow>
								<TableCell
									colSpan={FIELD_ACTIONS.length + 1}
									className="py-6 text-center text-muted-foreground"
								>
									<span role="status">
										{text("没有匹配的字段", "No matching fields")}
									</span>
								</TableCell>
							</TableRow>
						)}
						{visible.map((field) => (
							<TableRow key={field.key}>
								<TableCell>
									{field.key.startsWith("custom_")
										? field.name
										: text(field.name, field.english)}
									{field.required ? " *" : ""}
								</TableCell>
								{FIELD_ACTIONS.map((action) => (
									<TableCell key={action}>
										<Checkbox
											aria-label={`${field.key.startsWith("custom_") ? field.name : text(field.name, field.english)} ${actionLabels[action]}`}
											checked={
												rules[object][field.key]?.includes(action) ?? false
											}
											disabled={
												save.isPending || (field.locked && action !== "export")
											}
											onCheckedChange={(value) =>
												change([field.key], action, value === true)
											}
										/>
									</TableCell>
								))}
							</TableRow>
						))}
					</TableBody>
				</Table>
			</div>
			<div className="flex flex-wrap justify-end gap-2">
				<Button variant="outline" disabled={save.isPending} onClick={close}>
					{text("取消", "Cancel")}
				</Button>
				<Button
					variant="outline"
					disabled={save.isPending}
					onClick={() => void refresh()}
				>
					{text("重新读取", "Reload")}
				</Button>
				<Button
					disabled={save.isPending}
					onClick={() =>
						save.mutate({
							roleId: data.roleId,
							roleVersion: data.roleVersion,
							version: data.version,
							rules,
						})
					}
				>
					{text("保存字段权限", "Save field permissions")}
				</Button>
			</div>
		</div>
	);
}
