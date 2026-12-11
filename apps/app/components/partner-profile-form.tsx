"use client";

import {
	logisticsKindOptions,
	normalizeLogisticsKind,
	partnerDocumentOptions,
} from "@crm/db/partner-field-options";
import { Incoterm } from "@crm/db/enums";
import { customerCountryOptions } from "@crm/db/customer-country-regions";
import { Button } from "@crm/ui/components/button";
import { Card, CardTitle } from "@crm/ui/components/card";
import {
	Field,
	FieldLabel,
	FieldDescription,
	FieldError,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
	currencyChoices,
	currencyLabel,
} from "@/components/finance/finance-labels";
import { useTRPC } from "@/lib/trpc/client";

type Choice = { value: string; label: string };
export function withHistoricalChoice(
	options: readonly Choice[],
	value: string,
) {
	return value && !options.some((o) => o.value === value)
		? [...options, { value, label: value }]
		: options;
}
export const countries = customerCountryOptions("zh");
export const currencies = currencyChoices.map((value) => ({
	value,
	label: currencyLabel(value),
}));
export const terms = Object.values(Incoterm).map((value) => ({
	value,
	label: value === "OTHER" ? "其他" : value,
}));
const defaultChoice = "__unassigned__";
function formRequestId() {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}
type Kind = "supplier" | "logistics";
type Profile = { id: string; code: string } & Record<string, unknown>;
type FormValues = Record<string, string> & { name: string };
const textOf = (data: FormData, key: string) => String(data.get(key) ?? "");
function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<Card variant="workspace">
			<CardTitle>
				<h2>{title}</h2>
			</CardTitle>
			<div className="grid gap-4 sm:grid-cols-2">{children}</div>
		</Card>
	);
}

export function PartnerProfileForm({
	kind,
	row,
	onCancel,
	onSave,
}: {
	kind: Kind;
	row?: Profile;
	onCancel: () => void;
	onSave: (values: FormValues) => Promise<void>;
}) {
	const trpc = useTRPC();
	const options = useQuery(
		trpc.partnerReviews.formOptions.queryOptions({ kind }),
	);
	const prefix = useId();
	const requestId = useRef<string | undefined>(undefined);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [errors, setErrors] = useState<Record<string, string>>({});
	const ticket = useRef<{ file: File; type: string; id: string } | null>(null);
	const supplier = kind === "supplier";
	const name = supplier ? "供应商" : "物流公司";
	function field(
		key: string,
		label: string,
		max: number,
		props: {
			options?: readonly Choice[];
			type?: string;
			wide?: boolean;
			hint?: string;
			value?: string;
			pattern?: string;
		} = {},
	) {
		const id = prefix + "-" + key;
		const initial = String(row?.[key] ?? props.value ?? "");
		const value = key === "kind" ? normalizeLogisticsKind(initial) : initial;
		const common = {
			id,
			name: key,
			"aria-invalid": !!errors[key],
			"aria-describedby":
				[props.hint && id + "-hint", errors[key] && id + "-error"]
					.filter(Boolean)
					.join(" ") || undefined,
		};
		return (
			<div className={props.wide ? "sm:col-span-2" : undefined}>
				<Field>
					<FieldLabel htmlFor={id}>
						{label}
						{key === "name" ? "（必填）" : ""}
					</FieldLabel>
					{props.options ? (
						<Select name={key} defaultValue={value || defaultChoice}>
							<SelectTrigger {...common}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{!["status", "active", "documentType"].includes(key) &&
									(key !== "kind" || row) && (
										<SelectItem value={defaultChoice}>
											{key === "salespersonId" ? "未指派" : "未选择"}
										</SelectItem>
									)}
								{withHistoricalChoice(props.options, value).map((o) => (
									<SelectItem key={o.value} value={o.value}>
										{o.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					) : props.type === "textarea" ? (
						<Textarea {...common} defaultValue={value} maxLength={max} />
					) : (
						<Input
							{...common}
							type={props.type || "text"}
							defaultValue={value}
							maxLength={max}
							min={props.type === "number" ? 0 : undefined}
							max={props.type === "number" ? 3650 : undefined}
							required={key === "name"}
							pattern={props.pattern}
						/>
					)}
					{props.hint && (
						<FieldDescription id={id + "-hint"}>{props.hint}</FieldDescription>
					)}
					{errors[key] && (
						<FieldError id={id + "-error"}>{errors[key]}</FieldError>
					)}
				</Field>
			</div>
		);
	}
	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const form = event.currentTarget,
			data = new FormData(form);
		const issues: Record<string, string> = {};
		if (!textOf(data, "name").trim()) issues.name = "请填写公司名称";
		for (const el of Array.from(form.elements)) {
			if (el instanceof HTMLInputElement && !el.validity.valid)
				issues[el.name] =
					el.name === "swiftCode"
						? "SWIFT 须为 1 至 11 位大写字母或数字"
						: el.name === "email"
							? "请输入有效的邮箱地址"
							: el.name === "paymentNetDays"
								? "账期须为 0 至 3650 的整数"
								: "请检查此字段";
		}
		const bank = ["number", "bankName", "swiftCode", "bankNotes"];
		const hasBank = bank.some((k) => textOf(data, k) !== "");
		if (hasBank) {
			if (!textOf(data, "number").trim()) issues.number = "请填写收款账号";
			if (!textOf(data, "bankName").trim()) issues.bankName = "请填写银行全名";
		}
		const file = data.get("file");
		if (
			file instanceof File &&
			file.name &&
			(!file.size ||
				file.size > 20 * 1024 * 1024 ||
				!/\.(pdf|png|jpe?g|gif|webp|docx?|xlsx?|csv)$/i.test(file.name))
		)
			issues.file = "请选择支持格式的非空文件，最大 20 MB";
		const locate = (key: string) => {
			const target = document.getElementById(prefix + "-" + key);
			if (target instanceof HTMLElement) {
				const details = target.closest("details");
				if (details) details.open = true;
				target.focus();
			}
		};
		setErrors(issues);
		setError("");
		const first = Object.keys(issues)[0];
		if (first) {
			locate(first);
			return;
		}
		setBusy(true);
		try {
			const values: FormValues = {
				name: textOf(data, "name"),
				...(!row && { requestId: (requestId.current ??= formRequestId()) }),
			};
			for (const [key, value] of data)
				if (
					typeof value === "string" &&
					key !== "documentType" &&
					(hasBank || !bank.includes(key))
				)
					values[key] = value === defaultChoice ? "" : value;
			if (file instanceof File && file.name) {
				const type = textOf(data, "documentType") || "other";
				if (
					!ticket.current ||
					ticket.current.file !== file ||
					ticket.current.type !== type
				) {
					const body = new FormData();
					body.append("file", file);
					const response = await fetch(
						"/api/partner-attachments/" +
							kind +
							"?type=" +
							encodeURIComponent(type),
						{ method: "POST", headers: { "x-partner-upload": "1" }, body },
					);
					if (!response.ok) {
						const message =
							(await response.json().catch(() => null))?.message ||
							"附件上传失败";
						setErrors({ file: message });
						locate("file");
						return;
					}
					ticket.current = { file, type, id: (await response.json()).id };
				}
				values.attachmentId = ticket.current.id;
			}
			await onSave(values);
		} catch (e) {
			const message = e instanceof Error ? e.message : "保存失败，请重试";
			const data = e && typeof e === "object" && "data" in e ? e.data : null;
			if (
				data &&
				typeof data === "object" &&
				"invalidField" in data &&
				typeof data.invalidField === "string" &&
				document.getElementById(prefix + "-" + data.invalidField)
			) {
				setErrors({ [data.invalidField]: message });
				locate(data.invalidField);
			} else setError(message);
		} finally {
			setBusy(false);
		}
	}
	if (!options.data)
		return (
			<p role="status">
				{options.isError ? "读取表单权限失败，请刷新重试" : "正在读取表单…"}
			</p>
		);
	return (
		<form noValidate onSubmit={submit} className="flex flex-col gap-4">
			<p>
				{row
					? "档案编号：" + row.code
					: "编号由系统在建档时自动生成，无需手填。"}
			</p>
			<Section title="基础信息">
				{field(
					"shortName",
					supplier ? "供应商简称" : "简称",
					supplier ? 160 : 120,
					{
						hint: supplier
							? "填写业务口头叫法，搜索时与公司全称一起匹配。"
							: undefined,
					},
				)}
				{field("name", "公司名称", supplier ? 300 : 250)}
				{!supplier &&
					field("kind", "类型", 80, {
						options: logisticsKindOptions,
						value: row ? "" : "other",
					})}
				{field("phone", "电话", 100, { type: "tel" })}
				{field("website", "网站", supplier ? 1000 : 500)}
				{supplier &&
					field("salespersonId", "负责业务员", 100, {
						options: options.data.members.map((m) => ({
							value: m.id,
							label: m.name,
						})),
					})}
				{field("address", "地址", 1000, { wide: true })}
				{field("advantages", "优势", 2000, { type: "textarea", wide: true })}
				{supplier && !row && (
					<p className="sm:col-span-2">
						新建后状态为「线索」。启用档案审核时，审核通过后才能用于下单。
					</p>
				)}
				{row &&
					(supplier
						? field("status", "状态", 40, {
								options: [
									{ value: "lead", label: "线索" },
									{ value: "intent", label: "洽谈中" },
									{ value: "deal", label: "已合作" },
									{ value: "archived", label: "已归档" },
								],
							})
						: field("active", "状态", 5, {
								options: [
									{ value: "true", label: "启用" },
									{ value: "false", label: "停用" },
								],
							}))}
			</Section>
			{!row && (
				<Section title="银行信息（可选）">
					{options.data.canAttachBank ? (
						<>
							{field("number", "收款账号", 200, {
								hint: "允许空格，将按原文保存。建档后作为默认收款账号。",
							})}
							{field("bankName", "银行全名", 300)}
							{field("swiftCode", "SWIFT", 11, { pattern: "[A-Z0-9]{1,11}" })}
							{field("bankNotes", "备注", 3000, {
								type: "textarea",
								wide: true,
							})}
						</>
					) : (
						<p className="sm:col-span-2">
							当前未启用档案审核，您的权限不能新增收款账号。可以继续填写其他资料。
						</p>
					)}
				</Section>
			)}
			{!row && options.data.attachmentsEnabled && (
				<Section title="附件（可选）">
					{field("documentType", "文件类型", 40, {
						options: partnerDocumentOptions,
						value: "business_license",
					})}
					<Field>
						<FieldLabel htmlFor={prefix + "-file"}>文件</FieldLabel>
						<Input
							id={prefix + "-file"}
							name="file"
							type="file"
							accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.doc,.docx,.xls,.xlsx,.csv"
							aria-describedby={prefix + "-file-help"}
							aria-invalid={!!errors.file}
						/>
						<FieldDescription id={prefix + "-file-help"}>
							{errors.file ||
								"可上传一个 PDF、图片、Word、Excel 或 CSV 文件，不超过 20 MB。"}
						</FieldDescription>
					</Field>
				</Section>
			)}
			<Card variant="workspace">
				<details>
					<summary className="cursor-pointer font-medium">更多信息</summary>
					<div className="mt-4 grid gap-4 sm:grid-cols-2">
						{supplier ? (
							field("legalName", "法定名称", 300)
						) : (
							<>
								{field("englishName", "英文名", 250)}
								{field("taxNumber", "税号", 100)}
								{field("contactPerson", "联系人", 150)}
							</>
						)}
						{field("countryCode", "国家", 160, { options: countries })}
						{field("province", "省份", supplier ? 160 : 120)}
						{field("city", "城市", supplier ? 160 : 120)}
						{field("email", "邮箱", supplier ? 320 : 250, { type: "email" })}
						{supplier ? (
							field("whatsapp", "WhatsApp", 100)
						) : (
							<>
								{field("fax", "传真", 100)}
								{field("postcode", "邮编", 50)}
							</>
						)}
						{field(
							supplier ? "defaultCurrency" : "settlementCurrency",
							"结算币种",
							40,
							{ options: currencies },
						)}
						{supplier && (
							<>
								{field("incoterm", "贸易术语", 40, { options: terms })}
								{field("paymentNetDays", "账期天数", 4, { type: "number" })}
								{field("paymentTerms", "付款条款", 400)}
								{field("productScope", "产品范围", 1600, { type: "textarea" })}
							</>
						)}
						{field("notes", "备注", supplier ? 10000 : 4000, {
							type: "textarea",
							wide: true,
						})}
					</div>
				</details>
			</Card>
			{error && <p role="alert">{error}</p>}
			<div className="flex justify-end gap-2">
				<Button
					type="button"
					variant="outline"
					disabled={busy}
					onClick={onCancel}
				>
					取消
				</Button>
				<Button type="submit" disabled={busy}>
					{busy ? "正在保存…" : row ? "保存" : "新建" + name}
				</Button>
			</div>
		</form>
	);
}
