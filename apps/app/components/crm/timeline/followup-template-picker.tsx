"use client";

import Add from "@carbon/icons-react/es/Add";
import Document from "@carbon/icons-react/es/Document";
import TrashCan from "@carbon/icons-react/es/TrashCan";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { Spinner } from "@crm/ui/components/spinner";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function FollowupTemplatePicker({
	onInsert,
}: {
	onInsert: (body: string) => void;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const access = useAccess();
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [managing, setManaging] = useState(false);
	const [name, setName] = useState("");
	const [body, setBody] = useState("");
	const canRead = access.can("followup", "read");
	const canWrite = access.can("followup", "create");
	const canDelete = access.can("followup", "delete");
	const templates = useQuery({
		...trpc.activities.templateList.queryOptions({}),
		enabled: canRead,
	});
	const save = useMutation(
		trpc.activities.templateSave.mutationOptions({
			onSuccess: async () => {
				await templates.refetch();
				setName("");
				setBody("");
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const remove = useMutation(
		trpc.activities.templateDelete.mutationOptions({
			onSuccess: () => templates.refetch(),
			onError: (error) => toast.error(error.message),
		}),
	);
	if (!canRead) return null;
	const rows = templates.isError ? [] : (templates.data ?? []);
	return (
		<>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<Button
						variant="ghost"
						size="sm"
						className="h-5 gap-1 px-1 text-sm font-normal text-muted-foreground [&_svg]:size-3.5"
					>
						<Icon icon={Document} />
						{text("选择模板", "Choose template")}
					</Button>
				</PopoverTrigger>
				<PopoverContent size="fit" align="start">
					<div className="flex w-72 flex-col gap-2">
						{templates.isPending ? (
							<span className="flex items-center gap-2 text-muted-foreground">
								<Spinner /> {text("正在读取模板…", "Loading templates…")}
							</span>
						) : null}
						{templates.isError ? (
							<Button
								variant="outline"
								size="sm"
								onClick={() => void templates.refetch()}
							>
								{text("模板读取失败，重试", "Could not load templates. Retry")}
							</Button>
						) : null}
						{rows.length === 0 && !templates.isPending && !templates.isError ? (
							<p className="text-muted-foreground">
								{text("暂无跟进模板", "No follow-up templates")}
							</p>
						) : null}
						{rows.map((template) => (
							<div
								key={template.id}
								className="flex items-start justify-between gap-2"
							>
								<button
									type="button"
									className="min-w-0 flex-1 text-left"
									onClick={() => {
										onInsert(template.body);
										setOpen(false);
									}}
								>
									<span className="block truncate font-medium">
										{template.name}
									</span>
									<span className="line-clamp-2 text-muted-foreground">
										{template.body}
									</span>
								</button>
								{canDelete ? (
									<Button
										variant="ghost"
										size="icon-xs"
										disabled={remove.isPending}
										aria-label={`${text("删除模板：", "Delete template: ")}${template.name}`}
										onClick={() => remove.mutate({ id: template.id })}
									>
										<Icon icon={TrashCan} />
									</Button>
								) : null}
							</div>
						))}
						{canWrite ? (
							<Button
								variant="ghost"
								size="sm"
								onClick={() => {
									setManaging(true);
									setOpen(false);
								}}
							>
								<Icon icon={Add} data-icon="inline-start" />
								{text("管理模板", "Manage templates")}
							</Button>
						) : null}
					</div>
				</PopoverContent>
			</Popover>

			<Dialog open={managing} onOpenChange={setManaging}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{text("跟进模板", "Follow-up templates")}</DialogTitle>
						<DialogDescription>
							{text(
								"模板供整个工作区使用，插入到跟进内容后可继续编辑。",
								"Templates are shared with the workspace and can be edited after inserting.",
							)}
						</DialogDescription>
					</DialogHeader>
					<div className="flex flex-col gap-3">
						<Input
							value={name}
							onChange={(event) => setName(event.target.value)}
							placeholder={text("模板名称", "Template name")}
							maxLength={100}
							aria-label={text("模板名称", "Template name")}
						/>
						<Textarea
							value={body}
							onChange={(event) => setBody(event.target.value)}
							placeholder={text("模板内容", "Template body")}
							maxLength={4000}
							aria-label={text("模板内容", "Template body")}
						/>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setManaging(false)}
							disabled={save.isPending}
						>
							{text("关闭", "Close")}
						</Button>
						<Button
							disabled={
								save.isPending || name.trim() === "" || body.trim() === ""
							}
							onClick={() =>
								save.mutate({ name: name.trim(), body: body.trim() })
							}
						>
							{save.isPending ? <Spinner /> : null}
							{text("保存模板", "Save template")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</>
	);
}
