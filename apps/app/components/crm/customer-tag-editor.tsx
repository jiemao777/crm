"use client";

import Add from "@carbon/icons-react/es/Add";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	CustomerCellEditScope,
	CustomerCellEditTrigger,
} from "@crm/ui/components/customer-cell-edit";
import { CustomerTag, CustomerTagList } from "@crm/ui/components/customer-tag";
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
import { Fragment, type ReactNode, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { filterOptionsByName, toggleSelection } from "@/lib/option-selection";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";

export function CustomerTagEditor({
	companyId,
	tags,
	display = "button",
}: {
	companyId: string;
	tags: { id: string; name: string; color?: string }[];
	display?: "button" | "chips" | "cell";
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
	const submitting = useRef(false);
	const id = useId();
	const options = useQuery({
		...trpc.customerSettings.tagOptions.queryOptions(),
		enabled: open && canRead,
	});
	const save = useMutation(
		trpc.customerSettings.assignTags.mutationOptions({
			onSettled: () => {
				submitting.current = false;
			},
			onSuccess: async () => {
				await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
				setOpen(false);
				toast.success(
					zh
						? localizeUiText(language, "客户标签已更新")
						: "Customer tags updated",
				);
			},
			onError: async () => {
				await Promise.all([
					client.invalidateQueries({
						queryKey: trpc.companies.byId.queryKey({ id: companyId }),
					}),
					client.invalidateQueries({ queryKey: trpc.access.pathKey() }),
					client.invalidateQueries({
						queryKey: trpc.customerSettings.tagOptions.pathKey(),
					}),
				]);
			},
		}),
	);
	const reset = () => {
		const ids = tags.map((tag) => tag.id);
		setSelected(ids);
		setExpected(ids);
		setQuery("");
		save.reset();
	};
	const visibleTags = filterOptionsByName(options.data ?? [], query);
	const editLabel = zh
		? localizeUiText(language, "编辑客户标签")
		: "Edit customer tags";
	const Scope = display === "cell" ? CustomerCellEditScope : Fragment;
	return (
		<Scope>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!save.isPending) setOpen(value);
				}}
			>
				<TagDialogTrigger display={display}>
					{display === "cell" ? (
						<CustomerCellEditTrigger
							label={editLabel}
							title={
								canRead && tags.length
									? tags.map((tag) => tag.name).join(zh ? "、" : ", ")
									: editLabel
							}
							disabled={!canEdit}
							onClick={() => {
								reset();
								setOpen(true);
							}}
						>
							{!canRead ? (
								zh ? (
									localizeUiText(language, "标签不可读取")
								) : (
									"Tags unavailable"
								)
							) : tags.length ? (
								<CustomerTagList
									max={3}
									tags={tags.map((tag) => ({ ...tag, color: tag.color ?? "" }))}
								/>
							) : (
								"—"
							)}
						</CustomerCellEditTrigger>
					) : display === "chips" ? (
						<>
							{!canRead ? (
								<span className="text-muted-foreground">
									{zh
										? localizeUiText(language, "标签不可读取")
										: "Tags unavailable"}
								</span>
							) : tags.length ? (
								tags.map((tag) => (
									<CustomerTag
										key={tag.id}
										name={tag.name}
										color={tag.color ?? ""}
									/>
								))
							) : canEdit ? null : (
								<span className="text-muted-foreground">—</span>
							)}
							{canEdit ? (
								tags.length ? (
									<Button
										variant="outline"
										size="icon-xs"
										aria-label={editLabel}
										title={editLabel}
										onClick={() => {
											reset();
											setOpen(true);
										}}
									>
										<Add />
									</Button>
								) : (
									<Button
										variant="link"
										size="sm"
										onClick={() => {
											reset();
											setOpen(true);
										}}
									>
										{zh ? localizeUiText(language, "添加标签") : "Add tag"}
									</Button>
								)
							) : null}
						</>
					) : (
						<Button
							variant="ghost"
							disabled={!canEdit}
							title={canEdit ? undefined : permission.reason}
							onClick={() => {
								reset();
								setOpen(true);
							}}
						>
							{!canRead
								? zh
									? localizeUiText(language, "标签不可读取")
									: "Tags unavailable"
								: tags.length
									? tags.map((tag) => tag.name).join("、")
									: zh
										? localizeUiText(language, "无标签")
										: "Untaged"}
						</Button>
					)}
				</TagDialogTrigger>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "客户标签") : "Customer tags"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"选择客户所属标签；不勾选任何标签即为无标签。",
									)
								: "Select tags for this customer. No selection means untagged."}
						</DialogDescription>
					</DialogHeader>
					{!canRead ? (
						<Alert>
							<AlertDescription>{permission.reason}</AlertDescription>
						</Alert>
					) : options.isPending ? (
						<p>
							{zh ? localizeUiText(language, "正在读取标签…") : "Loading tags…"}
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
									zh ? localizeUiText(language, "搜索标签") : "Search tags"
								}
								aria-label={
									zh ? localizeUiText(language, "搜索标签") : "Search tags"
								}
							/>
							<p className="text-muted-foreground">
								{zh
									? localizeUiText(language, {
											parts: ["已选 ", " 个标签"],
											values: [selected.length],
										})
									: `${selected.length} selected`}
							</p>
							{options.data?.length === 0 ? (
								<p>
									{zh
										? localizeUiText(language, "尚无可用标签。")
										: "No tags available."}
								</p>
							) : visibleTags.length === 0 ? (
								<p>
									{zh
										? localizeUiText(language, "没有匹配的标签。")
										: "No matching tags."}
								</p>
							) : (
								<FieldGroup className="max-h-64 overflow-y-auto pr-1">
									{visibleTags.map((tag) => (
										<Field key={tag.id} orientation="horizontal">
											<Checkbox
												id={`${id}-${tag.id}`}
												checked={selected.includes(tag.id)}
												disabled={save.isPending || !canEdit}
												onCheckedChange={(checked) =>
													setSelected((current) =>
														toggleSelection(current, tag.id, checked === true),
													)
												}
											/>
											<FieldLabel htmlFor={`${id}-${tag.id}`}>
												{tag.name}
												{tag.scope === "PRIVATE"
													? zh
														? localizeUiText(language, "（我的）")
														: " (mine)"
													: ""}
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
									? localizeUiText(language, "重新加载当前标签")
									: "Reload current tags"}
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
								if (!canEdit || submitting.current || !options.isSuccess)
									return;
								submitting.current = true;
								save.mutate({
									companyId,
									tagIds: selected,
									expectedTagIds: expected,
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

function TagDialogTrigger({
	display,
	children,
}: {
	display: string;
	children: ReactNode;
}) {
	return display === "chips" ? (
		children
	) : (
		<DialogTrigger asChild>{children}</DialogTrigger>
	);
}
