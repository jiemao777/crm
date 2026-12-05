"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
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
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerBulkTags({
	companyIds,
	disabled,
	onComplete,
	onPendingChange,
}: {
	companyIds: string[];
	disabled: boolean;
	onComplete: () => void;
	onPendingChange: (pending: boolean) => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [open, setOpen] = useState(false);
	const [targets, setTargets] = useState<string[]>([]);
	const [search, setSearch] = useState("");
	const [tags, setTags] = useState<string[]>([]);
	const [mode, setMode] = useState<"add" | "remove">("add");
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const submission = useRef(false);
	const options = useQuery({
		...trpc.customerSettings.tagOptions.queryOptions(),
		enabled: open,
	});
	const save = useMutation(
		trpc.customerSettings.applyBulkTags.mutationOptions(),
	);
	const allowed =
		access.can("company", "read") && access.can("company", "update");
	const busy = working || save.isPending;
	const visibleTags =
		options.data?.filter((tag) =>
			tag.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
		) ?? [];
	const submit = async () => {
		if (
			submission.current ||
			!allowed ||
			!options.isSuccess ||
			!tags.length ||
			!targets.length
		)
			return;
		setError(null);
		submission.current = true;
		setWorking(true);
		onPendingChange(true);
		try {
			await save.mutateAsync({ companyIds: targets, tagIds: tags, mode });
			await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
			setOpen(false);
			onComplete();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			submission.current = false;
			setWorking(false);
			onPendingChange(false);
		}
	};
	return (
		<>
			<Button
				variant="outline"
				disabled={disabled || busy || !allowed || !companyIds.length}
				onClick={() => {
					setTargets([...companyIds]);
					setTags([]);
					setSearch("");
					setMode("add");
					setError(null);
					save.reset();
					setOpen(true);
				}}
			>
				{zh ? localizeUiText(language, "设置标签") : "Set tags"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!busy) setOpen(value);
				}}
			>
				<CustomerBatchDialogContent kind="tags">
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, {
										parts: ["给 ", " 个客户修改标签"],
										values: [targets.length],
									})
								: `Edit tags for ${targets.length} customers`}
						</DialogTitle>
						<DialogDescription className="sr-only">
							{zh
								? localizeUiText(language, "添加或删除所选标签，保留其他标签。")
								: "Add or remove the selected tags while keeping other tags."}
						</DialogDescription>
					</DialogHeader>
					<CustomerBatchDialogBody>
						<RadioGroup
							value={mode}
							disabled={busy}
							onValueChange={(value) => {
								if (value === "add" || value === "remove") setMode(value);
							}}
						>
							<Field orientation="horizontal">
								<RadioGroupItem id={`${id}-add`} value="add" />
								<FieldLabel htmlFor={`${id}-add`}>
									{zh ? localizeUiText(language, "批量添加标签") : "Add tags"}
								</FieldLabel>
							</Field>
							<Field orientation="horizontal">
								<RadioGroupItem id={`${id}-remove`} value="remove" />
								<FieldLabel htmlFor={`${id}-remove`}>
									{zh
										? localizeUiText(language, "批量删除标签")
										: "Remove tags"}
								</FieldLabel>
							</Field>
						</RadioGroup>
						{options.isPending ? (
							<p>
								{zh
									? localizeUiText(language, "正在读取标签…")
									: "Loading tags…"}
							</p>
						) : options.isError ? (
							<Alert>
								<AlertDescription>{options.error.message}</AlertDescription>
								<Button
									variant="outline"
									onClick={() => void options.refetch()}
								>
									{zh ? localizeUiText(language, "重试") : "Retry"}
								</Button>
							</Alert>
						) : (
							<Popover>
								<PopoverTrigger asChild>
									<Button
										variant="outline"
										data-slot="customer-batch-tag-trigger"
										disabled={busy}
									>
										<span>
											{tags.length
												? options.data
														?.filter((tag) => tags.includes(tag.id))
														.map((tag) => tag.name)
														.join("、")
												: zh
													? localizeUiText(language, "请选择标签")
													: "Select tags"}
										</span>
										<ChevronDown />
									</Button>
								</PopoverTrigger>
								<PopoverContent
									align="start"
									data-slot="customer-batch-tag-options"
								>
									<Input
										aria-label={
											zh ? localizeUiText(language, "搜索标签") : "Search tags"
										}
										placeholder={
											zh ? localizeUiText(language, "搜索标签") : "Search tags"
										}
										value={search}
										onChange={(event) => setSearch(event.target.value)}
									/>
									<FieldGroup>
										{!options.data?.length && (
											<p>
												{zh
													? localizeUiText(language, "尚无可用标签。")
													: "No tags available."}
											</p>
										)}
										{Boolean(options.data?.length) && !visibleTags.length && (
											<p>
												{zh
													? localizeUiText(language, "没有匹配的标签。")
													: "No matching tags."}
											</p>
										)}
										{visibleTags.map((tag) => (
											<Field key={tag.id} orientation="horizontal">
												<Checkbox
													id={`${id}-${tag.id}`}
													checked={tags.includes(tag.id)}
													disabled={
														busy ||
														!allowed ||
														(!tags.includes(tag.id) && tags.length >= 100)
													}
													onCheckedChange={(checked) =>
														setTags((previous) =>
															checked === true
																? [...new Set([...previous, tag.id])]
																: previous.filter((entry) => entry !== tag.id),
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
								</PopoverContent>
							</Popover>
						)}
						{error && (
							<Alert>
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}
					</CustomerBatchDialogBody>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={busy || !allowed || !options.isSuccess || !tags.length}
							onClick={() => void submit()}
						>
							{busy
								? zh
									? localizeUiText(language, "正在保存…")
									: "Saving…"
								: zh
									? localizeUiText(language, "确定")
									: "Confirm"}
						</Button>
					</DialogFooter>
				</CustomerBatchDialogContent>
			</Dialog>
		</>
	);
}
