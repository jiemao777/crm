"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { CustomerPoolClaimLimits } from "./customer-pool-claim-limits";
import { CustomerPoolReasons } from "./customer-pool-reasons";
import { CustomerPoolRules } from "./customer-pool-rules";
import { CustomerPoolWhitelist } from "./customer-pool-whitelist";

type Settings = RouterOutputs["customerSettings"]["poolSettings"];

function Choice({
	label,
	value,
	onChange,
	disabled,
	yes,
	no,
}: {
	label: string;
	value: boolean | null;
	onChange: (value: boolean) => void;
	disabled: boolean;
	yes: string;
	no: string;
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel>{label}</FieldLabel>
			<RadioGroup
				aria-label={label}
				value={value === null ? "" : String(value)}
				disabled={disabled}
				onValueChange={(value) => {
					if (value === "true" || value === "false") onChange(value === "true");
				}}
			>
				<Field orientation="horizontal">
					<RadioGroupItem value="false" id={`${id}-no`} />
					<FieldLabel htmlFor={`${id}-no`}>{no}</FieldLabel>
				</Field>
				<Field orientation="horizontal">
					<RadioGroupItem value="true" id={`${id}-yes`} />
					<FieldLabel htmlFor={`${id}-yes`}>{yes}</FieldLabel>
				</Field>
			</RadioGroup>
		</Field>
	);
}

function PoolSettingsForm({
	settings,
	manage,
}: {
	settings: Settings;
	manage: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [cooldown, setCooldown] = useState<boolean | null>(
		settings?.cooldownEnabled ?? null,
	);
	const [days, setDays] = useState(settings?.cooldownDays?.toString() ?? "");
	const [history, setHistory] = useState<boolean | null>(
		settings?.showHistoricalDealsAfterClaim ?? null,
	);
	const [contacts, setContacts] = useState<boolean | null>(
		settings?.showContactsInPool ?? null,
	);
	const [reason, setReason] = useState<boolean | null>(
		settings?.releaseReasonRequired ?? null,
	);
	const [hideDisabled, setHideDisabled] = useState<boolean | null>(
		settings?.hideDisabledWhitelistMembers ?? null,
	);
	const [notify, setNotify] = useState(settings?.notificationLeadDays != null);
	const [leadDays, setLeadDays] = useState(
		settings?.notificationLeadDays?.toString() ?? "",
	);
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const lock = useRef(false);
	const save = useMutation(
		trpc.customerSettings.savePoolSettings.mutationOptions(),
	);
	const positiveDays =
		/^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= 2147483647;
	const validLeadDays =
		/^\d+$/.test(leadDays) && Number(leadDays) >= 1 && Number(leadDays) <= 30;
	const valid =
		cooldown !== null &&
		history !== null &&
		contacts !== null &&
		reason !== null &&
		hideDisabled !== null &&
		(!cooldown || positiveDays) &&
		(!notify || validLeadDays);
	const disabled = !manage || working;
	const submit = async () => {
		if (
			lock.current ||
			!manage ||
			!valid ||
			cooldown === null ||
			history === null ||
			contacts === null ||
			reason === null ||
			hideDisabled === null
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			await save.mutateAsync({
				version: settings?.version ?? null,
				cooldownEnabled: cooldown,
				cooldownDays: positiveDays ? Number(days) : null,
				showHistoricalDealsAfterClaim: history,
				showContactsInPool: contacts,
				releaseReasonRequired: reason,
				hideDisabledWhitelistMembers: hideDisabled,
				notificationLeadDays: notify ? Number(leadDays) : null,
				timezone:
					settings?.timezone ??
					Intl.DateTimeFormat().resolvedOptions().timeZone,
			});
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.pathKey(),
			});
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				void submit();
			}}
		>
			<FieldGroup>
				{!settings && (
					<Alert>
						<AlertDescription>
							{zh
								? localizeUiText(
										language,
										"尚未配置公海规则，请确认各项选项后保存。",
									)
								: "Confirm each option to initialize public pool settings."}
						</AlertDescription>
					</Alert>
				)}
				<section className="grid min-w-0 gap-4">
					<SettingsActionBar>
						<h2>
							{zh
								? localizeUiText(language, "公海领取规则")
								: "Public pool claim rules"}
						</h2>
					</SettingsActionBar>
					<FieldGroup>
						<Choice
							label={
								zh
									? localizeUiText(language, "领取限制")
									: "Previous owner claim restriction"
							}
							value={cooldown}
							onChange={setCooldown}
							disabled={disabled}
							no={zh ? localizeUiText(language, "不限制") : "Unrestricted"}
							yes={zh ? localizeUiText(language, "限制") : "Restricted"}
						/>
						<Field>
							<FieldLabel htmlFor={`${id}-days`}>
								{zh
									? localizeUiText(language, "天内，原跟进人不能领取同一个客户")
									: "Days before the previous owner may reclaim the same customer"}
							</FieldLabel>
							<Input
								id={`${id}-days`}
								type="number"
								min={1}
								step={1}
								value={days}
								disabled={disabled || cooldown !== true}
								onChange={(event) => setDays(event.target.value)}
							/>
						</Field>
						<Choice
							label={
								zh
									? localizeUiText(language, "商机查看规则")
									: "Historical deals"
							}
							value={history}
							onChange={setHistory}
							disabled={disabled}
							no={
								zh
									? localizeUiText(
											language,
											"领取公海客户后，不能查看客户历史商机",
										)
									: "Hide historical deals after claiming"
							}
							yes={
								zh
									? localizeUiText(
											language,
											"领取公海客户后，可查看客户历史商机",
										)
									: "Allow historical deals after claiming"
							}
						/>
					</FieldGroup>
				</section>
				<section className="grid min-w-0 gap-4">
					<SettingsActionBar>
						<h2>
							{zh
								? localizeUiText(language, "公海显示设置")
								: "Public pool visibility"}
						</h2>
					</SettingsActionBar>
					<FieldGroup>
						<Choice
							label={
								zh
									? localizeUiText(language, "是否显示公海联系人")
									: "Show contacts in public pool"
							}
							value={contacts}
							onChange={setContacts}
							disabled={disabled}
							no={zh ? localizeUiText(language, "否") : "No"}
							yes={zh ? localizeUiText(language, "是") : "Yes"}
						/>
						<p>
							{zh
								? localizeUiText(
										language,
										"隐藏公海联系人后公海客户将不允许被编辑。",
									)
								: "Customers in the public pool cannot be edited while their contacts are hidden."}
						</p>
						<Choice
							label={
								zh ? localizeUiText(language, "移入公海原因") : "Release reason"
							}
							value={reason}
							onChange={setReason}
							disabled={disabled}
							no={zh ? localizeUiText(language, "非必填") : "Optional"}
							yes={zh ? localizeUiText(language, "必填") : "Required"}
						/>
					</FieldGroup>
				</section>
				<section className="grid min-w-0 gap-4">
					<SettingsActionBar>
						<h2>
							{zh
								? localizeUiText(language, "移入公海通知")
								: "Release notifications"}
						</h2>
					</SettingsActionBar>
					<FieldGroup>
						<Field orientation="horizontal">
							<Checkbox
								id={`${id}-notify`}
								checked={notify}
								disabled={disabled}
								onCheckedChange={(value) => setNotify(value === true)}
							/>
							<FieldLabel htmlFor={`${id}-notify`}>
								{zh
									? localizeUiText(language, "提前发送邮件通知")
									: "Send an advance email notification"}
							</FieldLabel>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-lead-days`}>
								{zh ? localizeUiText(language, "提前天数") : "Days in advance"}
							</FieldLabel>
							<Input
								id={`${id}-lead-days`}
								type="number"
								min={1}
								max={30}
								step={1}
								aria-invalid={notify && !validLeadDays}
								aria-describedby={`${id}-lead-days-description`}
								value={leadDays}
								disabled={disabled || !notify}
								onChange={(event) => setLeadDays(event.target.value)}
							/>
							<FieldDescription id={`${id}-lead-days-description`}>
								{zh
									? localizeUiText(language, "请输入 1–30 的整数天数")
									: "Enter a whole number from 1 to 30 days."}
							</FieldDescription>
						</Field>
					</FieldGroup>
				</section>
				<section className="grid min-w-0 gap-4">
					<SettingsActionBar>
						<h2>
							{zh
								? localizeUiText(language, "移入公海白名单")
								: "Release whitelist"}
						</h2>
					</SettingsActionBar>
					<Choice
						label={
							zh
								? localizeUiText(language, "排除禁用账号")
								: "Hide disabled accounts"
						}
						value={hideDisabled}
						onChange={setHideDisabled}
						disabled={disabled}
						no={zh ? localizeUiText(language, "否") : "No"}
						yes={zh ? localizeUiText(language, "是") : "Yes"}
					/>
				</section>
				{error && (
					<Alert>
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				)}
				<Button type="submit" disabled={disabled || !valid}>
					{working
						? zh
							? localizeUiText(language, "正在保存…")
							: "Saving…"
						: zh
							? localizeUiText(language, "保存")
							: "Save"}
				</Button>
			</FieldGroup>
		</form>
	);
}

export function CustomerPoolSettings() {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const read = !access.pending && access.can("settings", "read");
	const manage =
		!!access.permission &&
		(access.permission.enabled
			? grantScopes(
					access.permission.grants,
					"settings",
					"manage_customer",
				).includes("all")
			: ["owner", "admin"].includes(access.permission.systemRole));
	const query = useQuery({
		...trpc.customerSettings.poolSettings.queryOptions(),
		enabled: read,
	});
	if (access.pending || (read && query.isPending))
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取公海配置…")
					: "Loading public pool settings…"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "没有读取公海配置的权限")
						: "You cannot read public pool settings."}
				</AlertDescription>
			</Alert>
		);
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					variant="outline"
					disabled={query.isFetching}
					onClick={() => query.refetch()}
				>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	return (
		<>
			<CustomerPoolRules read={read} manage={manage} />
			<PoolSettingsForm
				key={query.data?.version ?? "new"}
				settings={query.data ?? null}
				manage={manage}
			/>
			<CustomerPoolReasons read={read} manage={manage} />
			<CustomerPoolClaimLimits read={read} manage={manage} />
			<CustomerPoolWhitelist read={read} manage={manage} />
		</>
	);
}
