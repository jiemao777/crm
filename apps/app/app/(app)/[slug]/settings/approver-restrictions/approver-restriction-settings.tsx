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
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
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
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";

type Draft = { approverId: string; submitterIds: string[]; version: number };

export function ApproverRestrictionSettings() {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [draft, setDraft] = useState<Draft | null>(null);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const query = useQuery(trpc.approverRestrictions.list.queryOptions());
	const refresh = () =>
		cache.invalidateQueries({ queryKey: trpc.approverRestrictions.pathKey() });
	const save = useMutation(
		trpc.approverRestrictions.save.mutationOptions({
			onSuccess: () => {
				setDraft(null);
				toast.success("审批人限制已保存");
			},
			onSettled: refresh,
		}),
	);
	const remove = useMutation(
		trpc.approverRestrictions.remove.mutationOptions({
			onSuccess: () => toast.success("已取消该审批人的限制"),
			onError: (error) => toast.error(error.message),
			onSettled: refresh,
		}),
	);

	if (query.isPending) return <p role="status">正在读取审批人限制…</p>;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					size="sm"
					variant="outline"
					onClick={() => void query.refetch()}
				>
					重试
				</Button>
			</Alert>
		);
	const { rows, members } = query.data;
	const restricted = new Set(rows.map((row) => row.approverId));
	const editing = draft
		? rows.find((row) => row.approverId === draft.approverId)
		: undefined;
	const approverChoices = members.filter(
		(member) => !restricted.has(member.id) || member.id === editing?.approverId,
	);

	return (
		<div className="grid min-w-0 gap-4">
			<SettingsNotice>
				设置后，该审批人只能审批所选提交人的销售订单、采购单和请款单。其他人提交单据时不能选他作审批人，已指派给他的其他人单据也不能由他审批。未设置限制的审批人不受影响，任何人都不能审批自己提交的单据。
			</SettingsNotice>
			<SettingsActionBar
				actions={
					<Button
						onClick={(event) => {
							rememberTrigger(event.currentTarget);
							save.reset();
							setDraft({ approverId: "", submitterIds: [], version: 0 });
						}}
					>
						新增限制
					</Button>
				}
			/>
			<Table density="settings" surface>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">审批人</TableHead>
						<TableHead scope="col">只能审批这些人提交的单据</TableHead>
						<TableHead scope="col" className="text-right">
							操作
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.length === 0 && (
						<TableRow>
							<TableCell colSpan={3}>
								<SettingsEmpty>暂无审批人限制</SettingsEmpty>
							</TableCell>
						</TableRow>
					)}
					{rows.map((row) => (
						<TableRow key={row.approverId}>
							<TableCell>{row.approverName}</TableCell>
							<TableCell className="whitespace-normal">
								{row.submitters.map((submitter) => submitter.name).join("、")}
							</TableCell>
							<TableCell className="text-right">
								<SettingsRowActions>
									<Button
										variant="link"
										size="sm"
										onClick={(event) => {
											rememberTrigger(event.currentTarget);
											save.reset();
											setDraft({
												approverId: row.approverId,
												submitterIds: row.submitters.map(({ id }) => id),
												version: row.version,
											});
										}}
									>
										编辑
									</Button>
									<Button
										variant="link"
										size="sm"
										disabled={remove.isPending}
										onClick={() =>
											remove.mutate({
												approverId: row.approverId,
												version: row.version,
											})
										}
									>
										取消限制
									</Button>
								</SettingsRowActions>
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
			<Dialog
				open={!!draft}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setDraft(null);
				}}
			>
				{draft && (
					<DialogContent scrollable onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>
								{draft.version ? "编辑审批人限制" : "新增审批人限制"}
							</DialogTitle>
							<DialogDescription>
								选择审批人，并勾选他可以审批的提交人。
							</DialogDescription>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								if (!save.isPending) save.mutate(draft);
							}}
						>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="restriction-approver">审批人</FieldLabel>
									<Select
										value={draft.approverId}
										disabled={!!draft.version}
										onValueChange={(approverId) =>
											setDraft({
												...draft,
												approverId,
												submitterIds: draft.submitterIds.filter(
													(id) => id !== approverId,
												),
											})
										}
									>
										<SelectTrigger id="restriction-approver">
											<SelectValue placeholder="选择审批人" />
										</SelectTrigger>
										<SelectContent>
											<SelectGroup>
												{approverChoices.map((member) => (
													<SelectItem key={member.id} value={member.id}>
														{member.name}
													</SelectItem>
												))}
											</SelectGroup>
										</SelectContent>
									</Select>
								</Field>
								<fieldset className="grid gap-2">
									<legend className="mb-2 text-sm font-medium">
										可以审批的提交人
									</legend>
									{members
										.filter((member) => member.id !== draft.approverId)
										.map((member) => (
											<Field key={member.id} orientation="horizontal">
												<Checkbox
													id={`restriction-submitter-${member.id}`}
													checked={draft.submitterIds.includes(member.id)}
													onCheckedChange={(checked) =>
														setDraft({
															...draft,
															submitterIds:
																checked === true
																	? [...draft.submitterIds, member.id]
																	: draft.submitterIds.filter(
																			(id) => id !== member.id,
																		),
														})
													}
												/>
												<FieldLabel
													htmlFor={`restriction-submitter-${member.id}`}
												>
													{member.name}
												</FieldLabel>
											</Field>
										))}
								</fieldset>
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
									取消
								</Button>
								<Button
									type="submit"
									disabled={
										save.isPending ||
										!draft.approverId ||
										draft.submitterIds.length === 0
									}
								>
									保存
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				)}
			</Dialog>
		</div>
	);
}
