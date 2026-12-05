"use client";

import {
	CustomerCellEditScope,
	CustomerCellEditTrigger,
} from "@crm/ui/components/customer-cell-edit";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Input } from "@crm/ui/components/input";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { filterOptionsByName } from "@/lib/option-selection";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";

const UNASSIGNED = "__unassigned_owner__";

type Owner = { id: string; name: string } | null;

export function useCustomerOwnerSave(companyId: string) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	return useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: async () => {
				await cache.company(companyId);
				toast.success(
					localizeUiText(language, "负责人已更新", "Owner updated"),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
}

export function useCustomerOwnerAccess(companyId: string) {
	const permission = useRecordAccess("company", companyId);
	return permission.can("update") && permission.can("assign");
}

export function CustomerOwnerOptions({
	owner,
	open,
	onSelect,
}: {
	owner: Owner;
	open: boolean;
	onSelect: (ownerId: string | null) => void;
}) {
	const { t, language } = useLanguage();
	const trpc = useTRPC();
	const [query, setQuery] = useState("");
	const users = useQuery({
		...trpc.users.list.queryOptions(),
		enabled: open,
	});
	const visible = filterOptionsByName(users.data ?? [], query);
	const search = localizeUiText(language, "搜索成员", "Search members");
	return (
		<>
			<div className="px-1 pb-1">
				<Input
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					onKeyDown={(event) => event.stopPropagation()}
					placeholder={search}
					aria-label={search}
				/>
			</div>
			{users.isPending ? (
				<div className="flex justify-center py-3">
					<Spinner />
				</div>
			) : users.isError ? (
				<p className="px-2 py-2 text-destructive">{users.error.message}</p>
			) : (
				<div className="max-h-64 overflow-y-auto">
					<DropdownMenuRadioGroup
						value={owner?.id ?? UNASSIGNED}
						onValueChange={(value) => {
							const ownerId = value === UNASSIGNED ? null : value;
							if (ownerId === (owner?.id ?? null)) return;
							onSelect(ownerId);
						}}
					>
						{query.trim() ? null : (
							<DropdownMenuRadioItem value={UNASSIGNED}>
								{t("common.unassigned")}
							</DropdownMenuRadioItem>
						)}
						{visible.map((user) => (
							<DropdownMenuRadioItem key={user.id} value={user.id}>
								{user.name}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
					{visible.length === 0 && query.trim() ? (
						<p className="px-2 py-2 text-muted-foreground">
							{localizeUiText(
								language,
								"没有匹配的成员",
								"No matching members",
							)}
						</p>
					) : null}
				</div>
			)}
		</>
	);
}

export function CustomerOwnerEditor({
	companyId,
	owner,
}: {
	companyId: string;
	owner: Owner;
}) {
	const { language } = useLanguage();
	const canEdit = useCustomerOwnerAccess(companyId);
	const [open, setOpen] = useState(false);
	const save = useCustomerOwnerSave(companyId);
	const label = localizeUiText(language, "编辑负责人", "Edit owner");
	return (
		<CustomerCellEditScope>
			<DropdownMenu open={open} onOpenChange={setOpen}>
				<DropdownMenuTrigger asChild disabled={!canEdit || save.isPending}>
					<CustomerCellEditTrigger
						label={label}
						disabled={!canEdit || save.isPending}
					>
						{save.isPending ? <Spinner /> : (owner?.name ?? "—")}
					</CustomerCellEditTrigger>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-56">
					<DropdownMenuLabel>{label}</DropdownMenuLabel>
					{open ? (
						<CustomerOwnerOptions
							owner={owner}
							open={open && canEdit}
							onSelect={(ownerId) =>
								save.mutate({ id: companyId, data: { ownerId } })
							}
						/>
					) : null}
				</DropdownMenuContent>
			</DropdownMenu>
		</CustomerCellEditScope>
	);
}
