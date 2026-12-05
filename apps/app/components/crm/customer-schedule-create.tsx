"use client";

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
import { Input } from "@crm/ui/components/input";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useDeferredValue, useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import {
	CustomerScheduleAttachments,
	type ScheduleAttachment,
} from "./customer-schedule-attachments";
import { CustomerScheduleEditorPreference } from "./customer-schedule-editor-preference";
import { CustomerScheduleParticipants } from "./customer-schedule-participants";
import {
	CustomerScheduleReminderSettings,
	reminderRows,
	reminderValues,
} from "./customer-schedule-reminder-settings";

export function CustomerScheduleCreate({
	companyId,
	companyName,
	initialDay,
	shanghaiTime,
	onCreated,
	open: controlledOpen,
	onOpenChange,
}: {
	companyId?: string;
	companyName?: string;
	initialDay?: string;
	shanghaiTime?: boolean;
	onCreated: (startsAt: string, allDay: boolean) => void;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const access = useAccess();
	const { language } = useLanguage();
	const [localOpen, setLocalOpen] = useState(false);
	const controlled = controlledOpen !== undefined;
	const open = controlled ? controlledOpen : localOpen;
	const setOpen = (value: boolean) => {
		if (controlled) onOpenChange?.(value);
		else setLocalOpen(value);
	};
	if (!access.can("followup", "create") || !access.permission) return null;
	return (
		<>
			{controlled ? null : (
				<Button variant="outline" size="sm" onClick={() => setOpen(true)}>
					{language === "zh"
						? companyId
							? "添加日程"
							: "新建日程"
						: "Add schedule"}
				</Button>
			)}
			{open && (
				<ScheduleEditorEntry
					companyId={companyId}
					companyName={companyName}
					initialDay={initialDay}
					shanghaiTime={shanghaiTime}
					userId={access.permission.userId}
					canAssign={access.can("followup", "assign")}
					onClose={() => setOpen(false)}
					onCreated={onCreated}
				/>
			)}
		</>
	);
}

function ScheduleEditorEntry(props: {
	companyId?: string;
	companyName?: string;
	initialDay?: string;
	shanghaiTime?: boolean;
	userId: string;
	canAssign: boolean;
	onClose: () => void;
	onCreated: (startsAt: string, allDay: boolean) => void;
	initial?: RouterOutputs["companies"]["scheduleDetail"];
	occurrenceIndex?: number;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const query = useQuery({
		...trpc.companies.scheduleEditorPreferences.queryOptions(),
		staleTime: 0,
		retry: false,
	});
	if (query.isPending || query.isError || !query.data)
		return (
			<>
				<p role={query.isError ? "alert" : "status"}>
					{language === "zh"
						? query.isError
							? "编辑偏好读取失败"
							: "正在读取编辑偏好"
						: query.isError
							? "Could not load editor preference"
							: "Loading editor preference"}
				</p>
				{query.isError && (
					<Button variant="outline" onClick={() => void query.refetch()}>
						{language === "zh" ? "重试" : "Retry"}
					</Button>
				)}
				<Button variant="outline" onClick={props.onClose}>
					{language === "zh" ? "取消" : "Cancel"}
				</Button>
			</>
		);
	return (
		<ScheduleForm {...props} defaultFullEditor={query.data.defaultFullEditor} />
	);
}

export function CustomerScheduleEdit({
	initial,
	occurrenceIndex,
	onClose,
	onSaved,
}: {
	initial: RouterOutputs["companies"]["scheduleDetail"];
	occurrenceIndex?: number;
	onClose: () => void;
	onSaved: () => void;
}) {
	const access = useAccess();
	if (!access.permission) return null;
	return (
		<ScheduleEditorEntry
			companyId={initial.companyId}
			companyName={initial.companyName}
			userId={access.permission.userId}
			canAssign={access.can("followup", "assign")}
			initial={initial}
			occurrenceIndex={occurrenceIndex}
			onClose={onClose}
			onCreated={onSaved}
		/>
	);
}

function ScheduleForm({
	companyId: fixedCompanyId,
	companyName,
	initialDay,
	shanghaiTime,
	userId,
	canAssign,
	onClose,
	onCreated,
	initial,
	defaultFullEditor = true,
	occurrenceIndex,
}: {
	companyId?: string;
	companyName?: string;
	initialDay?: string;
	shanghaiTime?: boolean;
	userId: string;
	canAssign: boolean;
	onClose: () => void;
	onCreated: (startsAt: string, allDay: boolean) => void;
	initial?: RouterOutputs["companies"]["scheduleDetail"];
	defaultFullEditor?: boolean;
	occurrenceIndex?: number;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const cache = useQueryClient();
	const access = useAccess();
	const [selectedCompany, setSelectedCompany] = useState<{
		id: string;
		name: string;
	} | null>(null);
	const companyId = fixedCompanyId ?? selectedCompany?.id;
	const recordAccess = useRecordAccess(
		"company",
		companyId ?? "",
		Boolean(companyId),
	);
	const canSave =
		access.can("company", "read") &&
		(!companyId || recordAccess.can("read")) &&
		access.can("followup", initial ? "update" : "create") &&
		(!initial || initial.canEdit);
	const id = useId();
	const [fullEditor, setFullEditor] = useState(defaultFullEditor);
	const [search, setSearch] = useState("");
	const q = useDeferredValue(search.trim());
	const matches = useQuery({
		...trpc.companies.list.queryOptions({ q, scope: "all", pageSize: 20 }),
		enabled: !fixedCompanyId && fullEditor,
	});
	const options =
		q === search.trim() && !matches.isError ? (matches.data?.rows ?? []) : [];
	const [title, setTitle] = useState(
		initial?.title ??
			(companyName ? `${zh ? "跟进客户：" : "Follow up: "}${companyName}` : ""),
	);
	const [description, setDescription] = useState(initial?.description ?? "");
	const [attachments, setAttachments] = useState<ScheduleAttachment[]>(
		initial?.attachments ?? [],
	);
	const [recurrenceMode, setRecurrenceMode] = useState<
		"NONE" | "DAY" | "WEEK" | "MONTH" | "CUSTOM"
	>(
		initial?.recurrence
			? initial.recurrence.interval === 1 && !initial.recurrence.until
				? initial.recurrence.unit
				: "CUSTOM"
			: "NONE",
	);
	const [recurrenceUnit, setRecurrenceUnit] = useState<
		"DAY" | "WEEK" | "MONTH"
	>(initial?.recurrence?.unit ?? "DAY");
	const [recurrenceInterval, setRecurrenceInterval] = useState(
		String(initial?.recurrence?.interval ?? 1),
	);
	const [recurrenceUntil, setRecurrenceUntil] = useState(
		initial?.recurrence?.until ?? "",
	);
	const [allDay, setAllDay] = useState(initial?.isAllDay ?? true);
	const [reminders, setReminders] = useState(() =>
		reminderRows(initial?.reminders ?? []),
	);
	const [start, setStart] = useState(() =>
		initial
			? formDate(initial.startsAt, initial.isAllDay)
			: (initialDay ?? localDay()),
	);
	const [end, setEnd] = useState(() =>
		initial
			? formDate(
					new Date(
						new Date(initial.endsAt).getTime() -
							(initial.isAllDay ? 86400000 : 0),
					).toISOString(),
					initial.isAllDay,
				)
			: (initialDay ?? localDay()),
	);
	const [error, setError] = useState("");
	const [checkingPermission, setCheckingPermission] = useState(false);
	const permissionCheckLock = useRef(false);
	async function refreshPermissions() {
		if (permissionCheckLock.current) return;
		permissionCheckLock.current = true;
		setCheckingPermission(true);
		try {
			const [current] = await Promise.all([
				access.retry(),
				cache.invalidateQueries({
					queryKey: trpc.access.recordPermissions.pathKey(),
				}),
			]);
			if (current.isError) throw current.error;
			setError("");
		} catch {
			setError(
				zh
					? "权限读取失败，请重试"
					: "Could not check permissions. Please retry.",
			);
		} finally {
			permissionCheckLock.current = false;
			setCheckingPermission(false);
		}
	}
	const [conflicted, setConflicted] = useState(false);
	const [participants, setParticipants] = useState([
		...(initial?.participants ?? [{ id: userId, name: zh ? "本人" : "Me" }]),
	]);
	const [receiptPending, setReceiptPending] = useState(false);
	const [uploadWorking, setUploadWorking] = useState(false);
	const request = useRef<RouterInputs["companies"]["createSchedule"] | null>(
		null,
	);
	const busy = useRef(false);
	const save = useMutation(trpc.companies.createSchedule.mutationOptions());
	const update = useMutation(trpc.companies.updateSchedule.mutationOptions());
	async function submit() {
		if (busy.current || conflicted || uploadWorking || !canSave) return;
		busy.current = true;
		setError("");
		try {
			if (!request.current) {
				if (
					recurrenceMode === "CUSTOM" &&
					(!Number.isInteger(Number(recurrenceInterval)) ||
						Number(recurrenceInterval) < 1 ||
						Number(recurrenceInterval) > 365)
				)
					throw new Error(
						zh
							? "重复间隔须为 1–365 的整数"
							: "Repeat interval must be an integer between 1 and 365",
					);
				const sameStart =
					!!initial &&
					allDay === initial.isAllDay &&
					start === formDate(initial.startsAt, initial.isAllDay);
				const sameEnd =
					!!initial &&
					allDay === initial.isAllDay &&
					end ===
						formDate(
							new Date(
								new Date(initial.endsAt).getTime() -
									(initial.isAllDay ? 86400000 : 0),
							).toISOString(),
							initial.isAllDay,
						);
				const startsAt = new Date(
					sameStart && initial
						? initial.startsAt
						: allDay
							? `${start}T00:00:00Z`
							: shanghaiTime
								? start + "+08:00"
								: start,
				);
				const endsAt = new Date(
					sameEnd && initial && !allDay
						? initial.endsAt
						: allDay
							? `${end}T00:00:00Z`
							: shanghaiTime
								? end + "+08:00"
								: end,
				);
				if (allDay) endsAt.setUTCDate(endsAt.getUTCDate() + 1);
				if (
					!title.trim() ||
					!participants.length ||
					!Number.isFinite(startsAt.getTime()) ||
					!Number.isFinite(endsAt.getTime()) ||
					endsAt <= startsAt
				)
					throw new Error(
						zh ? "请填写标题和有效的起止时间" : "Enter a title and valid dates",
					);
				request.current = {
					documentIds: attachments.map((document) => document.id),
					reminders: reminderValues(reminders, allDay, zh),
					companyId,
					requestId: crypto.randomUUID(),
					title: title.trim(),
					description: description.trim() || null,
					recurrence:
						recurrenceMode === "NONE"
							? null
							: {
									unit:
										recurrenceMode === "CUSTOM"
											? recurrenceUnit
											: recurrenceMode,
									interval:
										recurrenceMode === "CUSTOM"
											? Number(recurrenceInterval)
											: 1,
									until:
										recurrenceMode === "CUSTOM"
											? recurrenceUntil || null
											: null,
								},
					startsAt: startsAt.toISOString(),
					endsAt: endsAt.toISOString(),
					isAllDay: allDay,
					timezone:
						initial && sameStart && sameEnd
							? initial.timezone
							: shanghaiTime
								? "Asia/Shanghai"
								: Intl.DateTimeFormat().resolvedOptions().timeZone,
					participantIds: participants.map((row) => row.id),
				};
			}
			setReceiptPending(true);
			if (initial) {
				const { requestId: unused, ...fields } = request.current;
				void unused;
				await update.mutateAsync({
					...fields,
					companyId: initial.companyId,
					...(occurrenceIndex !== undefined
						? { occurrenceIndex, requestId: request.current.requestId }
						: {}),
					scheduleId: initial.id,
					version: initial.version,
				});
				await cache.invalidateQueries({
					queryKey: trpc.companies.scheduleDetail.queryKey({
						companyId: initial.companyId,
						scheduleId: initial.id,
					}),
				});
			} else await save.mutateAsync(request.current);
			await cache.invalidateQueries({
				queryKey: trpc.companies.schedules.queryKey(),
			});
			await cache.invalidateQueries({
				queryKey: trpc.companies.scheduleOccurrences.pathKey(),
			});
			void cache.invalidateQueries({
				queryKey: trpc.dashboard.agenda.pathKey(),
			});
			onCreated(request.current.startsAt, request.current.isAllDay ?? true);
			onClose();
		} catch (reason) {
			if (
				initial &&
				reason instanceof TRPCClientError &&
				reason.data?.code === "CONFLICT"
			)
				setConflicted(true);
			if (
				reason instanceof TRPCClientError &&
				[
					"BAD_REQUEST",
					"UNAUTHORIZED",
					"FORBIDDEN",
					"NOT_FOUND",
					"CONFLICT",
				].includes(reason.data?.code ?? "")
			) {
				request.current = null;
				setReceiptPending(false);
			}
			setError(
				reason instanceof Error
					? reason.message
					: zh
						? "保存失败，请重试"
						: "Could not save; retry",
			);
			if (
				reason instanceof TRPCClientError &&
				["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
					reason.data?.code ?? "",
				)
			) {
				await Promise.all([
					access.retry(),
					cache.invalidateQueries({
						queryKey: trpc.access.recordPermissions.pathKey(),
					}),
				]);
			}
		} finally {
			busy.current = false;
		}
	}
	const notesField = (
		<Field>
			<FieldLabel htmlFor={`${id}-description`}>
				{zh ? "备注" : "Notes"}
			</FieldLabel>
			<Textarea
				id={`${id}-description`}
				value={description}
				maxLength={20000}
				disabled={receiptPending}
				placeholder={zh ? "请输入内容，填写日程备注" : "Enter notes"}
				onChange={(event) => setDescription(event.target.value)}
			/>
		</Field>
	);
	return (
		<Dialog
			open
			onOpenChange={(value) => {
				if (!value && !receiptPending && !uploadWorking) onClose();
			}}
		>
			<DialogContent
				showCloseButton={!receiptPending && !uploadWorking}
				scrollable
			>
				<DialogHeader>
					<DialogTitle>
						{occurrenceIndex !== undefined
							? zh
								? "只修改本次日程"
								: "Edit this occurrence"
							: initial
								? zh
									? "编辑日程"
									: "Edit schedule"
								: zh
									? fixedCompanyId
										? "添加日程"
										: "新建日程"
									: "Add schedule"}
					</DialogTitle>
					<DialogDescription>
						{occurrenceIndex !== undefined
							? zh
								? "仅保存这一次的修改，其余重复日程沿用原规则。"
								: "Save changes to this occurrence. Other occurrences retain the original rule."
							: initial
								? zh
									? "修改此客户的计划日程"
									: "Edit this customer's planned schedule"
								: zh
									? fixedCompanyId
										? "创建关联此客户的计划日程"
										: "填写日程内容和时间，可在完整编辑中关联客户。"
									: fixedCompanyId
										? "Create a planned schedule for this customer"
										: "Enter a title and time. Link a customer in the full editor if needed."}
					</DialogDescription>
				</DialogHeader>
				<FieldGroup>
					{!allDay && (
						<p>
							{shanghaiTime
								? "上海时间（UTC+8）"
								: Intl.DateTimeFormat().resolvedOptions().timeZone}
						</p>
					)}
					<Field>
						<FieldLabel htmlFor={`${id}-title`}>
							{zh ? "标题" : "Title"}
						</FieldLabel>
						<Input
							id={`${id}-title`}
							value={title}
							maxLength={500}
							disabled={receiptPending}
							onChange={(event) => setTitle(event.target.value)}
						/>
					</Field>
					<Field orientation="horizontal">
						<Checkbox
							id={`${id}-all-day`}
							checked={allDay}
							disabled={receiptPending}
							onCheckedChange={(value) => {
								const next = value === true;
								setAllDay(next);
								setStart(next ? start.slice(0, 10) : `${start}T08:00`);
								setEnd(next ? end.slice(0, 10) : `${end}T18:00`);
							}}
						/>
						<FieldLabel htmlFor={`${id}-all-day`}>
							{zh ? "全天" : "All day"}
						</FieldLabel>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-start`}>
							{zh ? "开始" : "Starts"}
						</FieldLabel>
						<Input
							id={`${id}-start`}
							type={allDay ? "date" : "datetime-local"}
							value={start}
							disabled={receiptPending}
							onChange={(event) => setStart(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${id}-end`}>
							{zh ? "结束" : "Ends"}
						</FieldLabel>
						<Input
							id={`${id}-end`}
							type={allDay ? "date" : "datetime-local"}
							value={end}
							disabled={receiptPending}
							onChange={(event) => setEnd(event.target.value)}
						/>
					</Field>
					{fullEditor && (
						<>
							<Field>
								<FieldLabel htmlFor={`${id}-repeat`}>
									{zh ? "周期性日程" : "Recurrence"}
								</FieldLabel>
								<Select
									value={recurrenceMode}
									disabled={receiptPending || occurrenceIndex !== undefined}
									onValueChange={(value) => {
										if (
											value === "NONE" ||
											value === "DAY" ||
											value === "WEEK" ||
											value === "MONTH" ||
											value === "CUSTOM"
										)
											setRecurrenceMode(value);
									}}
								>
									<SelectTrigger id={`${id}-repeat`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="NONE">
											{zh ? "不设置" : "Does not repeat"}
										</SelectItem>
										<SelectItem value="DAY">{zh ? "每天" : "Daily"}</SelectItem>
										<SelectItem value="WEEK">
											{zh ? "每周" : "Weekly"}
										</SelectItem>
										<SelectItem value="MONTH">
											{zh ? "每月" : "Monthly"}
										</SelectItem>
										<SelectItem value="CUSTOM">
											{zh ? "自定义" : "Custom"}
										</SelectItem>
									</SelectContent>
								</Select>
							</Field>
							{recurrenceMode === "CUSTOM" ? (
								<>
									<Field>
										<FieldLabel htmlFor={`${id}-repeat-interval`}>
											{zh ? "自定义周期" : "Custom interval"}
										</FieldLabel>
										<Input
											id={`${id}-repeat-interval`}
											type="number"
											min={1}
											max={365}
											step={1}
											value={recurrenceInterval}
											disabled={receiptPending}
											onChange={(event) =>
												setRecurrenceInterval(event.target.value)
											}
										/>
									</Field>
									<Field>
										<FieldLabel htmlFor={`${id}-repeat-unit`}>
											{zh ? "周期单位" : "Repeat unit"}
										</FieldLabel>
										<Select
											value={recurrenceUnit}
											disabled={receiptPending}
											onValueChange={(value) => {
												if (
													value === "DAY" ||
													value === "WEEK" ||
													value === "MONTH"
												)
													setRecurrenceUnit(value);
											}}
										>
											<SelectTrigger id={`${id}-repeat-unit`}>
												<SelectValue />
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="DAY">
													{zh ? "天" : "Days"}
												</SelectItem>
												<SelectItem value="WEEK">
													{zh ? "周" : "Weeks"}
												</SelectItem>
												<SelectItem value="MONTH">
													{zh ? "月" : "Months"}
												</SelectItem>
											</SelectContent>
										</Select>
									</Field>
									<Field>
										<FieldLabel htmlFor={`${id}-repeat-until`}>
											{zh
												? "重复结束日期（留空为无结束日期）"
												: "Repeat until (blank for no end date)"}
										</FieldLabel>
										<Input
											id={`${id}-repeat-until`}
											type="date"
											value={recurrenceUntil}
											disabled={receiptPending}
											onChange={(event) =>
												setRecurrenceUntil(event.target.value)
											}
										/>
									</Field>
								</>
							) : null}
						</>
					)}
					{companyId ? (
						<CustomerScheduleAttachments
							remarks={notesField}
							companyId={companyId}
							selected={attachments}
							onChange={setAttachments}
							disabled={receiptPending || uploadWorking}
							uploadAllowed={!receiptPending}
							onWorkingChange={setUploadWorking}
						/>
					) : (
						notesField
					)}
					{fullEditor && (
						<>
							<CustomerScheduleReminderSettings
								rows={reminders}
								onChange={setReminders}
								allDay={allDay}
								disabled={receiptPending}
								zh={zh}
							/>
							<Field>
								<FieldLabel htmlFor={`${id}-company`}>
									{zh ? "关联客户" : "Linked customer"}
								</FieldLabel>
								{fixedCompanyId ? (
									<Input
										id={`${id}-company`}
										value={companyName ?? ""}
										disabled
										readOnly
									/>
								) : (
									<SearchableSelect
										id={id + "-company"}
										label={zh ? "关联客户" : "Linked customer"}
										value={selectedCompany?.id ?? ""}
										selectedLabel={selectedCompany?.name}
										disabled={
											receiptPending || uploadWorking || attachments.length > 0
										}
										placeholder={zh ? "不关联客户" : "No linked customer"}
										searchLabel={zh ? "搜索客户" : "Search customers"}
										onSearchChange={setSearch}
										emptyLabel={
											matches.error?.message ??
											(zh ? "暂无匹配客户" : "No matching customers")
										}
										options={[
											{
												value: "",
												label: zh ? "不关联客户" : "No linked customer",
											},
											...options.map((r) => ({ value: r.id, label: r.name })),
										]}
										onValueChange={(value) => {
											setSelectedCompany(
												options.find((r) => r.id === value) ?? null,
											);
											setParticipants([
												{ id: userId, name: zh ? "本人" : "Me" },
											]);
										}}
									/>
								)}
							</Field>
							<CustomerScheduleParticipants
								key={companyId ?? "personal"}
								companyId={companyId}
								selected={participants}
								onChange={setParticipants}
								disabled={receiptPending}
								canAssign={canAssign}
							/>
							<CustomerScheduleEditorPreference
								disabled={receiptPending || uploadWorking}
							/>
						</>
					)}
					<Button
						type="button"
						variant="outline"
						disabled={receiptPending || uploadWorking}
						onClick={() => setFullEditor(!fullEditor)}
					>
						{zh
							? fullEditor
								? "简洁编辑"
								: "完整编辑"
							: fullEditor
								? "Compact editor"
								: "Full editor"}
					</Button>
					{!fullEditor && (
						<p>
							{zh
								? "完整编辑中的周期、提醒和参与人设置会保留。"
								: "Recurrence, reminders and participants are retained when switching modes."}
						</p>
					)}
					{error && <p role="alert">{error}</p>}
					{!canSave && (
						<>
							<p role="status">
								{access.can("company", "read") &&
								access.can("followup", initial ? "update" : "create")
									? recordAccess.reason
									: access.reason}
							</p>
							<Button
								variant="outline"
								disabled={checkingPermission}
								onClick={() => void refreshPermissions()}
							>
								{checkingPermission
									? zh
										? "正在检查权限…"
										: "Checking permissions…"
									: zh
										? "重新检查权限"
										: "Check permissions again"}
							</Button>
						</>
					)}
					{conflicted && (
						<>
							<p>
								{zh
									? "日程已被修改。当前输入仍保留；返回最新详情后重新编辑，会舍弃本次未保存的修改。"
									: "The schedule changed. Your input is preserved here. Returning to the latest details discards these unsaved edits."}
							</p>
							<Button variant="outline" onClick={onClose}>
								{zh ? "返回最新详情" : "Return to latest details"}
							</Button>
						</>
					)}
					{receiptPending && error && (
						<p>
							{zh
								? "请重试同一请求以确认保存结果；表单内容已保留。"
								: "Retry the same request to confirm the result. Your input is preserved."}
						</p>
					)}
				</FieldGroup>
				<DialogFooter>
					<Button
						variant="outline"
						disabled={receiptPending || uploadWorking}
						onClick={onClose}
					>
						{zh ? "取消" : "Cancel"}
					</Button>
					<Button
						disabled={
							save.isPending ||
							update.isPending ||
							conflicted ||
							uploadWorking ||
							!canSave
						}
						onClick={() => void submit()}
					>
						{save.isPending || update.isPending
							? zh
								? "保存中…"
								: "Saving…"
							: receiptPending
								? zh
									? "重试"
									: "Retry"
								: zh
									? "确定"
									: "Save"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function localDay() {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function formDate(value: string, allDay: boolean) {
	if (allDay) return value.slice(0, 10);
	const date = new Date(value);
	const offset = date.getTimezoneOffset() * 60000;
	return new Date(date.getTime() - offset).toISOString().slice(0, 19);
}
