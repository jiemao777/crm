"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Command,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@crm/ui/components/command";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import {
	SettingsActionBar,
	SettingsEmpty,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Settings = RouterOutputs["customerSettings"]["capacitySettings"];
type Member =
	RouterOutputs["customerSettings"]["capacityLimits"]["rows"][number];
const policies = [
	"KEEP_OWNER",
	"ASSIGN_USER",
	"PUBLIC_POOL",
	"REJECT",
] as const;
type Policy = (typeof policies)[number];
type SelectedMember = { id: string; name: string };

function CapacityMemberPicker({
	value,
	onChange,
	disabled,
	zh,
}: {
	value: SelectedMember | null;
	onChange: (value: SelectedMember) => void;
	disabled: boolean;
	zh: boolean;
}) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const query = useQuery({
		...trpc.customerSettings.poolMembers.queryOptions({
			q,
			page,
			pageSize: 20,
		}),
		enabled: open && !disabled,
		staleTime: 0,
	});
	return (
		<Popover open={open && !disabled} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					type="button"
					variant="outline"
					role="combobox"
					aria-expanded={open && !disabled}
					aria-label={
						zh
							? localizeUiText(language, "超额客户指定成员")
							: "Member for overflow customers"
					}
					disabled={disabled}
				>
					{value?.name ??
						(zh ? localizeUiText(language, "请选择成员") : "Choose a member")}
				</Button>
			</PopoverTrigger>
			<PopoverContent>
				<Command shouldFilter={false}>
					<CommandInput
						placeholder={
							zh ? localizeUiText(language, "搜索成员") : "Search members"
						}
						value={q}
						maxLength={50}
						onValueChange={(value) => {
							setQ(value);
							setPage(1);
						}}
					/>
					<CommandList>
						{query.isPending ? (
							<p>
								{zh
									? localizeUiText(language, "正在读取成员")
									: "Loading members"}
							</p>
						) : null}
						{query.error ? (
							<Alert variant="destructive">
								<AlertDescription>
									{query.error.message}
									<Button
										type="button"
										variant="outline"
										onClick={() => void query.refetch()}
									>
										{zh ? localizeUiText(language, "重试") : "Retry"}
									</Button>
								</AlertDescription>
							</Alert>
						) : null}
						{!query.error && query.data ? (
							<CommandGroup>
								{query.data.rows.map((member) => (
									<CommandItem
										key={member.id}
										value={member.id}
										onSelect={() => {
											onChange(member);
											setOpen(false);
										}}
									>
										{member.name}
									</CommandItem>
								))}
								{!query.data.rows.length ? (
									<p>
										{zh
											? localizeUiText(language, "没有匹配的成员")
											: "No matching members"}
									</p>
								) : null}
							</CommandGroup>
						) : null}
					</CommandList>
				</Command>
				{query.data && !query.error ? (
					<SettingsActionBar
						actions={
							<>
								<Button
									type="button"
									variant="outline"
									disabled={query.isFetching || page <= 1}
									onClick={() => setPage((value) => value - 1)}
								>
									{zh ? localizeUiText(language, "上一页") : "Previous"}
								</Button>
								<span>
									{page} / {Math.max(1, Math.ceil(query.data.total / 20))}
								</span>
								<Button
									type="button"
									variant="outline"
									disabled={query.isFetching || page * 20 >= query.data.total}
									onClick={() => setPage((value) => value + 1)}
								>
									{zh ? localizeUiText(language, "下一页") : "Next"}
								</Button>
							</>
						}
					/>
				) : null}
			</PopoverContent>
		</Popover>
	);
}

function CapacityPolicyForm({
	settings,
	manage,
	refresh,
}: {
	settings: Settings;
	manage: boolean;
	refresh: () => Promise<unknown>;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [editing, setEditing] = useState(false);
	const [policy, setPolicy] = useState<Policy | "">(settings?.overflow ?? "");
	const [member, setMember] = useState<SelectedMember | null>(
		settings?.fallbackMember ?? null,
	);
	const [working, setWorking] = useState(false);
	const lock = useRef(false);
	const save = useMutation(
		trpc.customerSettings.saveCapacitySettings.mutationOptions(),
	);
	const labels = zh
		? {
				KEEP_OWNER: localizeUiText(
					language,
					"继续创建，且客户归属于原跟进人（不受客户上限数的限制）",
				),
				ASSIGN_USER: localizeUiText(
					language,
					"继续创建，且客户归属于指定成员（该账号不受客户上限数限制）",
				),
				PUBLIC_POOL: localizeUiText(
					language,
					"继续创建，且客户不归属任何成员，将会进入公海",
				),
				REJECT: localizeUiText(language, "不创建"),
			}
		: {
				KEEP_OWNER:
					"Continue creating for the original owner without a capacity restriction",
				ASSIGN_USER:
					"Continue creating for the selected member without a capacity restriction",
				PUBLIC_POOL:
					"Continue creating without an owner and place the customer in the public pool",
				REJECT: "Do not create",
			};
	const selected = policies.find((value) => value === policy);
	const submit = async () => {
		const fallbackUserId = selected === "ASSIGN_USER" ? member?.id : null;
		if (
			!manage ||
			!editing ||
			lock.current ||
			!selected ||
			fallbackUserId === undefined
		)
			return;
		lock.current = true;
		setWorking(true);
		try {
			await save.mutateAsync({
				version: settings?.version ?? null,
				overflow: selected,
				fallbackUserId,
			});
			await client.invalidateQueries(
				trpc.customerSettings.capacitySettings.pathFilter(),
			);
			setEditing(false);
		} catch {
			await client.invalidateQueries(trpc.access.me.pathFilter());
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar>
				<h2>{zh ? localizeUiText(language, "基础设置") : "Basic settings"}</h2>
			</SettingsActionBar>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					void submit();
				}}
			>
				<FieldGroup>
					<FieldDescription>
						{zh
							? localizeUiText(
									language,
									"在自动化创建场景，当客户数超过成员的客户上限数后的创建规则。",
								)
							: "Choose how automated creation handles customers beyond a member’s holding limit."}
					</FieldDescription>
					{!settings && !editing ? (
						<p>
							{zh
								? localizeUiText(language, "尚未配置自动化超额处理规则")
								: "Automated overflow handling has not been configured"}
						</p>
					) : null}
					<RadioGroup
						aria-label={
							zh
								? localizeUiText(language, "自动化超额处理")
								: "Automated overflow handling"
						}
						value={policy}
						disabled={!editing || !manage || working}
						onValueChange={(value) => {
							const next = policies.find((item) => item === value);
							if (next) setPolicy(next);
						}}
					>
						{policies.map((value) => (
							<Field key={value} orientation="horizontal">
								<RadioGroupItem id={`${id}-${value}`} value={value} />
								<FieldLabel htmlFor={`${id}-${value}`}>
									{labels[value]}
								</FieldLabel>
							</Field>
						))}
					</RadioGroup>
					{policy === "ASSIGN_USER" ? (
						<CapacityMemberPicker
							value={member}
							onChange={setMember}
							disabled={!editing || !manage || working}
							zh={zh}
						/>
					) : null}
					{save.error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{save.error.message}
								<Button
									type="button"
									variant="outline"
									disabled={working}
									onClick={() => void refresh()}
								>
									{zh
										? localizeUiText(language, "重新加载配置")
										: "Reload settings"}
								</Button>
							</AlertDescription>
						</Alert>
					) : null}
					{manage ? (
						<Field orientation="horizontal">
							{editing ? (
								<>
									<Button
										type="button"
										variant="outline"
										disabled={working}
										onClick={() => {
											setPolicy(settings?.overflow ?? "");
											setMember(settings?.fallbackMember ?? null);
											save.reset();
											setEditing(false);
										}}
									>
										{zh ? localizeUiText(language, "取消") : "Cancel"}
									</Button>
									<Button
										type="submit"
										disabled={
											working ||
											!selected ||
											(selected === "ASSIGN_USER" && !member)
										}
									>
										{working
											? zh
												? localizeUiText(language, "正在保存")
												: "Saving"
											: zh
												? localizeUiText(language, "保存")
												: "Save"}
									</Button>
								</>
							) : (
								<Button
									type="button"
									variant="outline"
									onClick={() => {
										save.reset();
										setEditing(true);
									}}
								>
									{settings
										? zh
											? localizeUiText(language, "编辑")
											: "Edit"
										: zh
											? localizeUiText(language, "配置")
											: "Configure"}
								</Button>
							)}
						</Field>
					) : null}
				</FieldGroup>
			</form>
		</section>
	);
}

function CapacityLimits({ read, manage }: { read: boolean; manage: boolean }) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [selected, setSelected] = useState<string[]>([]);
	const [targets, setTargets] = useState<Member[]>([]);
	const [mode, setMode] = useState<"unlimited" | "limited" | "">("");
	const [quantity, setQuantity] = useState("0");
	const [open, setOpen] = useState(false);
	const [working, setWorking] = useState(false);
	const lock = useRef(false);
	const query = useQuery({
		...trpc.customerSettings.capacityLimits.queryOptions({
			q,
			page,
			pageSize: 20,
		}),
		enabled: read,
		staleTime: 0,
	});
	const save = useMutation(
		trpc.customerSettings.saveCapacityLimits.mutationOptions(),
	);
	const data = read && !query.error ? query.data : undefined;
	const rows = data?.rows;
	const chosen =
		rows?.filter((member) => selected.includes(member.userId)) ?? [];
	const valid =
		mode === "unlimited" ||
		(mode === "limited" &&
			/^\d+$/.test(quantity) &&
			Number.isSafeInteger(Number(quantity)) &&
			Number(quantity) <= 2147483647);
	const submit = async () => {
		if (!read || !manage || !valid || !targets.length || lock.current) return;
		lock.current = true;
		setWorking(true);
		try {
			await save.mutateAsync({
				members: targets.map((member) => ({
					userId: member.userId,
					version: member.version,
				})),
				quantity: mode === "unlimited" ? null : Number(quantity),
			});
			await client.invalidateQueries(
				trpc.customerSettings.capacityLimits.pathFilter(),
			);
			setOpen(false);
			setSelected([]);
		} catch {
			await client.invalidateQueries(trpc.access.me.pathFilter());
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar>
				<h2>
					{zh ? localizeUiText(language, "按成员设置") : "Limits by member"}
				</h2>
			</SettingsActionBar>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={`${id}-search`}>
						{zh ? localizeUiText(language, "搜索成员") : "Search members"}
					</FieldLabel>
					<Input
						id={`${id}-search`}
						maxLength={100}
						value={q}
						disabled={working || open}
						onChange={(event) => {
							setQ(event.target.value);
							setPage(1);
							setSelected([]);
						}}
					/>
				</Field>
				{manage ? (
					<Field orientation="horizontal">
						<span>
							{zh
								? localizeUiText(language, {
										parts: ["已选 ", " 位成员"],
										values: [chosen.length],
									})
								: `${chosen.length} members selected`}
						</span>
						<Button
							type="button"
							variant="outline"
							disabled={!chosen.length || query.isFetching || working}
							onClick={(event) => {
								rememberTrigger(event.currentTarget);

								const first = chosen[0];
								if (!first) return;
								const same = chosen.every(
									(member) => member.quantity === first.quantity,
								);
								setTargets(chosen.map((member) => ({ ...member })));
								setMode(
									same
										? first.quantity === null
											? "unlimited"
											: "limited"
										: "",
								);
								setQuantity(
									same && first.quantity !== null
										? String(first.quantity)
										: "0",
								);
								save.reset();
								setOpen(true);
							}}
						>
							{zh
								? localizeUiText(language, "编辑成员上限")
								: "Edit member limits"}
						</Button>
					</Field>
				) : null}
				{query.isPending ? (
					<p>
						{zh
							? localizeUiText(language, "正在读取成员上限")
							: "Loading member limits"}
					</p>
				) : null}
				{query.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{query.error.message}
							<Button
								type="button"
								variant="outline"
								disabled={query.isFetching || working}
								onClick={() => void query.refetch()}
							>
								{zh ? localizeUiText(language, "重试") : "Retry"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{data && rows ? (
					<>
						<SimpleTable
							density="settings"
							columns={[
								...(manage
									? [
											{
												header: (
													<Checkbox
														aria-label={
															zh
																? localizeUiText(language, "选择本页成员")
																: "Select members on this page"
														}
														disabled={
															query.isFetching ||
															working ||
															open ||
															!rows.length
														}
														checked={
															chosen.length === rows.length && rows.length > 0
																? true
																: chosen.length
																	? "indeterminate"
																	: false
														}
														onCheckedChange={(checked) =>
															setSelected(
																checked === true
																	? rows.map((member) => member.userId)
																	: [],
															)
														}
													/>
												),
											},
										]
									: []),
								{ header: zh ? localizeUiText(language, "成员") : "Member" },
								{
									header: zh ? localizeUiText(language, "部门") : "Departments",
								},
								{
									header: zh
										? localizeUiText(language, "实际占用额度 / 客户上限")
										: "Used / Holding limit",
								},
							]}
						>
							{rows.map((member) => (
								<SimpleTableRow key={member.userId}>
									{manage ? (
										<TableCell>
											<Checkbox
												aria-label={
													zh
														? localizeUiText(language, {
																parts: ["选择 ", ""],
																values: [member.name],
															})
														: `Select ${member.name}`
												}
												checked={chosen.some(
													(entry) => entry.userId === member.userId,
												)}
												disabled={query.isFetching || working || open}
												onCheckedChange={(checked) =>
													setSelected(
														checked === true
															? [...new Set([...selected, member.userId])]
															: selected.filter(
																	(userId) => userId !== member.userId,
																),
													)
												}
											/>
										</TableCell>
									) : null}
									<TableCell>{member.name}</TableCell>
									<TableCell>{member.departments.join("；") || "—"}</TableCell>
									<TableCell>
										{member.used} /{" "}
										{member.quantity === null
											? zh
												? localizeUiText(language, "无上限")
												: "Unlimited"
											: member.quantity}
									</TableCell>
								</SimpleTableRow>
							))}
							{!rows.length ? (
								<SimpleTableRow>
									<TableCell colSpan={manage ? 4 : 3}>
										<SettingsEmpty>
											{zh
												? localizeUiText(language, "没有匹配的成员")
												: "No matching members"}
										</SettingsEmpty>
									</TableCell>
								</SimpleTableRow>
							) : null}
						</SimpleTable>

						<SettingsActionBar
							actions={
								<>
									<Button
										type="button"
										variant="outline"
										disabled={query.isFetching || working || open || page <= 1}
										onClick={() => {
											setPage((value) => value - 1);
											setSelected([]);
										}}
									>
										{zh ? localizeUiText(language, "上一页") : "Previous"}
									</Button>
									<span>
										{page} / {Math.max(1, Math.ceil(data.total / 20))}
									</span>
									<Button
										type="button"
										variant="outline"
										disabled={
											query.isFetching ||
											working ||
											open ||
											page * 20 >= data.total
										}
										onClick={() => {
											setPage((value) => value + 1);
											setSelected([]);
										}}
									>
										{zh ? localizeUiText(language, "下一页") : "Next"}
									</Button>
								</>
							}
						/>
					</>
				) : null}
			</FieldGroup>
			<Dialog
				open={open && read && manage}
				onOpenChange={(value) => {
					if (!working) setOpen(value);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "编辑客户上限")
								: "Edit holding limits"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: [
											"为 ",
											" 位成员设置客户持有上限。不限表示不限制持有数量。",
										],
										values: [targets.length],
									})
								: `Set holding limits for ${targets.length} members. Unlimited removes the holding restriction.`}
						</DialogDescription>
					</DialogHeader>
					<FieldGroup>
						<RadioGroup
							aria-label={
								zh
									? localizeUiText(language, "客户上限模式")
									: "Holding limit mode"
							}
							value={mode}
							disabled={working}
							onValueChange={(value) => {
								if (value === "unlimited" || value === "limited")
									setMode(value);
							}}
						>
							<Field orientation="horizontal">
								<RadioGroupItem value="unlimited" id={`${id}-unlimited`} />
								<FieldLabel htmlFor={`${id}-unlimited`}>
									{zh ? localizeUiText(language, "不限") : "Unlimited"}
								</FieldLabel>
							</Field>
							<Field orientation="horizontal">
								<RadioGroupItem value="limited" id={`${id}-limited`} />
								<FieldLabel htmlFor={`${id}-limited`}>
									{zh ? localizeUiText(language, "客户上限") : "Holding limit"}
								</FieldLabel>
							</Field>
						</RadioGroup>
						<Field>
							<FieldLabel htmlFor={`${id}-quantity`}>
								{zh
									? localizeUiText(language, "上限数量")
									: "Maximum customers"}
							</FieldLabel>
							<Input
								id={`${id}-quantity`}
								type="number"
								min={0}
								max={2147483647}
								step={1}
								value={quantity}
								disabled={working || mode !== "limited"}
								onChange={(event) => setQuantity(event.target.value)}
							/>
						</Field>
						{save.error ? (
							<Alert variant="destructive">
								<AlertDescription>{save.error.message}</AlertDescription>
							</Alert>
						) : null}
					</FieldGroup>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={working}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							type="button"
							disabled={working || !valid}
							onClick={() => void submit()}
						>
							{working
								? zh
									? localizeUiText(language, "正在保存")
									: "Saving"
								: zh
									? localizeUiText(language, "确定")
									: "Confirm"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}

export function CustomerCapacitySettings() {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const permission = access.permission;
	const legacyAdmin =
		!!permission &&
		(permission.systemRole === "owner" || permission.systemRole === "admin");
	const read =
		!!permission &&
		(permission.enabled
			? grantScopes(permission.grants, "settings", "read").includes("all")
			: legacyAdmin);
	const manage =
		read &&
		!!permission &&
		(permission.enabled
			? grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)
			: legacyAdmin);
	const query = useQuery({
		...trpc.customerSettings.capacitySettings.queryOptions(),
		enabled: read,
		staleTime: 0,
	});
	if (access.pending || (read && query.isPending))
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取客户上限配置")
					: "Loading holding-limit settings"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "没有读取客户上限配置的权限")
						: "You cannot read holding-limit settings"}
				</AlertDescription>
			</Alert>
		);
	if (query.error)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{query.error.message}
					<Button
						type="button"
						variant="outline"
						disabled={query.isFetching}
						onClick={() => void query.refetch()}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</AlertDescription>
			</Alert>
		);
	return (
		<FieldGroup>
			<CapacityPolicyForm
				key={query.data?.version ?? "new"}
				settings={query.data ?? null}
				manage={manage && !query.isFetching}
				refresh={() => query.refetch()}
			/>
			<CapacityLimits read={read} manage={manage} />
		</FieldGroup>
	);
}
