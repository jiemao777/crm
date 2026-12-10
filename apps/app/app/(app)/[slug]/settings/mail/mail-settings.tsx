"use client";

import { grantScopes } from "@crm/db/access-policy";
import {
	MAIL_COMPOSE_SCENARIOS,
	MAIL_FONT_COLORS,
	MAIL_FONT_FAMILIES,
	MAIL_FONT_SIZES,
	MAIL_PAGE_SIZES,
	MAIL_PASTE_FORMATS,
	MAIL_SEND_DELAYS,
	MAIL_TIME_ZONES,
	type MailPreferenceOverride,
	type MailPreferences,
} from "@crm/db/mail-preferences";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardAction,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { MailSettingSelect as SettingSelect } from "@crm/ui/components/mail-setting-select";
import {
	MailSettingsSaveBar,
	MailSettingRadio,
	MailSettingsSection,
	MailSettingsInlineFields,
} from "@crm/ui/components/mail-settings-layout";
import { Textarea } from "@crm/ui/components/textarea";
import {
	replaceEqualDeep,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { mailErrorMessage } from "@/lib/mail-error-message";
import { browserTimeZone, mailTimeZoneLabel } from "@/lib/mail-time-zone";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { DesktopNotificationPermission } from "./desktop-notification-permission";
import { MailAutoReply } from "./mail-auto-reply";
import {
	type ComposePreferenceField,
	currentMailSettings,
	mailSettingsAccessDenied,
	mailSettingsQueryKey,
	parseDefaultRecipients,
	resolveMailSettingsAccess,
} from "./mail-settings-state";
import { QuickTexts } from "./quick-texts";

type Options = {
	accounts: { id: string; email: string; label: string; canSend: boolean }[];
	templates: { id: string; name: string; scope: string }[];
};
type PreferencesResult = {
	mailboxAccountId: string | null;
	version: number | null;
	defaults: MailPreferences;
	override: MailPreferenceOverride;
	effective: MailPreferences;
	hasOverride: boolean;
};

export function MailSettingsTitle() {
	const { language } = useLanguage();
	return language !== "en"
		? localizeUiText(language, "邮件设置")
		: "Mail settings";
}
export function MailSettings() {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const permission = useQuery({
		...trpc.access.me.queryOptions(),
		staleTime: 0,
		refetchOnMount: "always",
		refetchInterval: 15000,
		refetchIntervalInBackground: false,
	});
	const userId = permission.data?.userId;
	const canReadPermission =
		!!permission.data &&
		(!permission.data.enabled ||
			grantScopes(permission.data.grants, "mail", "read").length > 0);
	const canWritePermission =
		!!permission.data &&
		(!permission.data.enabled ||
			grantScopes(permission.data.grants, "mail", "update").length > 0);
	const access = resolveMailSettingsAccess(
		permission,
		userId,
		canReadPermission,
		canWritePermission,
	);
	const currentAccess = useRef({
		userId: access.status === "ready" ? access.userId : undefined,
		canRead: access.status === "ready",
		canWrite: access.status === "ready" ? access.canWrite : false,
	});
	currentAccess.current = {
		userId: access.status === "ready" ? access.userId : undefined,
		canRead: access.status === "ready",
		canWrite: access.status === "ready" ? access.canWrite : false,
	};
	if (access.status === "checking")
		return (
			<Alert role="status">
				<AlertDescription>
					{language !== "en"
						? localizeUiText(language, "正在读取邮件设置权限…")
						: "Checking mail settings access…"}
				</AlertDescription>
			</Alert>
		);
	if (access.status !== "ready")
		return (
			<Alert variant={access.status === "error" ? "destructive" : "default"}>
				<AlertDescription>
					{access.status === "error"
						? language !== "en"
							? localizeUiText(language, "当前无法读取邮件设置，请刷新后重试。")
							: "Mail settings are unavailable. Refresh to try again."
						: language !== "en"
							? localizeUiText(
									language,
									"当前账号没有邮件设置访问权限，请联系管理员开通后重试。",
								)
							: "Your account does not have permission to access mail settings."}
				</AlertDescription>
				<Button
					variant="outline"
					disabled={permission.isFetching}
					onClick={() => void permission.refetch()}
				>
					{language !== "en"
						? localizeUiText(language, "刷新权限")
						: "Refresh access"}
				</Button>
			</Alert>
		);
	return (
		<MailSettingsSession
			key={access.userId}
			userId={access.userId}
			canRead={access.canRead}
			canWrite={access.canWrite}
			isCurrent={() =>
				currentAccess.current.userId === access.userId &&
				currentAccess.current.canRead &&
				currentAccess.current.canWrite
			}
		/>
	);
}

function MailSettingsSession({
	userId,
	canRead,
	canWrite,
	isCurrent,
}: {
	userId: string;
	canRead: boolean;
	canWrite: boolean;
	isCurrent: () => boolean;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [accountId, setAccountId] = useState<string>();
	const [accessDenied, setAccessDenied] = useState(false);
	const optionsQuery = trpc.mailSettings.options.queryOptions();
	const options = useQuery({
		...optionsQuery,
		queryKey: mailSettingsQueryKey(optionsQuery.queryKey, userId),
		enabled: canRead,
		staleTime: 0,
		retry: false,
		refetchOnMount: "always",
	});
	const preferenceQuery = trpc.mailSettings.preferences.queryOptions({
		mailboxAccountId: accountId,
	});
	const preferences = useQuery({
		...preferenceQuery,
		queryKey: mailSettingsQueryKey(preferenceQuery.queryKey, userId),
		enabled: canRead,
		staleTime: 0,
		retry: false,
		refetchOnMount: "always",
	});
	const current = currentMailSettings(
		{ userId, canRead, accessDenied, accountId, preferences, options },
		preferences.data,
		options.data,
	);
	const writable =
		!!current && canWrite && !preferences.isFetching && !options.isFetching;
	const actionState = useRef(writable);
	actionState.current = writable;
	async function refresh() {
		await queryClient.invalidateQueries({ queryKey: trpc.access.me.pathKey() });
		const refreshed = await Promise.all([
			options.refetch(),
			preferences.refetch(),
			queryClient.invalidateQueries({
				queryKey: trpc.mailSettings.quickTexts.pathKey(),
			}),
		]);
		if (
			refreshed[0] &&
			!refreshed[0].isError &&
			refreshed[1] &&
			!refreshed[1].isError
		)
			setAccessDenied(false);
	}
	const scopeControl = (
		<SettingSelect
			orientation="setting"
			description={txt(
				"个人默认设置适用于所有邮箱；单个邮箱只覆盖你修改的选项。",
				"Personal defaults apply to every mailbox. A mailbox overrides only the options you change.",
			)}
			label={txt("设置范围", "Settings scope")}
			value={current ? (accountId ?? "__all__") : "__all__"}
			disabled={!current || preferences.isFetching || options.isFetching}
			onChange={(value) =>
				setAccountId(value === "__all__" ? undefined : value)
			}
			choices={[
				{
					value: "__all__",
					label: txt(
						"所有邮箱的个人默认值",
						"Personal defaults for all mailboxes",
					),
				},
				...(current?.options.accounts.map((account) => ({
					value: account.id,
					label: account.label || account.email,
				})) ?? []),
			]}
		/>
	);
	return (
		<FieldGroup>
			<Card>
				<CardHeader>
					<CardTitle>
						{txt("个人邮件偏好", "Personal mail preferences")}
					</CardTitle>
					<CardAction>
						<Button
							variant="outline"
							disabled={preferences.isFetching || options.isFetching}
							onClick={() => void refresh()}
						>
							{txt("刷新邮件设置", "Refresh mail settings")}
						</Button>
					</CardAction>
				</CardHeader>
				<CardContent>
					<FieldGroup>
						{preferences.isError || options.isError || accessDenied ? (
							<Alert variant="destructive">
								<AlertDescription>
									{txt(
										"无法读取当前邮件设置，请刷新后重试。",
										"Current mail settings are unavailable. Refresh to try again.",
									)}
								</AlertDescription>
							</Alert>
						) : !current ? (
							<p>{txt("正在加载…", "Loading…")}</p>
						) : (
							<PreferenceForm
								key={`${accountId ?? "all"}:${current.preferences.version}`}
								scopeControl={scopeControl}
								accountId={accountId}
								result={current.preferences}
								options={current.options}
								canWrite={writable}
								isCurrent={() => actionState.current && isCurrent()}
								onAccessDenied={() => setAccessDenied(true)}
								onConflict={() => {
									setAccessDenied(true);
									void refresh();
								}}
							/>
						)}
					</FieldGroup>
				</CardContent>
			</Card>
			{current && accountId ? (
				<MailAutoReply
					key={`${userId}:${accountId}`}
					viewerId={userId}
					accountId={accountId}
					canSend={
						current.options.accounts.find((account) => account.id === accountId)
							?.canSend ?? false
					}
					canWrite={writable}
					isCurrent={() => actionState.current && isCurrent()}
				/>
			) : null}
			{current ? (
				<QuickTexts
					key={userId}
					accounts={current.options.accounts}
					viewerId={userId}
					canWrite={writable}
					isCurrent={() => actionState.current && isCurrent()}
					onAccessDenied={() => setAccessDenied(true)}
				/>
			) : null}
		</FieldGroup>
	);
}

function PreferenceForm({
	scopeControl,
	accountId,
	result,
	options,
	canWrite,
	isCurrent,
	onAccessDenied,
	onConflict,
}: {
	scopeControl: React.ReactNode;
	accountId?: string;
	result: PreferencesResult;
	options: Options;
	canWrite: boolean;
	isCurrent: () => boolean;
	onAccessDenied: () => void;
	onConflict: () => void;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [values, setValues] = useState(result.effective);
	const [override, setOverride] = useState(result.override);

	const [inherit, setInherit] = useState<ComposePreferenceField[]>([]);
	const [cc, setCc] = useState(result.effective.defaultCc.join("\n"));
	const [bcc, setBcc] = useState(result.effective.defaultBcc.join("\n"));
	const initialSettings = accountId ? result.override : result.effective;
	const dirty =
		replaceEqualDeep(initialSettings, accountId ? override : values) !==
			initialSettings ||
		cc !== result.effective.defaultCc.join("\n") ||
		bcc !== result.effective.defaultBcc.join("\n");
	function discardChanges() {
		setValues(result.effective);
		setOverride(result.override);
		setInherit([]);
		setCc(result.effective.defaultCc.join("\n"));
		setBcc(result.effective.defaultBcc.join("\n"));
	}
	const parsedCc = parseDefaultRecipients(cc);
	const parsedBcc = parseDefaultRecipients(bcc);
	const valid = parsedCc.valid && parsedBcc.valid;
	async function saved() {
		if (!isCurrent()) return;
		await queryClient.invalidateQueries({
			queryKey: trpc.mailSettings.preferences.queryKey(),
		});
		toast.success(txt("邮件偏好已保存", "Mail preferences saved"));
	}
	function failed(error: unknown) {
		if (mailSettingsAccessDenied(error)) onAccessDenied();
		else if (
			error &&
			typeof error === "object" &&
			"data" in error &&
			error.data &&
			typeof error.data === "object" &&
			"code" in error.data &&
			error.data.code === "CONFLICT"
		)
			onConflict();
		toast.error(
			mailErrorMessage(error, language, txt("保存失败", "Save failed")),
		);
	}
	const save = useMutation(
		trpc.mailSettings.savePreferences.mutationOptions({
			onSuccess: saved,
			onError: failed,
		}),
	);
	const reset = useMutation(
		trpc.mailSettings.resetAccountPreferences.mutationOptions({
			onSuccess: saved,
			onError: failed,
		}),
	);
	const pending = save.isPending || reset.isPending || !canWrite;
	function change<K extends Exclude<keyof MailPreferences, "defaultTemplates">>(
		key: K,
		value: MailPreferences[K],
	) {
		setValues((current) => ({ ...current, [key]: value }));
		setOverride((current) => ({ ...current, [key]: value }));
	}
	function composeChange<K extends ComposePreferenceField>(
		key: K,
		value: MailPreferences[K],
	) {
		setInherit((current) => current.filter((field) => field !== key));
		change(key, value);
	}
	function inheritField(key: ComposePreferenceField) {
		setValues((current) => ({ ...current, [key]: result.defaults[key] }));
		setOverride((current) => {
			const next = { ...current };
			delete next[key];
			return next;
		});
		setInherit((current) => [...new Set([...current, key])]);
		if (key === "defaultCc") setCc(result.defaults.defaultCc.join("\n"));
		if (key === "defaultBcc") setBcc(result.defaults.defaultBcc.join("\n"));
	}
	const inheritChoice = accountId
		? [
				{
					value: "__inherit__",
					label: txt("继承个人默认值", "Inherit personal defaults"),
				},
			]
		: [];
	const navigationChoices = [
		{
			value: "next",
			label: txt(
				"阅读下一封邮件（推荐）",
				"Read the next message (recommended)",
			),
		},
		{
			value: "list",
			label: txt("回到当前邮件列表", "Return to the current message list"),
		},
	];
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (pending || !dirty || !valid || !isCurrent()) return;
				save.mutate({
					mailboxAccountId: accountId,
					expectedVersion: result.version,
					settings: accountId ? override : values,
					...(accountId && inherit.length ? { inherit } : {}),
				});
			}}
		>
			<FieldGroup>
				<MailSettingsSection title={txt("账号", "Account")}>
					{scopeControl}
					<SettingSelect
						orientation="setting"
						label={txt("默认发件邮箱", "Default sender mailbox")}
						value={values.defaultSenderMailboxAccountId ?? "__auto__"}
						disabled={pending}
						onChange={(value) =>
							change(
								"defaultSenderMailboxAccountId",
								value === "__auto__" ? null : value,
							)
						}
						choices={[
							{
								value: "__auto__",
								label: txt("按当前邮箱选择", "Use the current mailbox"),
							},
							...options.accounts
								.filter((account) => account.canSend)
								.map((account) => ({
									value: account.id,
									label: account.label || account.email,
								})),
						]}
					/>
					{!accountId && (
						<SettingSelect
							orientation="setting"
							label={txt("邮件时区", "Mail time zone")}
							value={values.timeZone}
							disabled={pending}
							onChange={(value) => change("timeZone", value)}
							choices={[
								...new Set([
									...MAIL_TIME_ZONES,
									browserTimeZone(),
									values.timeZone,
								]),
							].map((value) => ({ value, label: mailTimeZoneLabel(value) }))}
						/>
					)}
					{accountId ? (
						<Button
							type="button"
							variant="outline"
							disabled={pending || !result.hasOverride}
							onClick={() => {
								if (pending || !isCurrent()) return;
								reset.mutate({
									mailboxAccountId: accountId,
									expectedVersion: result.version,
								});
							}}
						>
							{txt("恢复继承个人默认值", "Restore inherited defaults")}
						</Button>
					) : null}
				</MailSettingsSection>
				<MailSettingsSection title={txt("显示", "Display")}>
					<MailSettingRadio
						label={txt("邮件阅读模式", "Mail reading mode")}
						description={txt(
							"启用阅读模式后，查看邮件详情时，将保持左侧列表展示",
							"When enabled, the message list stays on the left while you read.",
						)}
						value={values.readingMode}
						disabled={pending}
						onChange={(value) =>
							change("readingMode", value === "list" ? "list" : "split")
						}
						choices={[
							{
								value: "split",
								label: txt(
									"启用（适合大屏用户，可快速切换邮件）",
									"Enable (switch between messages quickly on a large screen)",
								),
							},
							{
								value: "list",
								label: txt(
									"停用（适合小屏用户，更多空间查看邮件详情）",
									"Disable (more space to read on a small screen)",
								),
							},
						]}
					/>
					<SettingSelect
						orientation="setting"
						label={txt("每页邮件数", "Messages per page")}
						value={String(values.pageSize)}
						disabled={pending}
						onChange={(value) => {
							const size = MAIL_PAGE_SIZES.find(
								(size) => String(size) === value,
							);
							if (size) change("pageSize", size);
						}}
						choices={MAIL_PAGE_SIZES.map((size) => ({
							value: String(size),
							label: String(size),
						}))}
					/>
					{(
						[
							["afterDelete", txt("删除后", "After deleting")],
							["afterMove", txt("移动后", "After moving")],
							["afterReport", txt("举报后", "After reporting")],
						] as const
					).map(([key, label]) => (
						<MailSettingRadio
							key={key}
							label={label}
							value={values[key]}
							disabled={pending}
							onChange={(value) =>
								change(key, value === "list" ? "list" : "next")
							}
							choices={navigationChoices}
						/>
					))}
					<MailSettingRadio
						label={txt("群发箱视图", "Bulk mailbox view")}
						value={values.bulkView}
						disabled={pending}
						choices={[
							{ value: "tasks", label: txt("任务视图", "Tasks") },
							{ value: "messages", label: txt("邮件视图", "Messages") },
						]}
						onChange={(value) =>
							composeChange(
								"bulkView",
								value === "messages" ? "messages" : "tasks",
							)
						}
					/>
					<MailSettingRadio
						label={txt("群发邮件展示位置", "Bulk mail placement")}
						value={values.bulkMailPlacement}
						disabled={pending}
						choices={[
							{
								value: "sent",
								label: txt("发件箱与群发箱", "Sent and bulk mailboxes"),
							},
							{
								value: "separate",
								label: txt("仅在群发箱", "Bulk mailbox only"),
							},
						]}
						onChange={(value) =>
							composeChange(
								"bulkMailPlacement",
								value === "separate" ? "separate" : "sent",
							)
						}
					/>
				</MailSettingsSection>
				<MailSettingsSection title={txt("提醒", "Notifications")}>
					<BooleanSetting
						label={txt("新邮件通知", "New mail notifications")}
						description={txt(
							"在邮件页面前台显示新邮件提示；首次打开、重新开启或读取失败恢复后不补发旧提示。历史导入及打开页面前已发出的邮件不提醒。关闭提醒不影响邮件分类。",
							"Shows new mail reminders while the mail page is visible. Opening, re-enabling, or recovering access starts fresh without replaying old reminders. Imports and mail sent before opening the page are excluded. Turning reminders off does not stop mail classification.",
						)}
						checked={values.newMailNotifications}
						disabled={pending}
						onChange={(value) => change("newMailNotifications", value)}
					/>
					{!accountId && (
						<>
							<BooleanSetting
								label={txt(
									"客户即将移入公海：邮件提醒",
									"Customer pool release: email reminder",
								)}
								checked={values.customerPoolEmailNotifications}
								disabled={pending}
								onChange={(value) =>
									change("customerPoolEmailNotifications", value)
								}
							/>
							<DesktopNotificationPermission />
							{(
								[
									[
										"desktopNewMailNotifications",
										txt("桌面提醒：新邮件", "Desktop: new mail"),
									],
									[
										"desktopPendingMailNotifications",
										txt(
											"桌面提醒：待处理邮件",
											"Desktop: mail requiring attention",
										),
									],
									[
										"desktopSendFailureNotifications",
										txt("桌面提醒：发送失败", "Desktop: send failures"),
									],
								] as const
							).map(([key, label]) => (
								<BooleanSetting
									key={key}
									label={label}
									checked={values[key]}
									disabled={pending}
									onChange={(value) => change(key, value)}
								/>
							))}
						</>
					)}
				</MailSettingsSection>
				<MailSettingsSection title={txt("写信", "Compose")}>
					<MailSettingsInlineFields
						label={txt("文字默认样式", "Default text style")}
						description={txt(
							"写信时使用此样式，收件人看到的字体取决于其设备支持的字体。",
							"Used when composing mail. The recipient’s device determines which fonts are available.",
						)}
					>
						<SettingSelect
							label={txt("默认字体", "Default font")}
							value={values.fontFamily}
							disabled={pending}
							onChange={(value) => {
								const font = MAIL_FONT_FAMILIES.find((font) => font === value);
								if (font) change("fontFamily", font);
							}}
							choices={MAIL_FONT_FAMILIES.map((font) => ({
								value: font,
								label: font,
							}))}
						/>
						<SettingSelect
							label={txt("默认字号", "Default font size")}
							value={String(values.fontSize)}
							disabled={pending}
							onChange={(value) => {
								const size = MAIL_FONT_SIZES.find(
									(size) => String(size) === value,
								);
								if (size) change("fontSize", size);
							}}
							choices={MAIL_FONT_SIZES.map((size) => ({
								value: String(size),
								label: `${size}px`,
							}))}
						/>
						<SettingSelect
							label={txt("默认文字颜色", "Default text color")}
							value={values.fontColor}
							disabled={pending}
							onChange={(value) => {
								const color = MAIL_FONT_COLORS.find((color) => color === value);
								if (color) change("fontColor", color);
							}}
							choices={MAIL_FONT_COLORS.map((color) => ({
								value: color,
								label: color,
							}))}
						/>
					</MailSettingsInlineFields>
					<MailSettingRadio
						label={txt("回复/转发前缀合并", "Reply and forward prefixes")}
						value={String(values.mergeSubjectPrefixes)}
						disabled={pending}
						choices={[
							{
								value: "true",
								label: txt(
									"多个回复/转发时，合并前缀",
									"Merge repeated prefixes",
								),
							},
							{
								value: "false",
								label: txt(
									"多个回复/转发时，不合并前缀",
									"Keep repeated prefixes",
								),
							},
						]}
						onChange={(value) =>
							change("mergeSubjectPrefixes", value === "true")
						}
					/>
					<MailSettingRadio
						label={txt("粘贴格式", "Paste formatting")}
						value={
							accountId && !Object.hasOwn(override, "pasteFormat")
								? "__inherit__"
								: values.pasteFormat
						}
						disabled={pending}
						choices={[
							...inheritChoice,
							...MAIL_PASTE_FORMATS.map((format) => ({
								value: format,
								label: {
									preserve: txt("始终保持格式", "Always preserve formatting"),
									plain: txt("始终移除格式", "Always remove formatting"),
									ask: txt("每次粘贴提醒", "Ask each time I paste"),
								}[format],
							})),
						]}
						onChange={(value) => {
							if (value === "__inherit__") inheritField("pasteFormat");
							else {
								const format = MAIL_PASTE_FORMATS.find(
									(format) => format === value,
								);
								if (format) composeChange("pasteFormat", format);
							}
						}}
					/>
					<MailSettingRadio
						label={txt("AI 入口设置", "AI writing assistance")}
						value={String(values.showAiEntry)}
						disabled={pending}
						choices={[
							{ value: "true", label: txt("显示", "Show") },
							{ value: "false", label: txt("隐藏", "Hide") },
						]}
						onChange={(value) => composeChange("showAiEntry", value === "true")}
					/>
					{(
						[
							[
								"attachmentReminder",
								"附件遗漏提醒",
								"Missing attachment reminder",
							],
							["spellCheck", "正文拼写检查", "Body spell check"],
							["composeInNewWindow", "在新窗口写信", "Compose in a new window"],
						] as const
					).map(([key, zh, en]) => (
						<BooleanSetting
							key={key}
							label={txt(zh, en)}
							checked={values[key]}
							disabled={pending}
							onChange={(value) => composeChange(key, value)}
						/>
					))}
					<SettingSelect
						orientation="setting"
						label={txt("延迟发送", "Send delay")}
						value={String(values.sendDelaySeconds)}
						disabled={pending}
						onChange={(value) => {
							const delay = MAIL_SEND_DELAYS.find(
								(delay) => String(delay) === value,
							);
							if (delay !== undefined) change("sendDelaySeconds", delay);
						}}
						choices={MAIL_SEND_DELAYS.map((delay) => ({
							value: String(delay),
							label:
								delay === 0
									? txt("立即发送", "Send immediately")
									: `${delay}${txt(" 秒", " seconds")}`,
						}))}
					/>
					<NumberSetting
						label={txt(
							"群发间隔（秒，30–1800）",
							"Bulk interval (seconds, 30–1800)",
						)}
						value={values.bulkIntervalSeconds}
						disabled={pending}
						onChange={(value) => change("bulkIntervalSeconds", value)}
					/>
					<FieldDescription>
						{txt(
							"默认抄送、密送和追踪仅在创建新邮件、回复或转发草稿时应用，不改写已保存的草稿。草稿中切换发件邮箱不会重新填写收件人。",
							"Default Cc, Bcc, and tracking apply when creating a new, reply, or forwarded draft. Saved drafts are unchanged, and switching the sender in a draft does not replace its recipients.",
						)}
					</FieldDescription>
					{(["defaultCc", "defaultBcc"] as const).map((key) => (
						<DefaultAddressSetting
							key={key}
							label={
								key === "defaultCc"
									? txt("默认抄送", "Default Cc")
									: txt("默认密送", "Default Bcc")
							}
							value={key === "defaultCc" ? cc : bcc}
							disabled={pending}
							inherited={!!accountId && !Object.hasOwn(override, key)}
							canInherit={!!accountId}
							onInherit={(checked) => {
								if (checked) inheritField(key);
								else composeChange(key, values[key]);
							}}
							onChange={(value) => {
								if (key === "defaultCc") setCc(value);
								else setBcc(value);
								composeChange(key, parseDefaultRecipients(value).emails);
							}}
						/>
					))}
					{(
						[
							["defaultTracking", txt("默认邮件追踪", "Default mail tracking")],
							[
								"defaultReadReceipt",
								txt("默认请求阅读回执", "Request read receipts by default"),
							],
						] as const
					).map(([key, label]) => (
						<MailSettingRadio
							key={key}
							label={label}
							value={
								accountId && !Object.hasOwn(override, key)
									? "__inherit__"
									: String(values[key])
							}
							disabled={pending}
							choices={[
								...inheritChoice,
								{ value: "true", label: txt("开启", "On") },
								{ value: "false", label: txt("关闭", "Off") },
							]}
							onChange={(value) =>
								value === "__inherit__"
									? inheritField(key)
									: composeChange(key, value === "true")
							}
						/>
					))}
					{MAIL_COMPOSE_SCENARIOS.map((scenario) => (
						<SettingSelect
							orientation="setting"
							key={scenario}
							label={
								{
									new: txt("新邮件默认模板", "Default new message template"),
									reply: txt("回复默认模板", "Default reply template"),
									forward: txt("转发默认模板", "Default forward template"),
								}[scenario]
							}
							value={
								accountId &&
								!Object.hasOwn(override.defaultTemplates ?? {}, scenario)
									? "__inherit__"
									: (values.defaultTemplates[scenario] ?? "__none__")
							}
							disabled={pending}
							choices={[
								...(accountId
									? [
											{
												value: "__inherit__",
												label: txt(
													"继承个人默认模板",
													"Inherit the personal default",
												),
											},
										]
									: []),
								{
									value: "__none__",
									label: txt("不使用默认模板", "No default template"),
								},
								...options.templates.map((template) => ({
									value: template.id,
									label: `${template.name}${template.scope === "TEAM" ? txt("（团队）", " (team)") : ""}`,
								})),
							]}
							onChange={(value) => {
								const inherited = value === "__inherit__";
								const id = inherited
									? result.defaults.defaultTemplates[scenario]
									: value === "__none__"
										? null
										: value;
								setValues((current) => ({
									...current,
									defaultTemplates: {
										...current.defaultTemplates,
										[scenario]: id,
									},
								}));
								setOverride((current) => {
									const templates = { ...current.defaultTemplates };
									if (inherited) delete templates[scenario];
									else templates[scenario] = id;
									const next: MailPreferenceOverride = {
										...current,
										defaultTemplates: templates,
									};
									if (!Object.keys(templates).length)
										delete next.defaultTemplates;
									return next;
								});
							}}
						/>
					))}
				</MailSettingsSection>
				<MailSettingsSaveBar
					status={
						dirty
							? txt("邮件偏好有未保存的更改", "Unsaved mail preferences")
							: txt("邮件偏好无待保存更改", "No unsaved mail preferences")
					}
				>
					<Button
						type="button"
						variant="outline"
						disabled={!dirty || save.isPending || reset.isPending}
						onClick={discardChanges}
					>
						{txt("取消", "Cancel")}
					</Button>
					<Button type="submit" disabled={pending || !dirty || !valid}>
						{save.isPending
							? txt("正在保存…", "Saving…")
							: txt("保存邮件偏好", "Save mail preferences")}
					</Button>
				</MailSettingsSaveBar>
			</FieldGroup>
		</form>
	);
}

function DefaultAddressSetting({
	label,
	value,
	disabled,
	inherited,
	canInherit,
	onInherit,
	onChange,
}: {
	label: string;
	value: string;
	disabled: boolean;
	inherited: boolean;
	canInherit: boolean;
	onInherit: (checked: boolean) => void;
	onChange: (value: string) => void;
}) {
	const id = useId();
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const parsed = parseDefaultRecipients(value);
	return (
		<Field orientation="setting" data-invalid={!parsed.valid}>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<FieldContent>
				{canInherit ? (
					<FieldLabel>
						<Checkbox
							checked={inherited}
							disabled={disabled}
							onCheckedChange={(value) => onInherit(value === true)}
						/>
						{txt(
							{ parts: ["继承个人", ""], values: [label] },
							`Inherit personal ${label}`,
						)}{" "}
					</FieldLabel>
				) : null}
				<Textarea
					id={id}
					rows={3}
					value={value}
					maxLength={20000}
					disabled={disabled || inherited}
					aria-invalid={!parsed.valid}
					onChange={(event) => onChange(event.target.value)}
				/>
				<FieldDescription>
					{txt(
						"用逗号、分号或换行分隔邮箱地址，每组最多 50 个；留空表示不默认添加。",
						"Separate addresses with commas, semicolons, or new lines. Up to 50 per group; leave blank to add none by default.",
					)}
				</FieldDescription>
				{!parsed.valid ? (
					<FieldError>
						{parsed.exceedsLimit
							? txt(
									"每组最多保存 50 个不同邮箱地址。",
									"Save no more than 50 distinct addresses per group.",
								)
							: txt(
									"请填写有效的邮箱地址后再保存。",
									"Enter valid email addresses before saving.",
								)}
					</FieldError>
				) : null}
			</FieldContent>
		</Field>
	);
}

function NumberSetting({
	label,
	value,
	disabled,
	onChange,
}: {
	label: string;
	value: number;
	disabled: boolean;
	onChange: (value: number) => void;
}) {
	const id = useId();
	return (
		<Field orientation="setting">
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Input
				id={id}
				type="number"
				min={30}
				max={1800}
				step={1}
				value={value}
				disabled={disabled}
				onChange={(event) => onChange(Number(event.target.value))}
				required
			/>
		</Field>
	);
}
function BooleanSetting({
	label,
	description,
	checked,
	disabled,
	onChange,
}: {
	label: string;
	description?: string;
	checked: boolean;
	disabled: boolean;
	onChange: (value: boolean) => void;
}) {
	const id = useId();
	return (
		<Field orientation="setting">
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<FieldContent>
				<Checkbox
					id={id}
					checked={checked}
					disabled={disabled}
					onCheckedChange={(value) => onChange(value === true)}
				/>
				{description && <FieldDescription>{description}</FieldDescription>}
			</FieldContent>
		</Field>
	);
}
