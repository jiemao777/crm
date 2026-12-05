"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useDeferredValue, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

type Customer = { id: string; name: string };
type TaskDefaults = {
	initialCompany?: Customer | null;
	initialSubject?: string;
	triggerLabel?: string;
};
export function WorkbenchCreateTask({
	initialCompany,
	initialSubject,
	triggerLabel,
}: TaskDefaults = {}) {
	const { language } = useLanguage();
	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const title = localizeUiText(language, "新建任务", "New task");
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (!saving) setOpen(next);
			}}
		>
			<DialogTrigger asChild>
				<Button size="sm" variant="outline">
					<Plus aria-hidden />
					{triggerLabel ?? title}
				</Button>
			</DialogTrigger>
			{open && (
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						<DialogDescription>
							{localizeUiText(
								language,
								"今天到期和已逾期的任务会出现在工作台。",
								"Tasks due today or overdue appear on your workbench.",
							)}
						</DialogDescription>
					</DialogHeader>
					<CreateForm
						initialCompany={initialCompany}
						initialSubject={initialSubject}
						onBusy={setSaving}
						onClose={() => setOpen(false)}
					/>
				</DialogContent>
			)}
		</Dialog>
	);
}
function CreateForm({
	initialCompany,
	initialSubject,
	onBusy,
	onClose,
}: TaskDefaults & {
	onBusy: (busy: boolean) => void;
	onClose: () => void;
}) {
	const { language, t } = useLanguage();
	const label = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const client = useQueryClient();
	const id = useId();
	const [company, setCompany] = useState<Customer | null>(
		initialCompany ?? null,
	);
	const [search, setSearch] = useState("");
	const q = useDeferredValue(search.trim());
	const companies = useQuery(
		trpc.companies.list.queryOptions({ q, scope: "all", pageSize: 20 }),
	);
	const rows =
		q === search.trim() && !companies.isError
			? (companies.data?.rows ?? [])
			: [];
	const [subject, setSubject] = useState(initialSubject ?? "");
	const [dueAt, setDueAt] = useState("");
	const saving = useRef(false);
	const create = useMutation(
		trpc.activities.create.mutationOptions({
			onSuccess: () => {
				void cache.activity();
				void client.invalidateQueries({
					queryKey: trpc.activities.customerTimeline.pathKey(),
				});
				toast.success(label("任务已创建", "Task created"));
				onClose();
			},
			onSettled: () => {
				saving.current = false;
				onBusy(false);
			},
		}),
	);
	const deadline = new Date(dueAt + "+08:00");
	const ready =
		company && subject.trim() && Number.isFinite(deadline.getTime());
	return (
		<form
			className="grid gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (!company || !ready || saving.current) return;
				saving.current = true;
				onBusy(true);
				create.mutate({
					type: "TASK",
					companyId: company.id,
					subject: subject.trim(),
					dueAt: deadline.toISOString(),
				});
			}}
		>
			<Field>
				<FieldLabel htmlFor={id}>{t("deal.customer")}</FieldLabel>
				<SearchableSelect
					id={id}
					label={t("deal.customer")}
					placeholder={t("deal.chooseCustomer")}
					searchLabel={t("order.searchCustomers")}
					emptyLabel={
						companies.error?.message ??
						(companies.isFetching
							? t("common.loading")
							: t("order.noMatchingCustomers"))
					}
					disabled={create.isPending}
					value={company?.id ?? ""}
					selectedLabel={company?.name}
					onSearchChange={setSearch}
					options={rows.map((row) => ({ value: row.id, label: row.name }))}
					onValueChange={(value) => {
						const row = rows.find((candidate) => candidate.id === value);
						if (row) setCompany({ id: row.id, name: row.name });
					}}
				/>
			</Field>
			<>
				<Field>
					<FieldLabel htmlFor={`${id}-task`}>
						{label("任务名称", "Task name")}
					</FieldLabel>
					<Input
						id={`${id}-task`}
						required
						value={subject}
						disabled={create.isPending}
						onChange={(event) => setSubject(event.target.value)}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor={`${id}-due`}>
						{label("截止时间（上海时间）", "Due at (Shanghai)")}
					</FieldLabel>
					<Input
						id={`${id}-due`}
						type="datetime-local"
						required
						value={dueAt}
						disabled={create.isPending}
						onChange={(event) => setDueAt(event.target.value)}
					/>
				</Field>
			</>
			{create.isError && (
				<p role="alert" className="text-sm text-destructive">
					{create.error.message}
				</p>
			)}
			<DialogFooter>
				<Button
					type="button"
					variant="outline"
					disabled={create.isPending}
					onClick={onClose}
				>
					{label("取消", "Cancel")}
				</Button>
				<Button type="submit" disabled={!ready || create.isPending}>
					{label("创建任务", "Create task")}
				</Button>
			</DialogFooter>
		</form>
	);
}
