"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	CustomerBatchDialogBody,
	CustomerBatchDialogContent,
} from "@crm/ui/components/customer-batch-dialog";
import { CustomerGroupTreePicker } from "@crm/ui/components/customer-group-tree-picker";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerGroupMove({
	companyIds,
	disabled,
	onPendingChange,
	onComplete,
	publicPool = false,
}: {
	companyIds: string[];
	disabled?: boolean;
	onPendingChange: (pending: boolean) => void;
	onComplete: () => void;
	publicPool?: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState<string>();
	const [targets, setTargets] = useState<string[]>([]);
	const lock = useRef(false);
	const permission = access.permission;
	const canMove = publicPool
		? !!permission &&
			(permission.enabled
				? grantScopes(permission.grants, "customer_pool", "read").includes(
						"all",
					) &&
					grantScopes(permission.grants, "customer_pool", "update").includes(
						"all",
					)
				: permission.systemRole === "owner" ||
					permission.systemRole === "admin")
		: access.can("company", "read") && access.can("company", "update");
	const options = useQuery({
		...(publicPool
			? trpc.customerPool.groupOptions
			: trpc.customerSettings.groupOptions
		).queryOptions(),
		enabled: open && canMove,
		staleTime: 0,
	});
	const save = useMutation(
		(publicPool
			? trpc.customerPool.moveGroups
			: trpc.customerSettings.moveGroups
		).mutationOptions({
			onMutate: () => onPendingChange(true),
			onSettled: () => {
				lock.current = false;
				onPendingChange(false);
			},
			onError: () => {
				void client.invalidateQueries(trpc.access.me.pathFilter());
			},
			onSuccess: async () => {
				await Promise.all([
					client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
					client.invalidateQueries({ queryKey: trpc.customerPool.pathKey() }),
				]);
				setOpen(false);
				onComplete();
				toast.success(
					zh
						? localizeUiText(language, "客户分组已更新")
						: "Customer groups updated",
				);
			},
		}),
	);
	const groups = !options.error ? options.data : undefined;
	const valid =
		selected === "ungrouped" ||
		!!groups?.some((group) => `group:${group.id}` === selected);
	return (
		<>
			<Button
				variant="outline"
				disabled={
					disabled || !canMove || !companyIds.length || companyIds.length > 200
				}
				onClick={() => {
					setTargets([...companyIds]);
					setSelected(undefined);
					save.reset();
					setOpen(true);
				}}
			>
				{zh ? localizeUiText(language, "移动至分组") : "Move to group"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!save.isPending) setOpen(value);
				}}
			>
				<CustomerBatchDialogContent kind="groups">
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, {
										parts: ["将 ", " 个客户移动至分组"],
										values: [targets.length],
									})
								: `Move ${targets.length} customers to group`}
						</DialogTitle>
						<DialogDescription className="sr-only">
							{zh
								? localizeUiText(
										language,
										"选择一个目标分组，将替换这些客户当前的分组；选择未分组将清空分组。",
									)
								: "Choose one target to replace the current groups. Ungrouped removes the current groups."}
						</DialogDescription>
					</DialogHeader>
					<CustomerBatchDialogBody>
						{options.isPending ? (
							<p>
								{zh
									? localizeUiText(language, "正在读取分组")
									: "Loading groups"}
							</p>
						) : null}
						{options.error ? (
							<Alert variant="destructive">
								<AlertDescription>
									{options.error.message}
									<Button
										variant="outline"
										onClick={() => void options.refetch()}
									>
										{zh ? localizeUiText(language, "重试分组") : "Retry groups"}
									</Button>
								</AlertDescription>
							</Alert>
						) : null}
						{save.error ? (
							<Alert variant="destructive">
								<AlertDescription>{save.error.message}</AlertDescription>
							</Alert>
						) : null}
						{groups ? (
							<CustomerGroupTreePicker
								surface="batch"
								groups={groups}
								value={selected}
								onValueChange={setSelected}
								disabled={save.isPending || !canMove}
								searchLabel={
									zh ? localizeUiText(language, "请输入分组") : "Search groups"
								}
								ungroupedLabel={
									zh ? localizeUiText(language, "未分组") : "Ungrouped"
								}
							/>
						) : null}
					</CustomerBatchDialogBody>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={save.isPending}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								!groups ||
								!valid ||
								save.isPending ||
								options.isFetching ||
								!canMove
							}
							onClick={() => {
								if (selected && valid && !lock.current && canMove) {
									lock.current = true;
									save.mutate({
										companyIds: targets,
										groupId:
											selected === "ungrouped" ? null : selected.slice(6),
									});
								}
							}}
						>
							{zh ? localizeUiText(language, "确定") : "Confirm"}
						</Button>
					</DialogFooter>
				</CustomerBatchDialogContent>
			</Dialog>
		</>
	);
}
