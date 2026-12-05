"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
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
	SettingsActionBar,
	SettingsEmpty,
	SettingsNotice,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { Switch } from "@crm/ui/components/switch";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useState } from "react";
import { toast } from "sonner";
import { SHANGHAI_TIME_ZONE, shanghaiDate } from "@/lib/business-date";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useSyncExchangeRates } from "@/lib/use-sync-exchange-rates";

const tabParser = parseAsStringLiteral(["rates", "rule", "automation"] as const)
	.withDefault("rates")
	.withOptions({ history: "push" });
type Rate = RouterOutputs["exchangeRates"]["list"]["rows"][number];
type Audit = RouterOutputs["exchangeRates"]["history"]["rows"][number];
type Draft = Pick<Rate, "currency" | "effectiveDate" | "rate" | "version">;

const timestamp = new Intl.DateTimeFormat("zh-CN", {
	dateStyle: "short",
	timeStyle: "medium",
	timeZone: SHANGHAI_TIME_ZONE,
});
const pagingLabels = {
	previous: "上一页",
	next: "下一页",
	page: "页码",
	jump: "跳到",
	total: (total: string) => `共 ${total} 条`,
};

function auditValue(
	value: Audit["before"],
	t: ReturnType<typeof useLanguage>["t"],
) {
	if (!value) return "—";
	if ("enabled" in value) return value.enabled ? "启用" : "停用";
	if ("autoSyncEnabled" in value)
		return `${t(value.autoSyncEnabled ? "exchangeRates.automatic" : "exchangeRates.manualConfirmation")} · ${value.appreciationThresholdPercent}%`;
	return value.rate;
}

function RateHistory() {
	const trpc = useTRPC();
	const [page, setPage] = useState(1);
	const { t } = useLanguage();
	const history = useQuery(trpc.exchangeRates.history.queryOptions({ page }));
	if (history.isPending) return <p role="status">正在读取操作记录…</p>;
	if (history.isError)
		return (
			<Alert>
				<AlertDescription>{history.error.message}</AlertDescription>
				<Button
					size="sm"
					variant="outline"
					onClick={() => void history.refetch()}
				>
					重试
				</Button>
			</Alert>
		);
	const { rows, total, pageSize } = history.data;
	return (
		<div className="grid min-w-0 gap-3">
			<Table density="settings" surface>
				<TableHeader>
					<TableRow>
						<TableHead scope="col">操作</TableHead>
						<TableHead scope="col">对象</TableHead>
						<TableHead scope="col">变更前</TableHead>
						<TableHead scope="col">变更后</TableHead>
						<TableHead scope="col">操作人</TableHead>
						<TableHead scope="col">操作时间</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.length === 0 && (
						<TableRow>
							<TableCell colSpan={6}>
								<SettingsEmpty>暂无操作记录</SettingsEmpty>
							</TableCell>
						</TableRow>
					)}
					{rows.map(({ id, operation, before, after, actor, createdAt }) => (
						<TableRow key={id}>
							<TableCell>
								{
									{
										create: "新增汇率",
										update: "修改汇率",
										rule: "修改取值规则",
										automation: t("exchangeRates.automationUpdated"),
									}[operation]
								}
							</TableCell>
							<TableCell>
								{after && "currency" in after
									? `${after.currency} · ${after.effectiveDate}`
									: operation === "automation"
										? t("exchangeRates.automation")
										: "销售订单"}
							</TableCell>
							<TableCell>{auditValue(before, t)}</TableCell>
							<TableCell>{auditValue(after, t)}</TableCell>
							<TableCell>{actor ?? "—"}</TableCell>
							<TableCell>{timestamp.format(new Date(createdAt))}</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
			{total > pageSize && (
				<TablePagination
					variant="pages"
					page={page}
					total={total}
					pageSize={pageSize}
					totalPages={Math.ceil(total / pageSize)}
					onPageChange={setPage}
					labels={pagingLabels}
				/>
			)}
		</div>
	);
}

function ExchangeRateAutomation({
	rule,
	canManage,
	autoSyncAvailable,
}: {
	rule: RouterOutputs["exchangeRates"]["list"]["rule"];
	canManage: boolean;
	autoSyncAvailable: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [autoSyncEnabled, setAutoSyncEnabled] = useState(rule.autoSyncEnabled);
	const [threshold, setThreshold] = useState(rule.appreciationThresholdPercent);
	const { t } = useLanguage();
	const save = useMutation(
		trpc.exchangeRates.setAutomation.mutationOptions({
			onSuccess: async () => {
				toast.success(t("exchangeRates.automationSaved"));
				await Promise.all([
					client.invalidateQueries({ queryKey: trpc.exchangeRates.pathKey() }),
					client.invalidateQueries({ queryKey: trpc.quotations.pathKey() }),
				]);
			},
		}),
	);
	return (
		<form
			className="grid max-w-lg gap-4"
			onSubmit={(event) => {
				event.preventDefault();
				if (canManage && !save.isPending)
					save.mutate({
						autoSyncEnabled,
						appreciationThresholdPercent: threshold.trim(),
						version: rule.version,
					});
			}}
		>
			<Field orientation="horizontal">
				<div className="grid gap-1">
					<FieldLabel htmlFor="rate-auto-sync">
						{t("exchangeRates.autoSync")}
					</FieldLabel>
					<FieldDescription id="rate-auto-sync-description">
						{t("exchangeRates.autoSyncDescription")}
					</FieldDescription>
				</div>
				<Switch
					id="rate-auto-sync"
					aria-describedby="rate-auto-sync-description"
					checked={autoSyncEnabled}
					disabled={!canManage || save.isPending}
					onCheckedChange={setAutoSyncEnabled}
				/>
			</Field>
			{!autoSyncAvailable && (
				<SettingsNotice>{t("exchangeRates.manualRuntime")}</SettingsNotice>
			)}
			<Field>
				<FieldLabel htmlFor="rate-alert-threshold">
					{t("exchangeRates.threshold")}
				</FieldLabel>
				<Input
					id="rate-alert-threshold"
					aria-describedby="rate-alert-threshold-description"
					type="number"
					inputMode="decimal"
					min="0.01"
					max="99.99"
					step="0.01"
					required
					value={threshold}
					disabled={!canManage || save.isPending}
					onChange={(event) => setThreshold(event.target.value)}
				/>
				<FieldDescription id="rate-alert-threshold-description">
					{t("exchangeRates.thresholdDescription")}
				</FieldDescription>
			</Field>
			{save.error && (
				<Alert variant="destructive">
					<AlertDescription>{save.error.message}</AlertDescription>
				</Alert>
			)}
			{canManage && (
				<Button
					type="submit"
					disabled={
						save.isPending ||
						(autoSyncEnabled === rule.autoSyncEnabled &&
							Number(threshold) === Number(rule.appreciationThresholdPercent))
					}
				>
					{t("exchangeRates.saveAutomation")}
				</Button>
			)}
		</form>
	);
}

export function ExchangeRateSettings() {
	const trpc = useTRPC();
	const { t } = useLanguage();
	const client = useQueryClient();
	const [tab, setTab] = useQueryState("tab", tabParser);
	const [page, setPage] = useState(1);
	const [draft, setDraft] = useState<Draft | null>(null);
	const [historyOpen, setHistoryOpen] = useState(false);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const rates = useQuery(trpc.exchangeRates.list.queryOptions({ page }));
	const syncToday = useSyncExchangeRates();
	const refresh = () =>
		client.invalidateQueries({ queryKey: trpc.exchangeRates.pathKey() });
	const save = useMutation(
		trpc.exchangeRates.saveRate.mutationOptions({
			onSuccess: () => {
				setDraft(null);
				toast.success("汇率已保存");
			},
			onSettled: refresh,
		}),
	);
	const setting = useMutation(
		trpc.exchangeRates.setRule.mutationOptions({ onSettled: refresh }),
	);

	if (rates.isPending) return <p role="status">正在读取汇率设置…</p>;
	if (rates.isError)
		return (
			<Alert>
				<AlertDescription>{rates.error.message}</AlertDescription>
				<Button
					size="sm"
					variant="outline"
					onClick={() => void rates.refetch()}
				>
					重试
				</Button>
			</Alert>
		);

	const { rows, rule, canManage, total, pageSize, sync } = rates.data;
	return (
		<>
			<Tabs
				className="min-w-0 gap-4"
				value={tab}
				onValueChange={(value) => void setTab(tabParser.parse(value))}
			>
				<SettingsTabs
					aria-label="汇率设置"
					previousLabel="向左滚动标签"
					nextLabel="向右滚动标签"
				>
					<TabsTrigger value="rates">汇率列表</TabsTrigger>
					<TabsTrigger value="rule">单据汇率取值规则</TabsTrigger>
					<TabsTrigger value="automation">
						{t("exchangeRates.automation")}
					</TabsTrigger>
				</SettingsTabs>
				<SettingsNotice>
					主币种为人民币（CNY）。汇率按每 100 单位外币折合的人民币金额填写。
				</SettingsNotice>
				<TabsContent value="rates" className="grid min-w-0 gap-3">
					<SettingsActionBar
						actions={
							<>
								{canManage && (
									<Button
										variant="outline"
										disabled={syncToday.isPending}
										onClick={() =>
											syncToday.mutate(undefined, {
												onSuccess: ({ status }) => {
													if (status === "synced") setPage(1);
												},
											})
										}
									>
										{t(
											syncToday.isPending
												? "exchangeRates.fetching"
												: "exchangeRates.confirmToday",
										)}
									</Button>
								)}
								<Button
									variant="outline"
									onClick={(event) => {
										rememberTrigger(event.currentTarget);
										setHistoryOpen(true);
									}}
								>
									操作记录
								</Button>
								{canManage && (
									<Button
										onClick={(event) => {
											rememberTrigger(event.currentTarget);
											save.reset();
											setDraft({
												currency: "",
												effectiveDate: shanghaiDate(),
												rate: "",
												version: 0,
											});
										}}
									>
										添加币种
									</Button>
								)}
							</>
						}
					>
						<p>
							{t("exchangeRates.todayCount", {
								date: sync.date,
								count: sync.confirmedCurrencies,
							})}
						</p>
					</SettingsActionBar>
					<Table density="settings" surface>
						<TableHeader>
							<TableRow>
								<TableHead scope="col">币种</TableHead>
								<TableHead scope="col">生效日期</TableHead>
								<TableHead scope="col">每 100 单位折合 CNY</TableHead>
								<TableHead scope="col">{t("exchangeRates.source")}</TableHead>
								<TableHead scope="col">更新人</TableHead>
								<TableHead scope="col">更新时间</TableHead>
								{canManage && (
									<TableHead scope="col" className="text-right">
										操作
									</TableHead>
								)}
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.length === 0 && (
								<TableRow>
									<TableCell colSpan={canManage ? 7 : 6}>
										<SettingsEmpty>暂无外币汇率</SettingsEmpty>
									</TableCell>
								</TableRow>
							)}
							{rows.map((row) => (
								<TableRow key={`${row.currency}:${row.effectiveDate}`}>
									<TableCell>{row.currency}</TableCell>
									<TableCell>{row.effectiveDate}</TableCell>
									<TableCell className="tabular-nums">{row.rate}</TableCell>
									<TableCell>
										{t(
											row.source === "BOC_SPOT_BUY"
												? "exchangeRates.boc"
												: "exchangeRates.manual",
										)}
										{row.sourcePublishedAt && (
											<div className="text-muted-foreground">
												{t("exchangeRates.publishedAt", {
													time: timestamp.format(
														new Date(row.sourcePublishedAt),
													),
												})}
											</div>
										)}
									</TableCell>
									<TableCell>{row.updatedBy ?? "—"}</TableCell>
									<TableCell>
										{timestamp.format(new Date(row.updatedAt))}
									</TableCell>
									{canManage && (
										<TableCell className="text-right">
											<SettingsRowActions>
												<Button
													variant="link"
													size="sm"
													onClick={(event) => {
														rememberTrigger(event.currentTarget);
														save.reset();
														setDraft({
															currency: row.currency,
															effectiveDate: row.effectiveDate,
															rate: row.rate,
															version: row.version,
														});
													}}
												>
													编辑
												</Button>
											</SettingsRowActions>
										</TableCell>
									)}
								</TableRow>
							))}
						</TableBody>
					</Table>
					{total > pageSize && (
						<TablePagination
							variant="pages"
							page={page}
							total={total}
							pageSize={pageSize}
							totalPages={Math.ceil(total / pageSize)}
							onPageChange={setPage}
							labels={pagingLabels}
						/>
					)}
				</TabsContent>
				<TabsContent value="rule" className="grid min-w-0 gap-3">
					<SettingsActionBar
						actions={
							<div className="flex items-center gap-2 text-sm">
								<Switch
									aria-label="启用订单日期取值"
									aria-describedby="order-rate-rule-description"
									checked={rule.enabled}
									disabled={!canManage || setting.isPending}
									onCheckedChange={(enabled) =>
										setting.mutate({ enabled, version: rule.version })
									}
								/>
								{rule.enabled ? "已启用" : "已停用"}
							</div>
						}
					>
						<h2>销售订单</h2>
						<p
							id="order-rate-rule-description"
							className="text-sm text-muted-foreground"
						>
							新建订单按订单日期取当日或此前最近的汇率，保存后沿用该笔订单的汇率。
						</p>
					</SettingsActionBar>
					{setting.error && (
						<Alert variant="destructive">
							<AlertDescription>{setting.error.message}</AlertDescription>
						</Alert>
					)}
				</TabsContent>
				<TabsContent value="automation">
					<ExchangeRateAutomation
						key={rule.version}
						rule={rule}
						canManage={canManage}
						autoSyncAvailable={sync.autoSyncAvailable}
					/>
				</TabsContent>
			</Tabs>
			<Dialog
				open={!!draft && canManage}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setDraft(null);
				}}
			>
				{draft && (
					<DialogContent scrollable onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>
								{draft.version ? "编辑汇率" : "添加币种汇率"}
							</DialogTitle>
							<DialogDescription>
								同一币种的不同生效日可分别设置汇率。
							</DialogDescription>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								if (!save.isPending && canManage) save.mutate(draft);
							}}
						>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="rate-currency">币种代码</FieldLabel>
									<Input
										id="rate-currency"
										required
										maxLength={3}
										pattern="[A-Za-z]{3}"
										readOnly={draft.version > 0}
										value={draft.currency}
										onChange={(event) =>
											setDraft({
												...draft,
												currency: event.target.value.toUpperCase(),
											})
										}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="rate-effective">生效日期</FieldLabel>
									<Input
										id="rate-effective"
										required
										type="date"
										readOnly={draft.version > 0}
										value={draft.effectiveDate}
										onChange={(event) =>
											setDraft({ ...draft, effectiveDate: event.target.value })
										}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="rate-value">
										每 100 单位折合 CNY
									</FieldLabel>
									<Input
										id="rate-value"
										required
										inputMode="decimal"
										value={draft.rate}
										onChange={(event) =>
											setDraft({ ...draft, rate: event.target.value })
										}
									/>
								</Field>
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
								<Button type="submit" disabled={save.isPending}>
									保存
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				)}
			</Dialog>
			<Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
				<DialogContent scrollable size="wide" onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>操作记录</DialogTitle>
						<DialogDescription>查看汇率及取值规则的变更。</DialogDescription>
					</DialogHeader>
					{historyOpen && <RateHistory />}
				</DialogContent>
			</Dialog>
		</>
	);
}
