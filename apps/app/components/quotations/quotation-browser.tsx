"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { StatusBadge } from "@crm/ui/components/status-badge";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { ExcelImport } from "./excel-import";
import {
	quotationSourceLabels,
	sourceLabel,
	statusLabels,
} from "./quotation-labels";
import { QuotationTemplates } from "./quotation-templates";
import { type MailQuoteReply, RequoteWorkbench } from "./requote-workbench";
export function QuotationBrowser({
	companyId,
	reply,
	initialId = "",
	fromMail = false,
	importOpen = false,
}: {
	companyId?: string;
	reply?: MailQuoteReply;
	initialId?: string;
	fromMail?: boolean;
	importOpen?: boolean;
}) {
	const trpc = useTRPC();
	const [term, setTerm] = useState("");
	const q = useDeferredValue(term);
	const [items, setItems] = useState(fromMail);
	const [page, setPage] = useState(1);
	const [sourceType, setSourceType] =
		useState<RouterInputs["quotations"]["list"]["sourceType"]>();
	const [from, setFrom] = useState("");
	const [to, setTo] = useState("");
	const [status, setStatus] =
		useState<RouterInputs["quotations"]["list"]["status"]>();
	const [id, setId] = useState(initialId);
	const listed = useQuery({
		...trpc.quotations.list.queryOptions({
			companyId,
			q,
			page,
			status,
			sourceType,
			dateFrom: from || undefined,
			dateTo: to || undefined,
		}),
		enabled: !items && !id,
	});
	const lookup = useQuery({
		...trpc.quotations.lookupItems.queryOptions({ companyId, q, limit: 100 }),
		enabled: items && !id,
	});
	const detail = useQuery({
		...trpc.quotations.detail.queryOptions({ id }),
		enabled: !!id,
	});
	if (id)
		return (
			<section className="grid gap-4">
				<Button variant="outline" className="w-fit" onClick={() => setId("")}>
					返回报价列表
				</Button>
				{detail.data && !detail.isError && (
					<ExcelImport
						key={id}
						companyId={companyId ?? detail.data.companyId ?? undefined}
						open={setId}
					/>
				)}
				{detail.data && !detail.isError ? (
					<RequoteWorkbench
						key={detail.data.id}
						quote={detail.data}
						reply={reply}
						open={setId}
					/>
				) : (
					<p>{detail.error?.message ?? "读取报价中…"}</p>
				)}
			</section>
		);
	const rows = items
		? lookup.data?.map((row) => ({
				quote: row.quotation,
				name: row.productName,
				sku: row.sku,
				spec: row.specification,
				price: row.unitPrice,
				qty: row.quantity,
				location: [row.quotation.sourceSummary, sourceLabel(row.sourceLocation)]
					.filter(Boolean)
					.join(" · "),
				key: row.id,
			}))
		: listed.data?.rows.map((quote) => ({
				quote,
				name: "",
				sku: "",
				spec: "",
				price: "",
				qty: "",
				location: "",
				key: quote.id,
			}));
	const request = items ? lookup : listed;
	return (
		<section className="grid min-w-0 grid-cols-1 gap-4">
			<ExcelImport
				key={companyId}
				companyId={companyId}
				open={setId}
				initiallyOpen={importOpen}
			/>
			<div className="flex flex-wrap items-center gap-2">
				<Button
					variant={items ? "outline" : "default"}
					onClick={() => setItems(false)}
				>
					按报价单
				</Button>
				<Button
					variant={items ? "default" : "outline"}
					onClick={() => setItems(true)}
				>
					按货号查价
				</Button>
				<QuotationTemplates companyId={companyId} />
				<Input
					aria-label="搜索报价"
					className="max-w-sm"
					placeholder={items ? "货号、品名或规格" : "报价号、客户、货号或品名"}
					value={term}
					onChange={(e) => {
						setTerm(e.target.value);
						setPage(1);
					}}
				/>
				{!items && (
					<select
						aria-label="报价状态"
						value={status ?? ""}
						onChange={(e) => {
							setStatus((e.target.value || undefined) as typeof status);
							setPage(1);
						}}
					>
						<option value="">全部状态</option>
						{Object.entries(statusLabels).map(([k, v]) => (
							<option value={k} key={k}>
								{v}
							</option>
						))}
					</select>
				)}
				{!items && (
					<>
						<select
							aria-label="报价来源"
							value={sourceType ?? ""}
							onChange={(e) => {
								setSourceType(
									(e.target.value || undefined) as typeof sourceType,
								);
								setPage(1);
							}}
						>
							<option value="">全部来源</option>
							{Object.entries(quotationSourceLabels).map(([value, label]) => (
								<option key={value} value={value}>
									{label}
								</option>
							))}
						</select>
						<label>
							起始日期
							<input
								type="date"
								value={from}
								max={to || undefined}
								onChange={(e) => {
									setFrom(e.target.value);
									setPage(1);
								}}
							/>
						</label>
						<label>
							截止日期
							<input
								type="date"
								value={to}
								min={from || undefined}
								onChange={(e) => {
									setTo(e.target.value);
									setPage(1);
								}}
							/>
						</label>
					</>
				)}
			</div>
			{request.isError ? (
				<p role="alert">{request.error.message}</p>
			) : request.isPending ? (
				<p>查询中…</p>
			) : !rows?.length ? (
				<p>没有符合条件的报价。</p>
			) : (
				<>
					{fromMail && items && (
						<ul className="grid min-w-0 gap-3 sm:hidden">
							{rows.map(
								({ quote, key, name, sku, spec, price, qty, location }) => (
									<li
										key={key}
										className="grid min-w-0 gap-1 rounded-md border p-3 text-sm break-words"
									>
										<strong>
											{sku} {name}
										</strong>
										{spec && <span>{spec}</span>}
										<span>
											单价 {quote.currency} {price} · 数量 {qty}
										</span>
										<span>{location}</span>
										<StatusBadge
											tone={quote.rate.status === "OK" ? "neutral" : "warning"}
										>
											{statusLabels[quote.rate.status]}
										</StatusBadge>
										<Button
											variant="link"
											className="h-auto justify-self-start whitespace-normal p-0 text-left"
											onClick={() => setId(quote.id)}
										>
											{quote.quoteNumber}
										</Button>
									</li>
								),
							)}
						</ul>
					)}
					<Table
						containerClassName={
							fromMail && items ? "hidden sm:block" : undefined
						}
					>
						<TableHeader>
							<TableRow>
								{[
									"报价单号",
									"客户",
									...(items
										? ["货号 / 品名", "规格", "数量", "单价", "原位置"]
										: ["报价日", "合计"]),
									"状态",
								].map((h) => (
									<TableHead key={h}>{h}</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{rows.map(({ quote, ...row }) => (
								<TableRow key={row.key}>
									<TableCell>
										<Button variant="link" onClick={() => setId(quote.id)}>
											{quote.quoteNumber}
										</Button>
									</TableCell>
									<TableCell>{quote.company.name}</TableCell>
									{items ? (
										<>
											<TableCell>
												{row.sku} {row.name}
											</TableCell>
											<TableCell>{row.spec}</TableCell>
											<TableCell>{row.qty}</TableCell>
											<TableCell>
												{quote.currency} {row.price}
											</TableCell>
											<TableCell>{row.location}</TableCell>
										</>
									) : (
										<>
											<TableCell>{quote.quotationDate ?? "—"}</TableCell>
											<TableCell>
												{quote.currency} {quote.total}
											</TableCell>
										</>
									)}
									<TableCell>
										<StatusBadge
											tone={quote.rate.status === "OK" ? "neutral" : "warning"}
										>
											{statusLabels[quote.rate.status]}
										</StatusBadge>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</>
			)}
			{!items && !!listed.data?.total && (
				<div className="flex items-center gap-3">
					<Button
						variant="outline"
						disabled={page <= 1}
						onClick={() => setPage(page - 1)}
					>
						上一页
					</Button>
					<span>
						第 {page} 页，共 {listed.data.total} 张
					</span>
					<Button
						variant="outline"
						disabled={page * 30 >= listed.data.total}
						onClick={() => setPage(page + 1)}
					>
						下一页
					</Button>
				</div>
			)}
		</section>
	);
}
