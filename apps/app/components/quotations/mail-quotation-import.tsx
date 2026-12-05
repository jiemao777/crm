"use client";
import { quoteLineTotal, quoteTotals } from "@crm/db/quotation-pricing";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";

type InputQuote = RouterInputs["quotations"]["confirmEmailImport"];
type Extraction = RouterOutputs["quotations"]["extractFromEmailBody"];
type MailForm = Omit<InputQuote, "items"> & {
	items: (InputQuote["items"][number] & { rowKey: string })[];
};
const blank = {
	productName: "",
	sku: null,
	specification: null,
	quantity: "",
	unit: null,
	unitPrice: "",
	excerpt: "",
};
export function MailReview({
	companyId,
	messageId,
	source,
	open,
}: {
	companyId: string;
	messageId: string;
	source: Extraction;
	open: (id: string) => void;
}) {
	const trpc = useTRPC(),
		cache = useQueryClient(),
		d = source.result;
	const nextRow = useRef(0);
	const [form, set] = useState<MailForm>(() => ({
		companyId,
		messageId,
		scope: source.scope,
		terms: source.terms.map(({ source: _source, ...term }) => term),
		originalQuoteNumber: d?.originalQuoteNumber ?? null,
		currency: d?.currency ?? "",
		quotationDate: d?.quotationDate ?? null,
		validUntil: d?.validUntil ?? null,
		exchangeRate: d?.exchangeRate ?? null,
		incoterm: d?.incoterm ?? null,
		items: d?.items.length
			? d.items.map((i, index) => ({
					rowKey: "source-" + index,
					...i,
					quantity: i.quantity ?? "",
					unitPrice: i.unitPrice ?? "",
				}))
			: [{ ...blank, rowKey: "manual" }],
	}));
	const amountsComplete =
		form.items.length > 0 &&
		form.items.every(
			(row) =>
				/^\d{1,14}(?:\.\d{1,4})?$/.test(row.quantity) &&
				Number(row.quantity) > 0 &&
				/^\d{1,12}(?:\.\d{1,6})?$/.test(row.unitPrice),
		);
	const total = amountsComplete
		? quoteTotals(
				form.items.map((row) => quoteLineTotal(row.quantity, row.unitPrice)),
				"0",
			).total
		: null;
	const save = useMutation(
		trpc.quotations.confirmEmailImport.mutationOptions({
			onSuccess: async (r) => {
				await cache.invalidateQueries({ queryKey: trpc.quotations.pathKey() });
				open(r.id);
			},
		}),
	);
	return (
		<section className="grid gap-3">
			{source.notice && (
				<p role="status">{source.notice}，可根据原文手动录入。</p>
			)}
			<details open={source.scope !== "thread"}>
				<summary>
					{source.scope === "thread"
						? `查看往来原文（${source.messageCount} 封）`
						: "邮件原文"}{" "}
					· {source.subject}
				</summary>
				<pre className="max-h-56 overflow-auto whitespace-pre-wrap">
					{source.text}
				</pre>
			</details>
			{source.terms.length > 0 && (
				<section className="grid gap-2">
					<h3>报价条款</h3>
					{source.terms.map((term) => (
						<details key={term.kind + term.description + term.excerpt}>
							<summary>
								{
									{
										fee: "本次费用",
										total: "本次合计",
										future: "后续订单",
										other: "其他条款",
									}[term.kind]
								}{" "}
								· {term.description}
							</summary>
							<p>{term.source}</p>
							<blockquote>{term.excerpt}</blockquote>
						</details>
					))}
					<p className="text-sm text-muted-foreground">
						条款随报价保存为备注。报价金额按下方明细计算。
					</p>
				</section>
			)}
			<div className="flex flex-wrap gap-2">
				{(
					[
						["originalQuoteNumber", "原报价号"],
						["currency", "币种"],
						["quotationDate", "报价日期"],
						["validUntil", "有效期"],
						["exchangeRate", "汇率"],
					] as const
				).map(([key, label]) => (
					<label key={key} htmlFor={messageId + "-" + key}>
						{label}
						<Input
							id={messageId + "-" + key}
							type={
								key === "quotationDate" || key === "validUntil"
									? "date"
									: "text"
							}
							value={form[key] ?? ""}
							onChange={(e) =>
								set({
									...form,
									[key]:
										key === "currency"
											? e.target.value.toUpperCase()
											: e.target.value || null,
								})
							}
						/>
					</label>
				))}
				<label>
					贸易条款
					<select
						value={form.incoterm ?? ""}
						onChange={(e) =>
							set({
								...form,
								incoterm: (e.target.value || null) as InputQuote["incoterm"],
							})
						}
					>
						<option value="">未填写</option>
						{["FOB", "EXW", "CIF", "CFR", "DAP", "DDP", "OTHER"].map((x) => (
							<option key={x}>{x}</option>
						))}
					</select>
				</label>
			</div>
			{form.items.map((row, i) => (
				<fieldset key={row.rowKey} className="flex flex-wrap gap-2">
					<legend>第 {i + 1} 行</legend>
					{row.rowKey.startsWith("source-") && (
						<small>{source.itemSources[Number(row.rowKey.slice(7))]}</small>
					)}
					{(
						[
							["productName", "品名"],
							["sku", "货号"],
							["specification", "规格"],
							["quantity", "数量"],
							["unit", "单位"],
							["unitPrice", "单价"],
							["excerpt", "原文引文"],
						] as const
					).map(([k, label]) => (
						<label key={k} htmlFor={messageId + "-" + row.rowKey + "-" + k}>
							{label}
							<Input
								id={messageId + "-" + row.rowKey + "-" + k}
								value={row[k] ?? ""}
								onChange={(e) =>
									set({
										...form,
										items: form.items.map((r, j) =>
											i === j ? { ...r, [k]: e.target.value } : r,
										),
									})
								}
							/>
						</label>
					))}
					<Button
						variant="ghost"
						onClick={() =>
							set({ ...form, items: form.items.filter((_, j) => i !== j) })
						}
					>
						移除此行
					</Button>
				</fieldset>
			))}
			<p>
				明细合计　
				{total === null
					? "待补全明细"
					: `${form.currency} ${total.replace(/(\.\d{2})0{1,2}$/, "$1")}`}
			</p>
			<div className="flex gap-2">
				<Button
					variant="outline"
					onClick={() =>
						set({
							...form,
							items: [
								...form.items,
								{ ...blank, rowKey: "added-" + ++nextRow.current },
							],
						})
					}
				>
					添加明细
				</Button>
				<Button
					disabled={
						save.isPending ||
						!form.currency ||
						!amountsComplete ||
						form.items.some(
							(i) =>
								!i.productName || !i.quantity || !i.unitPrice || !i.excerpt,
						)
					}
					onClick={() =>
						save.mutate({
							...form,
							items: form.items.map(({ rowKey, ...item }) => item),
						})
					}
				>
					确认导入邮件报价
				</Button>
			</div>
			{save.error && <p role="alert">{save.error.message}</p>}
		</section>
	);
}
export function MailQuotationImport({
	companyId,
	open,
}: {
	companyId: string;
	open: (id: string) => void;
}) {
	const trpc = useTRPC();
	const [show, setShow] = useState(false),
		[id, setId] = useState("");
	const list = useQuery({
		...trpc.quotations.emailSources.queryOptions({ companyId }),
		enabled: show,
	});
	const extract = useMutation(
		trpc.quotations.extractFromEmailBody.mutationOptions(),
	);
	return (
		<div className="grid gap-2">
			<Button
				className="w-fit"
				variant="outline"
				onClick={() => setShow(!show)}
			>
				从邮件正文导入
			</Button>
			{show && (
				<>
					<label>
						客户关联邮件
						<select
							disabled={extract.isPending}
							value={id}
							onChange={(e) => {
								setId(e.target.value);
								extract.reset();
							}}
						>
							<option value="">选择邮件</option>
							{list.data?.map((m) => (
								<option key={m.id} value={m.id}>
									{m.subject || "无主题"} · {m.fromEmail}
								</option>
							))}
						</select>
					</label>
					{list.data?.length === 0 && <p>此客户暂无可读取的关联邮件。</p>}
					<Button
						className="w-fit"
						variant="outline"
						disabled={!id || extract.isPending}
						onClick={() => extract.mutate({ companyId, messageId: id })}
					>
						{extract.isPending ? "正在提取" : "提取报价明细"}
					</Button>
					{(list.error || extract.error) && (
						<p role="alert">{list.error?.message || extract.error?.message}</p>
					)}
					{extract.data && (
						<MailReview
							key={id + extract.submittedAt}
							companyId={companyId}
							messageId={id}
							source={extract.data}
							open={open}
						/>
					)}
				</>
			)}
		</div>
	);
}
