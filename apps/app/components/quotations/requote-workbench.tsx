"use client";

import {
	adjustedQuotePrice,
	quoteLineTotal,
	quoteTotals,
} from "@crm/db/quotation-pricing";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { shanghaiDate } from "@/lib/business-date";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { ExcelDownload } from "./excel-download";
import { QuotationConversion } from "./quotation-conversion";
import {
	quotationSourceLabels,
	sourceLabel,
	statusLabels,
} from "./quotation-labels";

type Quote = RouterOutputs["quotations"]["detail"];
type Revision = RouterInputs["quotations"]["createRevision"];
const terms = ["EXW", "FOB", "CFR", "CIF", "DAP", "DDP", "OTHER"] as const;
function Edit({
	label,
	value,
	onChange,
	original,
}: {
	label: string;
	value: string;
	onChange: (v: string) => void;
	original?: string;
}) {
	const inputId = useId();
	return (
		<label htmlFor={inputId} className="grid min-w-24 gap-1 text-sm">
			{label}
			<Input
				id={inputId}
				aria-label={label}
				value={value}
				onChange={(e) => onChange(e.target.value)}
			/>
			{original !== undefined && value !== original && (
				<span className="text-muted-foreground">
					<del>{original || "空"}</del> → {value || "空"}
				</span>
			)}
		</label>
	);
}
export type MailQuoteReply = (
	input: NonNullable<
		RouterInputs["google"]["startCompose"]["quotationPrefill"]
	>,
) => Promise<boolean>;
export function RequoteWorkbench({
	quote: latest,
	open,
	reply,
}: {
	quote: Quote;
	open: (id: string) => void;
	reply?: MailQuoteReply;
}) {
	const [quote] = useState(latest);
	const { t } = useLanguage();
	const stale = latest.rowVersion !== quote.rowVersion;
	const canRevise = latest.canRevise && !stale;
	const validId = useId();
	const [bodyTable, setBodyTable] = useState(true);
	const [modeFile, setModeFile] = useState<"template" | "pdf" | "none">(
		/\.(xlsx|docx)$/i.test(quote.sourceDocument?.name ?? "")
			? "template"
			: "none",
	);
	const [replyBusy, setReplyBusy] = useState(false);
	const canReply = bodyTable || modeFile !== "none";
	async function draftReply(id: string, version: number, updatedAt?: string) {
		if (!reply || replyBusy) return;
		setReplyBusy(true);
		try {
			await reply({
				quotationId: id,
				includeBodyTable: bodyTable,
				attachmentMode: modeFile,
				version,
				updatedAt,
			});
		} finally {
			setReplyBusy(false);
		}
	}
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [items, setItems] = useState(() =>
		quote.items.map((row) => ({ ...row, key: row.id })),
	);
	const [currency, setCurrency] = useState(quote.currency);
	const [rate, setRate] = useState(
		quote.exchangeRate ?? quote.rate.quotedRate ?? "",
	);
	const [incoterm, setIncoterm] = useState(quote.incoterm);
	const [origin, setOrigin] = useState(quote.originPort ?? "");
	const [destination, setDestination] = useState(quote.destinationPort ?? "");
	const [valid, setValid] = useState(quote.validUntil ?? "");
	const dirty =
		currency !== quote.currency ||
		rate !== (quote.exchangeRate ?? quote.rate.quotedRate ?? "") ||
		incoterm !== quote.incoterm ||
		origin !== (quote.originPort ?? "") ||
		destination !== (quote.destinationPort ?? "") ||
		valid !== (quote.validUntil ?? "") ||
		items.length !== quote.items.length ||
		items.some((item, index) => {
			const saved = quote.items[index];
			return (
				!saved ||
				item.id !== saved.id ||
				item.productName !== saved.productName ||
				item.sku !== saved.sku ||
				item.specification !== saved.specification ||
				item.unit !== saved.unit ||
				item.quantity !== saved.quantity ||
				item.unitPrice !== saved.unitPrice
			);
		});
	const [adjustment, setAdjustment] = useState("");
	const [targetRowKey, setTargetRowKey] = useState("");
	const [mode, setMode] = useState<"percent" | "fee">("percent");
	const [error, setError] = useState("");
	const save = useMutation(
		trpc.quotations.createRevision.mutationOptions({
			onSuccess: async (data) => {
				await cache.invalidateQueries({ queryKey: trpc.quotations.pathKey() });
				open(data.id);
			},
		}),
	);
	const totals = items.every(
		(row) =>
			/^\d+(\.\d+)?$/.test(row.quantity) && /^\d+(\.\d+)?$/.test(row.unitPrice),
	)
		? quoteTotals(
				items.map((row) => quoteLineTotal(row.quantity, row.unitPrice)),
				quote.total,
			)
		: null;
	const targetRemoved =
		!!targetRowKey && !items.some((row) => row.key === targetRowKey);
	function apply(useRate: boolean) {
		try {
			const value = useRate ? quote.rate.currentRate : adjustment.trim();
			if (useRate && (!rate || !value || currency !== quote.currency))
				throw new Error("缺少同币种的可用汇率");
			if (!value) throw new Error("请输入有效的调整数值");
			const next = items.map((row) => {
				if (!useRate && targetRowKey && row.key !== targetRowKey) return row;
				return {
					...row,
					unitPrice: adjustedQuotePrice(
						row.unitPrice,
						useRate ? "rate" : mode,
						value,
						rate,
					),
				};
			});
			setItems(next);
			if (useRate) setRate(value);
			setError("");
		} catch (e) {
			setError(
				e instanceof Error && !e.message.startsWith("[Decimal")
					? e.message
					: "请输入有效的调整数值",
			);
		}
	}
	function submit(andReply = false) {
		const input: Revision = {
			parentQuotationId: quote.id,
			expectedRowVersion: quote.rowVersion,
			currency,
			exchangeRate: rate || null,
			incoterm,
			originPort: origin || null,
			destinationPort: destination || null,
			validUntil: valid || null,
			items: items.map(
				({
					id,
					productName,
					sku,
					specification,
					unit,
					quantity,
					unitPrice,
				}) => ({
					id: id || undefined,
					productName,
					sku,
					specification,
					unit,
					quantity,
					unitPrice,
				}),
			),
		};
		if (andReply) {
			void save
				.mutateAsync(input)
				.then((data) => draftReply(data.id, data.version))
				.catch((e) =>
					setError(e instanceof Error ? e.message : "创建回复草稿失败"),
				);
		} else save.mutate(input);
	}
	return (
		<section className="grid gap-4">
			<header>
				<h2>
					{quote.quoteNumber} · 第 {quote.version} 版
				</h2>
				<p>
					{quote.company.name} · {statusLabels[quote.rate.status]} · 原报价号{" "}
					{quote.originalQuoteNumber ?? "—"}
				</p>
				<p>
					来源 {quotationSourceLabels[quote.sourceType]} · 报价日{" "}
					{quote.quotationDate ??
						`${shanghaiDate(new Date(quote.createdAt))}（按上海创建日期）`}
				</p>
				<p>
					{t("exchangeRates.quoteComparison", {
						quoted: quote.rate.quotedRate ?? "—",
						current: quote.rate.currentRate ?? "—",
						source: t(
							quote.rate.quotedRateSource === "table"
								? "exchangeRates.quoteRateTable"
								: !quote.rate.quotedRateSource
									? "exchangeRates.quoteRateMissing"
									: quote.currency === "CNY"
										? "exchangeRates.quoteRateFixed"
										: "exchangeRates.quoteRateLocked",
						),
					})}
					{quote.rate.currentRateDate &&
						t("exchangeRates.quoteEffective", {
							date: quote.rate.currentRateDate,
						})}
				</p>
			</header>
			<ExcelDownload
				id={quote.id}
				number={quote.quoteNumber}
				name={quote.sourceDocument?.name}
				hasEdits={dirty}
				stale={stale}
			/>
			{!reply && latest.conversion && (
				<QuotationConversion
					quote={latest}
					dirty={dirty}
					disabled={stale || save.isPending}
				/>
			)}
			{quote.versions.length > 1 && (
				<nav aria-label="报价版本" className="flex flex-wrap gap-2">
					{quote.versions.map((v) => (
						<Button
							key={v.id}
							variant="outline"
							disabled={v.id === quote.id}
							onClick={() => open(v.id)}
						>
							第 {v.version} 版
						</Button>
					))}
				</nav>
			)}
			{stale && (
				<p role="alert">报价已有更新。返回列表并重新打开，可查看最新版本。</p>
			)}
			<fieldset disabled={!canRevise || save.isPending} className="grid gap-4">
				<div className="flex flex-wrap gap-3">
					<Edit
						label="币种"
						value={currency}
						onChange={(value) => {
							const nextCurrency = value.toUpperCase();
							if (nextCurrency !== currency) setRate("");
							setCurrency(nextCurrency);
						}}
						original={quote.currency}
					/>
					<Edit
						label={t("exchangeRates.quoteRateInput")}
						value={rate}
						onChange={setRate}
						original={quote.rate.quotedRate ?? ""}
					/>
					<label>
						贸易条款
						<select
							className="block"
							value={incoterm ?? ""}
							onChange={(e) =>
								setIncoterm((e.target.value || null) as typeof incoterm)
							}
						>
							<option value="">未填写</option>
							{terms.map((t) => (
								<option key={t}>{t}</option>
							))}
						</select>
					</label>
					<Edit
						label="起运港"
						value={origin}
						onChange={setOrigin}
						original={quote.originPort ?? ""}
					/>
					<Edit
						label="目的港"
						value={destination}
						onChange={setDestination}
						original={quote.destinationPort ?? ""}
					/>
					<label htmlFor={validId}>
						有效期
						<Input
							id={validId}
							type="date"
							value={valid}
							onChange={(e) => setValid(e.target.value)}
						/>
					</label>
				</div>
				{canRevise && (
					<div className="flex flex-wrap items-end gap-2">
						<label>
							调价范围
							<select
								className="block max-w-56"
								value={targetRowKey}
								onChange={(e) => setTargetRowKey(e.target.value)}
							>
								<option value="">整单</option>
								{targetRemoved && (
									<option value={targetRowKey} disabled>
										所选行已删除，请重选
									</option>
								)}
								{items.map((row, index) => (
									<option key={row.key} value={row.key}>
										第 {index + 1} 行
										{row.productName && ` · ${row.productName}`}
									</option>
								))}
							</select>
						</label>
						<label>
							调价方式
							<select
								className="block"
								value={mode}
								onChange={(e) => setMode(e.target.value as typeof mode)}
							>
								<option value="percent">百分比（%）</option>
								<option value="fee">单件加减金额</option>
							</select>
						</label>
						<Input
							className="max-w-32"
							aria-label="调价数值"
							value={adjustment}
							onChange={(e) => setAdjustment(e.target.value)}
						/>
						<Button
							variant="outline"
							disabled={targetRemoved || !items.length}
							onClick={() => apply(false)}
						>
							应用调价
						</Button>
						<Button
							variant="outline"
							disabled={
								!rate || !quote.rate.currentRate || currency !== quote.currency
							}
							onClick={() => apply(true)}
						>
							套用最新汇率并重算
						</Button>
					</div>
				)}
				{items.map((row, i) => {
					const first = quote.items.find((x) => x.id === row.id);
					return (
						<div key={row.key} className="grid gap-2 border-t py-3">
							<div className="flex items-center gap-2">
								<strong>第 {i + 1} 行</strong>
								{row.sourceLocation && (
									<small>{sourceLabel(row.sourceLocation)}</small>
								)}
								{canRevise && (
									<Button
										variant="ghost"
										onClick={() =>
											setItems(items.filter((x) => x.key !== row.key))
										}
									>
										删除行
									</Button>
								)}
							</div>
							<div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
								{(
									[
										["sku", "货号"],
										["productName", "品名"],
										["specification", "规格"],
										["quantity", "数量"],
										["unit", "单位"],
										["unitPrice", "单价"],
									] as const
								).map(([key, label]) => (
									<Edit
										key={key}
										label={label}
										value={row[key] ?? ""}
										original={first?.[key] ?? ""}
										onChange={(v) =>
											setItems(
												items.map((x) =>
													x.key === row.key ? { ...x, [key]: v } : x,
												),
											)
										}
									/>
								))}
							</div>
						</div>
					);
				})}
				{canRevise && (
					<Button
						className="w-fit"
						variant="outline"
						onClick={() =>
							setItems([
								...items,
								{
									key: crypto.randomUUID(),
									id: "",
									productName: "",
									sku: null,
									specification: null,
									quantity: "1",
									unit: null,
									unitPrice: "0",
									lineTotal: "0",
									sourceLocation: null,
								},
							])
						}
					>
						新增行
					</Button>
				)}
			</fieldset>
			{totals && (
				<p>
					原总额 {quote.currency} {quote.total} · 新总额 {currency}{" "}
					{totals.total}
					{currency === quote.currency &&
						` · 差额 ${totals.delta}${totals.percent === null ? "" : `（${totals.percent}%）`}`}
				</p>
			)}
			{reply && (
				<div className="flex flex-wrap items-center gap-2">
					<label>
						<input
							type="checkbox"
							checked={bodyTable}
							onChange={(e) => setBodyTable(e.target.checked)}
						/>
						正文插入报价表
					</label>
					<label>
						报价附件
						<select
							value={modeFile}
							onChange={(e) => setModeFile(e.target.value as typeof modeFile)}
						>
							<option value="none">无附件</option>
							{/\.(xlsx|docx)$/i.test(quote.sourceDocument?.name ?? "") && (
								<option value="template">原格式报价</option>
							)}
							<option value="pdf">PDF</option>
						</select>
					</label>
					<Button
						variant="outline"
						disabled={!canReply || replyBusy || save.isPending || stale}
						onClick={() => draftReply(quote.id, quote.version, quote.updatedAt)}
					>
						使用已保存版本回复
					</Button>
					{canRevise && (
						<Button
							disabled={
								!canReply ||
								replyBusy ||
								!totals ||
								!items.length ||
								save.isPending
							}
							onClick={() => submit(true)}
						>
							保存并回复
						</Button>
					)}
				</div>
			)}
			{(error || save.error) && (
				<p role="alert">{error || save.error?.message}</p>
			)}
			{canRevise && (
				<Button
					className="w-fit"
					disabled={!totals || !items.length || save.isPending}
					onClick={() => submit()}
				>
					{save.isPending ? "保存中…" : "保存新版本"}
				</Button>
			)}
		</section>
	);
}
