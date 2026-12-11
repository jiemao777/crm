"use client";

import {
	logisticsKindOptions,
	partnerDocumentOptions,
} from "@crm/db/partner-field-options";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { CardPanel, CardTitle } from "@crm/ui/components/card";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { StatusBadge } from "@crm/ui/components/status-badge";
import { StatusIndicator } from "@crm/ui/components/status-indicator";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { countries, currencies } from "@/components/partner-profile-form";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	ShippingAccessNotice,
	useShippingAccess,
} from "../../shipments/shipping-ui";
import {
	LogisticsCreateSidebar,
	LogisticsPaste,
} from "./logistics-create-assist";
import { LogisticsAttachment } from "./logistics-create-attachment";
import {
	bankFieldErrors,
	bankFields,
	basicFields,
	countMoreFields,
	type LogisticsDraft,
	type LogisticsField,
	logisticsReadiness,
	moreFields,
	requiredLogisticsErrors,
	requiredLogisticsKeys,
} from "./logistics-create-fields";

const choices = {
	kind: logisticsKindOptions,
	countryCode: countries,
	settlementCurrency: currencies,
	documentType: partnerDocumentOptions,
};
const unassigned = "__unassigned__";
const fieldGrid = "grid min-w-0 gap-x-4 gap-y-3 sm:grid-cols-2";

function FormSection({
	title,
	hint,
	children,
}: {
	title: string;
	hint: string;
	children: ReactNode;
}) {
	return (
		<CardPanel size="auto">
			<div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b px-4 py-3">
				<CardTitle>
					<h2 className="font-semibold">{title}</h2>
				</CardTitle>
				<p className="text-muted-foreground text-xs">{hint}</p>
			</div>
			<div className={`${fieldGrid} p-4`}>{children}</div>
		</CardPanel>
	);
}

function CreateHeader({
	href,
	busy = false,
	reviewEnabled,
}: {
	href: string;
	busy?: boolean;
	reviewEnabled?: boolean;
}) {
	return (
		<header className="flex flex-wrap items-start justify-between gap-3">
			<div className="grid gap-1">
				<div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
					<h1 className="font-semibold text-xl">新建物流公司</h1>
					<Badge variant="tag">档案编号自动生成</Badge>
					{reviewEnabled === true && (
						<StatusBadge tone="warning">提交后进入档案审核</StatusBadge>
					)}
					{reviewEnabled === false && (
						<Badge variant="tag">提交后直接生效</Badge>
					)}
				</div>
				<p className="text-muted-foreground text-sm">
					填写公司名称、电话、地址与优势即可提交。补充收款资料后，请款时可带出默认账号。
				</p>
			</div>
			{busy ? (
				<Button type="button" variant="outline" disabled>
					<ArrowLeft aria-hidden="true" />
					返回物流列表
				</Button>
			) : (
				<Button asChild variant="outline">
					<Link href={href}>
						<ArrowLeft aria-hidden="true" />
						返回物流列表
					</Link>
				</Button>
			)}
		</header>
	);
}

export function CreateLogistics() {
	const access = useShippingAccess("logistics");
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const allowed = access.read && access.create;
	const options = useQuery({
		...trpc.partnerReviews.formOptions.queryOptions({ kind: "logistics" }),
		enabled: allowed,
	});
	const review = useQuery({
		...trpc.partnerReviews.list.queryOptions(
			{ kind: "logistics", status: "pending", page: 1 },
			{ select: (data) => data.enabled },
		),
		enabled: allowed,
	});
	const listHref = url("/logistics");
	if (!allowed || !options.data)
		return (
			<div className="mx-auto grid w-full max-w-[1120px] gap-4 px-4 py-5 sm:px-6">
				<CreateHeader href={listHref} reviewEnabled={review.data} />
				{!allowed ? (
					<ShippingAccessNotice access={access} />
				) : options.isError ? (
					<div className="flex flex-wrap items-center gap-2">
						<p role="alert">读取表单权限失败。</p>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => void options.refetch()}
						>
							重试
						</Button>
					</div>
				) : (
					<p role="status">正在读取表单…</p>
				)}
			</div>
		);

	return (
		<LogisticsCreateForm
			listHref={listHref}
			reviewEnabled={review.data}
			canAttachBank={options.data.canAttachBank}
			attachmentsEnabled={options.data.attachmentsEnabled}
		/>
	);
}

function LogisticsCreateForm({
	listHref,
	reviewEnabled,
	canAttachBank,
	attachmentsEnabled,
}: {
	listHref: string;
	reviewEnabled: boolean | undefined;
	canAttachBank: boolean;
	attachmentsEnabled: boolean;
}) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const router = useRouter();
	const url = useWorkspaceUrl();
	const save = useMutation(trpc.shipments.logisticsSave.mutationOptions());
	const prefix = useId();
	const [draft, setDraft] = useState<LogisticsDraft>({ kind: "other" });
	const [documentType, setDocumentType] = useState("business_license");
	const [file, setFile] = useState<File | null>(null);
	const [rejectedFile, setRejectedFile] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [errors, setErrors] = useState<Record<string, string | undefined>>({});
	const submitting = useRef(false);
	const requestId = useRef<string | undefined>(undefined);
	const ticket = useRef<{ file: File; type: string; id: string } | null>(null);
	const currentFile = attachmentsEnabled ? file : null;
	const readiness = logisticsReadiness(draft, {
		canAttachBank,
		attachmentsEnabled,
		hasFile: !!currentFile,
	});
	const bankErrors = canAttachBank ? bankFieldErrors(draft) : {};
	const moreCount = countMoreFields(draft);

	function updateDraft(values: LogisticsDraft) {
		setDraft((current) => ({ ...current, ...values }));
		setErrors((current) => ({
			...current,
			...Object.fromEntries(Object.keys(values).map((key) => [key, undefined])),
		}));
		setError("");
	}

	function selectFile(next: File | null) {
		setFile(next);
		setRejectedFile("");
		setErrors((current) => ({ ...current, file: undefined }));
		ticket.current = null;
	}

	function locate(key: string) {
		const input = document.getElementById(`${prefix}-${key}`);
		const details = input?.closest("details");
		if (details) details.open = true;
		input?.focus();
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (submitting.current) return;
		const { number, bankName, swiftCode, bankNotes, ...profile } = draft;
		const bank = { number, bankName, swiftCode, bankNotes };
		const issues: Record<string, string | undefined> = {
			...requiredLogisticsErrors(draft),
		};
		Object.assign(issues, bankErrors);
		const email = event.currentTarget.elements.namedItem("email");
		if (email instanceof HTMLInputElement && !email.validity.valid)
			issues.email = "请输入有效的邮箱地址";
		if (attachmentsEnabled && rejectedFile) issues.file = rejectedFile;
		setErrors(issues);
		setError("");
		const first = Object.keys(issues)[0];
		if (first) {
			locate(first);
			return;
		}

		submitting.current = true;
		setBusy(true);
		let savedSuccessfully = false;
		try {
			let attachmentId: string | undefined;
			if (currentFile) {
				if (
					ticket.current?.file !== currentFile ||
					ticket.current.type !== documentType
				) {
					const body = new FormData();
					body.append("file", currentFile);
					const response = await fetch(
						`/api/partner-attachments/logistics?type=${encodeURIComponent(documentType)}`,
						{
							method: "POST",
							headers: { "x-partner-upload": "1" },
							body,
						},
					);
					const payload = await response.json().catch(() => null);
					if (!response.ok || typeof payload?.id !== "string") {
						setErrors({
							file:
								typeof payload?.message === "string"
									? payload.message
									: "附件上传失败，请重试",
						});
						locate("file");
						return;
					}
					ticket.current = {
						file: currentFile,
						type: documentType,
						id: payload.id,
					};
				}
				attachmentId = ticket.current.id;
			}
			requestId.current ??= Array.from(
				crypto.getRandomValues(new Uint8Array(16)),
				(byte) => byte.toString(16).padStart(2, "0"),
			).join("");
			const saved = await save.mutateAsync({
				...profile,
				...(canAttachBank && Object.values(bank).some(Boolean) ? bank : {}),
				name: draft.name ?? "",
				active: true,
				requestId: requestId.current,
				attachmentId,
			});
			savedSuccessfully = true;
			await cache.partner("logistics").catch(() => undefined);
			const reviewPending = "reviewPending" in saved;
			toast.success(reviewPending ? "已提交档案审核" : "物流公司已保存", {
				richColors: false,
				classNames: { icon: "text-primary" },
			});
			router.replace(
				reviewPending
					? listHref
					: url(`/logistics/${encodeURIComponent(saved.id)}`),
			);
		} catch (cause) {
			const message =
				cause instanceof Error ? cause.message : "保存失败，请重试";
			const data =
				cause && typeof cause === "object" && "data" in cause
					? cause.data
					: null;
			const invalidField =
				data && typeof data === "object" && "invalidField" in data
					? data.invalidField
					: null;
			if (
				typeof invalidField === "string" &&
				document.getElementById(`${prefix}-${invalidField}`)
			) {
				setErrors({ [invalidField]: message });
				requestAnimationFrame(() => locate(invalidField));
			} else setError(message);
		} finally {
			if (!savedSuccessfully) {
				setBusy(false);
				submitting.current = false;
			}
		}
	}

	function renderField({ key, label, max, type, hint, wide }: LogisticsField) {
		const id = `${prefix}-${key}`;
		const value = key === "documentType" ? documentType : (draft[key] ?? "");
		const options =
			key in choices ? choices[key as keyof typeof choices] : undefined;
		const issue = errors[key];
		const input = {
			id,
			name: key,
			disabled: busy,
			"aria-invalid": !!issue,
			"aria-describedby":
				[hint && `${id}-hint`, issue && `${id}-error`]
					.filter(Boolean)
					.join(" ") || undefined,
		};
		function change(next: string) {
			if (key === "documentType") setDocumentType(next);
			else
				updateDraft({
					[key]: key === "swiftCode" ? next.toUpperCase().slice(0, max) : next,
				});
		}
		const isRequired = requiredLogisticsKeys.has(key);
		return (
			<div key={key} className={wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
				<Field>
					<FieldLabel htmlFor={id}>
						{label}
						{isRequired && (
							<span className="text-destructive" aria-hidden="true">
								*
							</span>
						)}
					</FieldLabel>
					{options ? (
						<Select
							name={key}
							disabled={busy}
							value={value || unassigned}
							onValueChange={(next) => change(next === unassigned ? "" : next)}
						>
							<SelectTrigger {...input}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{key !== "kind" && key !== "documentType" && (
									<SelectItem value={unassigned}>未选择</SelectItem>
								)}
								{options.map((option) => (
									<SelectItem key={option.value} value={option.value}>
										{option.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					) : type === "textarea" ? (
						<Textarea
							{...input}
							required={isRequired}
							value={value}
							maxLength={max}
							onChange={(event) => change(event.target.value)}
						/>
					) : (
						<Input
							{...input}
							type={type ?? "text"}
							required={isRequired}
							value={value}
							maxLength={max}
							spellCheck={key === "swiftCode" ? false : undefined}
							onChange={(event) => change(event.target.value)}
						/>
					)}
					{hint && (
						<FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
					)}
					{issue && <FieldError id={`${id}-error`}>{issue}</FieldError>}
				</Field>
			</div>
		);
	}

	let incomplete = "";
	if (!readiness.hasRequired) incomplete = "请补齐必填项（公司名称、电话、地址、优势）";
	else if (Object.keys(bankErrors).length) incomplete = "请检查收款银行信息";
	else if (attachmentsEnabled && rejectedFile) incomplete = "请检查资质附件";
	else if (Object.values(errors).some(Boolean))
		incomplete = "请检查表单中的提示";
	const readyLabel = readiness.bank
		? "必填项已就绪 · 含默认收款账号"
		: "必填项已就绪";
	return (
		<form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
			<div className="relative min-h-0 flex-1 overflow-y-auto">
				<div className="mx-auto grid w-full max-w-[1120px] gap-5 px-4 pt-5 pb-8 sm:px-6">
					<CreateHeader
						href={listHref}
						busy={busy}
						reviewEnabled={reviewEnabled}
					/>
					<div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
						<div className="grid min-w-0 gap-4">
							<LogisticsPaste
								canAttachBank={canAttachBank}
								draft={draft}
								disabled={busy}
								onApply={updateDraft}
							/>
							<FormSection title="基础信息" hint="公司名称、电话、地址、优势为必填项。">
								{basicFields.map(renderField)}
							</FormSection>
							{canAttachBank && (
								<FormSection
									title="收款银行信息（可选）"
									hint="填写任一银行项后，收款账号与银行全名为必填项。"
								>
									{bankFields.map(renderField)}
								</FormSection>
							)}
							{attachmentsEnabled && (
								<FormSection
									title="资质附件（可选）"
									hint="可随档案提交营业执照、开户资料等文件。"
								>
									{renderField({
										key: "documentType",
										label: "文件类型",
										max: 40,
									})}
									<LogisticsAttachment
										id={`${prefix}-file`}
										file={currentFile}
										error={errors.file}
										rejected={rejectedFile}
										disabled={busy}
										onChange={selectFile}
										onReject={(message) => {
											setRejectedFile(message);
											setErrors((current) => ({ ...current, file: undefined }));
										}}
									/>
								</FormSection>
							)}
							<CardPanel size="auto">
								<details className="group">
									<summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
										<span className="flex min-w-0 items-center gap-2">
											<ChevronRight
												className="size-4 shrink-0 text-muted-foreground group-open:rotate-90"
												aria-hidden="true"
											/>
											<span className="shrink-0 font-medium text-sm">
												更多信息
											</span>
											<span className="hidden truncate text-muted-foreground text-xs sm:inline">
												{moreFields.map(({ label }) => label).join("、")}
											</span>
										</span>
										<StatusBadge tone="neutral" aria-live="polite">
											已填 {moreCount} / {moreFields.length}
										</StatusBadge>
									</summary>
									<div className={`${fieldGrid} border-t p-4`}>
										{moreFields.map(renderField)}
									</div>
								</details>
							</CardPanel>
						</div>
						<LogisticsCreateSidebar
							draft={draft}
							readiness={readiness}
							canAttachBank={canAttachBank}
							attachmentsEnabled={attachmentsEnabled}
							reviewEnabled={reviewEnabled}
						/>
					</div>
				</div>
			</div>
			<footer className="sticky bottom-0 z-10 shrink-0 border-t bg-card">
				<div className="mx-auto grid w-full max-w-[1120px] gap-2 px-4 py-3 sm:px-6">
					{error && (
						<Alert variant="destructive">
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<div className="flex flex-wrap items-center justify-between gap-2">
						<StatusIndicator
							role="status"
							size="sm"
							busy={busy}
							color={incomplete ? undefined : "var(--color-primary)"}
							label={busy ? "正在提交…" : incomplete || readyLabel}
						/>
						<div className="ml-auto flex flex-wrap justify-end gap-2">
							<Button
								type="button"
								variant="outline"
								disabled={busy}
								onClick={() => router.push(listHref)}
							>
								取消
							</Button>
							<Button type="submit" disabled={busy}>
								提交新建物流公司
							</Button>
						</div>
					</div>
				</div>
			</footer>
		</form>
	);
}
