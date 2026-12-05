"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	CustomerCellEditScope,
	CustomerCellEditTrigger,
} from "@crm/ui/components/customer-cell-edit";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { filterOptionsByName, toggleSelection } from "@/lib/option-selection";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";

export function CustomerGroupEditor({
	companyId,
	groups,
	variant = "button",
}: {
	companyId: string;
	groups: { id: string; name: string }[];
	variant?: "button" | "cell";
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const permission = useRecordAccess("company", companyId);
	const access = useAccess();
	const canRead = access.can("company", "read") && permission.can("read");
	const canEdit =
		canRead && access.can("company", "update") && permission.can("update");
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState<string[]>([]);
	const [expected, setExpected] = useState<string[]>([]);
	const id = useId();
	const options = useQuery({
		...trpc.customerSettings.groupOptions.queryOptions(),
		enabled: open && canRead,
	});
	const save = useMutation(
		trpc.customerSettings.assignGroups.mutationOptions({
			onSuccess: async () => {
				await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
				setOpen(false);
				toast.success(
					zh
						? localizeUiText(language, "客户分组已更新")
						: "Customer groups updated",
				);
			},
			onError: async () => {
				await Promise.all([
					client.invalidateQueries({
						queryKey: trpc.companies.byId.queryKey({ id: companyId }),
					}),
					client.invalidateQueries({ queryKey: trpc.access.pathKey() }),
					client.invalidateQueries({
						queryKey: trpc.customerSettings.groupOptions.pathKey(),
					}),
				]);
			},
		}),
	);
	const reset = () => {
		const ids = groups.map((group) => group.id);
		setSelected(ids);
		setExpected(ids);
		setQuery("");
		save.reset();
	};
	const visibleGroups = filterOptionsByName(options.data ?? [], query);
	const label = !canRead
		? zh
			? localizeUiText(language, "分组不可读取")
			: "Groups unavailable"
		: groups.length
			? groups.map((group) => group.name).join("、")
			: zh
				? localizeUiText(language, "未分组")
				: "Ungrouped";
	const begin = () => {
		reset();
		setOpen(true);
	};
	const Scope = variant === "cell" ? CustomerCellEditScope : Fragment;
	return (
		<Scope>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!save.isPending) setOpen(value);
				}}
			>
				<DialogTrigger asChild>
					{variant === "cell" ? (
						<CustomerCellEditTrigger
							label={
								zh
									? localizeUiText(language, "编辑客户分组")
									: "Edit customer groups"
							}
							disabled={!canEdit}
							onClick={begin}
						>
							{canRead && groups.length === 0 ? "—" : label}
						</CustomerCellEditTrigger>
					) : (
						<Button
							variant="ghost"
							disabled={!canEdit}
							title={canEdit ? undefined : permission.reason}
							onClick={begin}
						>
							{label}
						</Button>
					)}
				</DialogTrigger>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "客户分组") : "Customer groups"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"选择客户所属分组；不勾选任何分组即为未分组。",
									)
								: "Select the groups for this customer. No selection means ungrouped."}
						</DialogDescription>
					</DialogHeader>
					{!canRead ? (
						<Alert>
							<AlertDescription>{permission.reason}</AlertDescription>
						</Alert>
					) : options.isPending ? (
						<p>
							{zh
								? localizeUiText(language, "正在读取分组…")
								: "Loading groups…"}
						</p>
					) : options.isError ? (
						<Alert>
							<AlertDescription>{options.error.message}</AlertDescription>
							<Button variant="outline" onClick={() => options.refetch()}>
								{zh ? localizeUiText(language, "重试") : "Retry"}
							</Button>
						</Alert>
					) : (
						<div className="flex flex-col gap-3">
							<Input
								value={query}
								onChange={(event) => setQuery(event.target.value)}
								placeholder={
									zh ? localizeUiText(language, "搜索分组") : "Search groups"
								}
								aria-label={
									zh ? localizeUiText(language, "搜索分组") : "Search groups"
								}
							/>
							<p className="text-muted-foreground">
								{zh
									? localizeUiText(language, {
											parts: ["已选 ", " 个分组"],
											values: [selected.length],
										})
									: `${selected.length} selected`}
							</p>
							{options.data?.length === 0 ? (
								<p>
									{zh
										? localizeUiText(
												language,
												"尚未配置分组，请联系客户配置管理员。",
											)
										: "No groups configured. Contact your customer settings administrator."}
								</p>
							) : visibleGroups.length === 0 ? (
								<p>
									{zh
										? localizeUiText(language, "没有匹配的分组。")
										: "No matching groups."}
								</p>
							) : (
								<FieldGroup className="max-h-64 overflow-y-auto pr-1">
									{visibleGroups.map((group) => (
										<Field key={group.id} orientation="horizontal">
											<Checkbox
												id={`${id}-${group.id}`}
												checked={selected.includes(group.id)}
												disabled={save.isPending || !canEdit}
												onCheckedChange={(checked) =>
													setSelected((current) =>
														toggleSelection(
															current,
															group.id,
															checked === true,
														),
													)
												}
											/>
											<FieldLabel htmlFor={`${id}-${group.id}`}>
												{group.name}
											</FieldLabel>
										</Field>
									))}
								</FieldGroup>
							)}
						</div>
					)}
					{save.isError && (
						<Alert>
							<AlertDescription>{save.error.message}</AlertDescription>
							<Button variant="outline" onClick={reset}>
								{zh
									? localizeUiText(language, "重新加载当前分组")
									: "Reload current groups"}
							</Button>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={save.isPending || selected.length === 0 || !canEdit}
							onClick={() => setSelected([])}
						>
							{zh ? localizeUiText(language, "清空") : "Clear"}
						</Button>
						<Button
							variant="outline"
							disabled={save.isPending}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								save.isPending ||
								options.isPending ||
								options.isError ||
								!canEdit
							}
							onClick={() => {
								if (!canEdit) return;
								save.mutate({
									companyId,
									groupIds: selected,
									expectedGroupIds: expected,
								});
							}}
						>
							{zh ? localizeUiText(language, "保存") : "Save"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</Scope>
	);
}
