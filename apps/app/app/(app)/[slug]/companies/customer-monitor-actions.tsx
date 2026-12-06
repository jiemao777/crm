"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { ComposeDialog } from "../mail/compose-dialog";
import type { MonitorSignal } from "./customer-monitor";

const fieldNames: Record<string, [string, string]> = {
	name: ["公司名称", "Company name"],
	phone: ["座机", "Phone"],
	website: ["公司网址", "Website"],
	customerType: ["客户类型", "Customer type"],
	address: ["详细地址", "Address"],
	industry: ["行业", "Industry"],
	country: ["国家/地区", "Country/region"],
	city: ["城市", "City"],
	description: ["客户描述", "Description"],
};
const typeNames: Record<string, [string, string]> = {
	LEAD: ["线索", "Lead"],
	BUYER: ["采购商", "Buyer"],
	DISTRIBUTOR: ["分销商", "Distributor"],
	AGENT: ["代理商", "Agent"],
	CUSTOMER: ["客户", "Customer"],
};

export function CustomerMonitorActions({
	signal,
	companyName,
	recipient,
}: {
	signal: MonitorSignal;
	companyName: string;
	recipient?: { email: string | null; name: string | null };
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const fieldLabel = (field: string) => {
		const label = fieldNames[field];
		return label ? text(...label) : field;
	};
	const [open, setOpen] = useState(false);
	const [edited, setEdited] = useState<Record<string, string>>({});
	const [editing, setEditing] = useState<string[]>([]);
	const [selected, setSelected] = useState<string[]>([]);
	const [subject, setSubject] = useState("");
	const [body, setBody] = useState("");
	const [compose, setCompose] = useState(false);
	const refresh = async () => {
		await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
		setOpen(false);
	};
	const apply = useMutation(
		trpc.companies.applyMonitorFields.mutationOptions({ onSuccess: refresh }),
	);
	const ignore = useMutation(
		trpc.companies.ignoreMonitor.mutationOptions({ onSuccess: refresh }),
	);
	const generate = useMutation(
		trpc.companies.generateMonitorMail.mutationOptions({
			onSuccess: (result) => {
				setSubject(result.subject);
				setBody(result.body);
			},
		}),
	);
	const profile = signal.category === "PROFILE_CHANGED";
	const validGeneration = generate.data?.signalId === signal.id;
	const busy = apply.isPending || ignore.isPending || generate.isPending;
	const display = (field: string, value: string | null) =>
		value
			? field === "customerType" && typeNames[value]
				? text(...typeNames[value])
				: value
			: "—";
	return (
		<div className="flex items-center gap-1">
			<Button
				variant="ghost"
				size="sm"
				disabled={
					profile
						? !access.can("company", "update")
						: !access.can("mail", "create")
				}
				onClick={(event) => {
					event.stopPropagation();
					setSelected([]);
					setEdited({});
					setEditing([]);
					apply.reset();
					ignore.reset();
					setOpen(true);
					if (!profile && !validGeneration)
						generate.mutate({
							id: signal.id,
							language: language === "en" ? "en" : "zh",
						});
				}}
			>
				{profile
					? text("检查更新", "Check updates")
					: text("生成邮件", "Generate email")}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!busy) setOpen(value);
				}}
			>
				<DialogContent
					data-customer-monitor=""
					surface="customer"
					size="wide"
					scrollable
					onClick={(event) => event.stopPropagation()}
				>
					<DialogHeader>
						<DialogTitle>
							{companyName} -{" "}
							{profile
								? text("资料更新", "Profile updates")
								: text("生成邮件", "Generate email")}
						</DialogTitle>
					</DialogHeader>
					<div className="min-h-0 space-y-4 overflow-y-auto">
						{profile ? (
							<>
								<p role="status">
									{text(
										"AI通过近期沟通内容分析，发现该客户部分资料字段有更新，请勾选需要更新覆盖的字段",
										"AI identified profile updates in recent communications. Select the fields to overwrite.",
									)}
								</p>
								<div data-monitor-compare="header">
									<strong>{text("现有资料字段", "Current profile")}</strong>
									<label className="flex items-center gap-2">
										<Checkbox
											aria-label={text("全选更新字段", "Select all updates")}
											disabled={!signal.proposals.length || busy}
											checked={
												selected.length === signal.proposals.length &&
												selected.length > 0
													? true
													: selected.length
														? "indeterminate"
														: false
											}
											onCheckedChange={(value) =>
												setSelected(
													value ? signal.proposals.map((row) => row.field) : [],
												)
											}
										/>
										{text("已识别出客户更新字段", "Identified updates")}
									</label>
								</div>
								{!signal.proposals.length && (
									<p role="status">
										{text(
											"暂无可覆盖的字段建议。请在模型额度恢复后刷新监控；已发生的资料变更不会重复覆盖。",
											"No actionable field suggestions. Refresh monitoring when model quota is available; existing edits are not reapplied.",
										)}
									</p>
								)}
								{signal.proposals.map((row) => (
									<div key={row.field} data-monitor-compare="row">
										<div>
											<p className="text-muted-foreground">
												{fieldLabel(row.field)}
											</p>
											<p className="break-words">
												{display(row.field, row.currentValue)}
											</p>
										</div>
										<div>
											<label className="flex items-center gap-2">
												<Checkbox
													aria-label={fieldLabel(row.field)}
													disabled={busy}
													checked={selected.includes(row.field)}
													onCheckedChange={(checked) =>
														setSelected((previous) =>
															checked
																? [...previous, row.field]
																: previous.filter(
																		(field) => field !== row.field,
																	),
														)
													}
												/>
												{fieldLabel(row.field)}
											</label>
											<div className="flex items-start gap-2">
												{editing.includes(row.field) ? (
													row.field === "customerType" ? (
														<Select
															value={edited[row.field] ?? row.proposedValue}
															onValueChange={(value) =>
																setEdited((previous) => ({
																	...previous,
																	[row.field]: value,
																}))
															}
														>
															<SelectTrigger
																aria-label={text(
																	"客户类型更新值",
																	"New customer type",
																)}
															>
																<SelectValue />
															</SelectTrigger>
															<SelectContent>
																{Object.entries(typeNames).map(
																	([value, label]) => (
																		<SelectItem key={value} value={value}>
																			{text(...label)}
																		</SelectItem>
																	),
																)}
															</SelectContent>
														</Select>
													) : (
														<Input
															aria-label={`${fieldLabel(row.field)} ${text("更新值", "new value")}`}
															maxLength={2000}
															value={edited[row.field] ?? row.proposedValue}
															onChange={(event) =>
																setEdited((previous) => ({
																	...previous,
																	[row.field]: event.target.value,
																}))
															}
														/>
													)
												) : (
													<p className="min-w-0 flex-1 break-words">
														{display(
															row.field,
															edited[row.field] ?? row.proposedValue,
														)}
													</p>
												)}
												<Button
													variant="ghost"
													size="sm"
													disabled={busy}
													onClick={() =>
														setEditing((previous) =>
															previous.includes(row.field)
																? previous.filter(
																		(field) => field !== row.field,
																	)
																: [...previous, row.field],
														)
													}
												>
													{text("编辑", "Edit")}
												</Button>
											</div>
											<details className="mt-2 text-xs text-muted-foreground">
												<summary>{text("查看依据", "View source")}</summary>
												<p className="whitespace-pre-wrap break-words">
													{row.quote}
												</p>
												<p>{row.evidenceId}</p>
											</details>
										</div>
									</div>
								))}
							</>
						) : (
							<>
								<p>{signal.summary}</p>
								<p className="text-muted-foreground">
									{text(
										"根据当前监控依据生成邮件，生成后可编辑并进入写信窗口检查。",
										"Generate from the current monitoring evidence, then edit and review in the composer.",
									)}
								</p>
								{generate.isPending && (
									<p role="status">
										{text("正在生成邮件…", "Generating email…")}
									</p>
								)}
								{validGeneration && (
									<>
										<label className="block space-y-2">
											{text("主题", "Subject")}
											<Input
												value={subject}
												onChange={(event) => setSubject(event.target.value)}
											/>
										</label>
										<label className="block space-y-2">
											{text("邮件内容", "Email content")}
											<Textarea
												rows={10}
												value={body}
												onChange={(event) => setBody(event.target.value)}
											/>
										</label>
										<p className="text-xs text-muted-foreground">
											{text(
												"AI 生成内容需人工核实。",
												"Review AI-generated content before use.",
											)}{" "}
											{generate.data?.evidenceIds.join(" · ")}
										</p>
									</>
								)}
							</>
						)}
						{(apply.error || ignore.error || generate.error) && (
							<p role="alert">
								{(apply.error || ignore.error || generate.error)?.message}
							</p>
						)}
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => setOpen(false)}
						>
							{text("取消", "Cancel")}
						</Button>
						{profile ? (
							<>
								<Button
									variant="outline"
									disabled={busy}
									onClick={() => ignore.mutate({ id: signal.id })}
								>
									{text("忽略更新", "Ignore updates")}
								</Button>
								<Button
									disabled={
										busy ||
										!selected.length ||
										selected.some(
											(field) =>
												edited[field] !== undefined && !edited[field]?.trim(),
										)
									}
									onClick={() =>
										apply.mutate({
											id: signal.id,
											companyId: signal.companyId,
											fields: selected,
											values: Object.fromEntries(
												Object.entries(edited).filter(([field]) =>
													selected.includes(field),
												),
											),
										})
									}
								>
									{text("更新", "Update")}
								</Button>
							</>
						) : (
							<>
								<Button
									variant="outline"
									disabled={busy}
									onClick={() =>
										generate.mutate({
											id: signal.id,
											language: language === "en" ? "en" : "zh",
										})
									}
								>
									{validGeneration
										? text("重新生成", "Regenerate")
										: text("一键生成", "Generate")}
								</Button>
								{validGeneration && (
									<Button
										disabled={busy || !subject.trim() || !body.trim()}
										onClick={() => {
											setOpen(false);
											setCompose(true);
										}}
									>
										{text("使用并编辑邮件", "Use in composer")}
									</Button>
								)}
							</>
						)}
					</DialogFooter>
				</DialogContent>
			</Dialog>
			{compose && (
				<ComposeDialog
					initial={{
						to: recipient?.email
							? [{ email: recipient.email, name: recipient.name }]
							: [],
						subject,
						body,
						composeMode: "NEW",
					}}
					onOpenChange={setCompose}
					onSent={() => setCompose(false)}
				/>
			)}
		</div>
	);
}
