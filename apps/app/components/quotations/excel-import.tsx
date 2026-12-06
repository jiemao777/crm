"use client";
import { quoteLineTotal, quoteTotals } from "@crm/db/quotation-pricing";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { MailQuotationImport } from "./mail-quotation-import";

type Draft = RouterOutputs["quotations"]["mapExcel"];
type Mapping = RouterInputs["quotations"]["mapExcel"]["mapping"];
type Fields = keyof Mapping["columns"];
const labels: Record<Fields, string> = {
	sku: "货号",
	productName: "品名",
	specification: "规格",
	quantity: "数量",
	unit: "单位",
	unitPrice: "单价",
	lineTotal: "金额",
};
export function MappingForm({
	draft,
	apply,
	suggest,
}: {
	draft: Draft;
	apply: (m: Mapping) => void;
	suggest: (
		sheetName: string,
	) => Promise<{ mapping: Mapping | null; notice: string | null }>;
}) {
	const [sheetName, sheet] = useState(draft.previews[0]?.sheetName ?? "");
	const preview = draft.previews.find((s) => s.sheetName === sheetName);
	const [headerRow, header] = useState(
		draft.mappings[0]?.headerRow ?? preview?.rows[0]?.rowIndex ?? 1,
	);
	const [columns, cols] = useState<Mapping["columns"]>(
		draft.mappings.find((m) => m.sheetName === sheetName)?.columns ?? {},
	);
	const [suggestion, setSuggestion] = useState("");
	const row = preview?.rows.find((r) => r.rowIndex === headerRow);
	return (
		<details open={!draft.items.length}>
			<summary>指定表头和列</summary>
			<Button
				variant="outline"
				onClick={async () => {
					try {
						const result = await suggest(sheetName);
						if (result.mapping) {
							header(result.mapping.headerRow);
							cols(result.mapping.columns);
						}
						setSuggestion(result.notice ?? "已填入建议，请核对后重新解析");
					} catch {
						setSuggestion("AI 暂不可用，可手动指定列");
					}
				}}
			>
				建议列映射
			</Button>
			{suggestion && <p role="status">{suggestion}</p>}
			<div className="flex flex-wrap gap-3">
				<label>
					工作表
					<select
						value={sheetName}
						onChange={(e) => {
							sheet(e.target.value);
							header(
								draft.previews.find((p) => p.sheetName === e.target.value)
									?.rows[0]?.rowIndex ?? 1,
							);
							cols({});
						}}
					>
						{draft.previews.map((s) => (
							<option key={s.sheetName}>{s.sheetName}</option>
						))}
					</select>
				</label>
				<label>
					表头行
					<select
						value={headerRow}
						onChange={(e) => {
							header(Number(e.target.value));
							cols({});
						}}
					>
						{preview?.rows.map((r) => (
							<option key={r.rowIndex} value={r.rowIndex}>
								{r.rowIndex} · {Object.values(r.values).slice(0, 3).join(" / ")}
							</option>
						))}
					</select>
				</label>
				{Object.entries(labels).map(([k, v]) => (
					<label key={k}>
						{v}
						<select
							value={columns[k as Fields] ?? ""}
							onChange={(e) => {
								const next = { ...columns };
								if (e.target.value) next[k as Fields] = e.target.value;
								else delete next[k as Fields];
								cols(next);
							}}
						>
							<option value="">未指定</option>
							{Object.entries(row?.values ?? {}).map(([col, title]) => (
								<option value={col} key={col}>
									{col} · {title}
								</option>
							))}
						</select>
					</label>
				))}
				<Button
					variant="outline"
					onClick={() => apply({ sheetName, headerRow, columns })}
				>
					重新解析
				</Button>
			</div>
		</details>
	);
}
export function Review({
	draft,
	token,
	companyId,
	open,
}: {
	draft: Draft;
	token: string;
	companyId: string;
	open: (id: string) => void;
}) {
	const trpc = useTRPC(),
		cache = useQueryClient();
	const [rows, setRows] = useState(draft.items);
	const [number, setNumber] = useState(draft.originalQuoteNumber ?? "");
	const [date, setDate] = useState(draft.quotationDate ?? "");
	const [currency, setCurrency] = useState(draft.currency ?? "");
	const [rate, setRate] = useState("");
	const amounts = rows.map((r) =>
		/^\d{1,14}(?:\.\d{1,4})?$/.test(r.quantity) &&
		Number(r.quantity) > 0 &&
		/^\d{1,12}(?:\.\d{1,6})?$/.test(r.unitPrice)
			? quoteLineTotal(r.quantity, r.unitPrice)
			: null,
	);
	const total = amounts.every((v) => v !== null)
		? quoteTotals(amounts, "0").total
		: null;
	const [terms, setTerms] = useState<
		RouterInputs["quotations"]["confirmImport"]["incoterm"]
	>(draft.incoterm);
	const save = useMutation(
		trpc.quotations.confirmImport.mutationOptions({
			onSuccess: async (result) => {
				await cache.invalidateQueries({ queryKey: trpc.quotations.pathKey() });
				open(result.id);
			},
		}),
	);
	const dupId = save.error?.message.match(/该文件已导入：.*\[([^\]]+)\]/)?.[1];
	return (
		<>
			<div className="flex flex-wrap gap-2">
				{(
					[
						["原报价号", number, setNumber],
						["报价日期", date, setDate],
						["币种", currency, setCurrency],
						["汇率", rate, setRate],
					] as const
				).map(([label, value, change]) => (
					<label key={label}>
						{label}
						<input
							className="block border"
							aria-label={label}
							type={label === "报价日期" ? "date" : "text"}
							value={value}
							onChange={(e) => change(e.target.value)}
						/>
					</label>
				))}
				<label>
					贸易条款
					<select
						value={terms ?? ""}
						onChange={(e) => setTerms((e.target.value || null) as typeof terms)}
					>
						<option value="">未填写</option>
						{["EXW", "FOB", "CIF", "CFR", "DAP", "DDP", "OTHER"].map((t) => (
							<option key={t}>{t}</option>
						))}
					</select>
				</label>
			</div>
			<div className="overflow-x-auto">
				<table>
					<thead>
						<tr>
							{[
								"原位置",
								"货号",
								"品名",
								"规格",
								"数量",
								"单位",
								"单价",
								"金额",
								"",
							].map((v, i) => (
								<th key={v || i}>{v}</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map((r, i) => (
							<tr key={r.sheetName + r.rowIndex}>
								<td>
									{r.sheetName} · {r.rowIndex}
								</td>
								{(
									[
										"sku",
										"productName",
										"specification",
										"quantity",
										"unit",
										"unitPrice",
									] as const
								).map((k) => (
									<td key={k}>
										{k === "specification" ? (
											<textarea
												aria-label={labels[k]}
												value={r[k] ?? ""}
												onChange={(e) =>
													setRows(
														rows.map((x, j) =>
															i === j ? { ...x, [k]: e.target.value } : x,
														),
													)
												}
											/>
										) : (
											<Input
												aria-label={labels[k]}
												value={r[k] ?? ""}
												onChange={(e) =>
													setRows(
														rows.map((x, j) =>
															i === j ? { ...x, [k]: e.target.value } : x,
														),
													)
												}
											/>
										)}
									</td>
								))}
								<td>{amounts[i] ?? "—"}</td>
								<td>
									<Button
										variant="ghost"
										onClick={() => setRows(rows.filter((_, j) => i !== j))}
									>
										移除
									</Button>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
			<p>
				确认入库金额 {currency} {total ?? "—"}
			</p>
			{draft.unreconciledTotals.length > 0 && (
				<p role="alert">
					模板金额与解析明细不一致，请核对 {draft.unreconciledTotals.join("、")}
					。此模板仅支持导出标准报价 PDF。
				</p>
			)}
			<Button
				disabled={save.isPending || !rows.length || !currency || total === null}
				onClick={() =>
					save.mutate({
						uploadToken: token,
						companyId,
						originalQuoteNumber: number || null,
						quotationDate: date || null,
						currency: currency.trim().toUpperCase(),
						incoterm: terms,
						exchangeRate: rate || null,
						items: rows,
						mapping: draft.manualMapping,
					})
				}
			>
				确认导入 {rows.length} 行
			</Button>
			{save.error && (
				<p role="alert">
					{save.error.message}
					{dupId && (
						<Button variant="link" onClick={() => open(dupId)}>
							打开已有报价
						</Button>
					)}
				</p>
			)}
		</>
	);
}

export function ExcelImport({
	companyId,
	open,
	initiallyOpen = false,
}: {
	companyId?: string;
	open: (id: string) => void;
	initiallyOpen?: boolean;
}) {
	const trpc = useTRPC();
	const [show, setShow] = useState(initiallyOpen),
		[company, setCompany] = useState(companyId ?? ""),
		[search, setSearch] = useState("");
	const q = useDeferredValue(search);
	const [file, setFile] = useState<File | null>(null);
	const [busy, setBusy] = useState(false),
		[error, setError] = useState("");
	const [upload, setUpload] = useState<{
		uploadToken: string;
		draft: Draft;
	} | null>(null);
	const [generation, refresh] = useState(0);
	const access = useAccess(),
		record = useRecordAccess("company", company, !!company && show);
	const storage = useQuery(trpc.quotations.fileAvailability.queryOptions());
	const choices = useQuery({
		...trpc.companies.options.queryOptions({ q }),
		enabled: show && !companyId,
	});
	const suggestions = useMutation(
		trpc.quotations.suggestColumns.mutationOptions(),
	);
	const map = useMutation(
		trpc.quotations.mapExcel.mutationOptions({
			onSuccess: (draft) => {
				setUpload((old) => (old ? { ...old, draft } : null));
				refresh((i) => i + 1);
			},
		}),
	);
	if (!access.can("company", "update")) return null;
	async function parse() {
		if (!file || !company) return;
		setBusy(true);
		setError("");
		setUpload(null);
		try {
			const form = new FormData();
			form.set("file", file);
			const res = await fetch(
				`/api/quotations/parse-upload?companyId=${encodeURIComponent(company)}`,
				{ method: "POST", headers: { "x-quotation-upload": "1" }, body: form },
			);
			const body = await res.json();
			if (!res.ok) throw Error(body.message ?? "文件解析失败");
			setUpload(body);
		} catch (e) {
			setError(e instanceof Error ? e.message : "上传失败");
		} finally {
			setBusy(false);
		}
	}
	return (
		<div className="grid gap-3">
			<Button
				className="w-fit"
				variant={show ? "outline" : "default"}
				aria-expanded={show}
				onClick={() => setShow(!show)}
			>
				{show ? "收起导入" : "导入报价文件"}
			</Button>
			{storage.data?.configured === false && (
				<p>客户文档存储尚未配置，暂时无法导入报价文件。</p>
			)}
			{show && (
				<fieldset
					disabled={busy || map.isPending || suggestions.isPending}
					className="grid gap-3"
				>
					{!companyId && (
						<div>
							<Input
								placeholder="搜索客户"
								aria-label="搜索客户"
								value={search}
								onChange={(e) => setSearch(e.target.value)}
							/>
							<select
								aria-label="归档客户"
								value={company}
								onChange={(e) => {
									setCompany(e.target.value);
									setUpload(null);
								}}
							>
								<option value="">选择归档客户</option>
								{choices.data?.map((c) => (
									<option key={c.id} value={c.id}>
										{c.name}
									</option>
								))}
							</select>
						</div>
					)}
					{company && record.can("update") && (
						<MailQuotationImport
							key={company}
							companyId={company}
							open={open}
						/>
					)}
					<input
						disabled={!storage.data?.configured}
						aria-label="Excel 或 Word 报价文件"
						type="file"
						accept=".xls,.xlsx,.docx"
						onChange={(e) => {
							setFile(e.target.files?.[0] ?? null);
							setUpload(null);
							setError("");
						}}
					/>
					<Button
						className="w-fit"
						disabled={
							!storage.data?.configured ||
							!file ||
							!company ||
							!record.can("update")
						}
						onClick={parse}
					>
						解析报价
					</Button>
					{company && !record.pending && !record.can("update") && (
						<p>当前客户没有写入权限。</p>
					)}
					{(error || map.error) && (
						<p role="alert">{error || map.error?.message}</p>
					)}
					{upload && (
						<>
							<MappingForm
								draft={upload.draft}
								suggest={(sheetName) =>
									suggestions.mutateAsync({
										companyId: company,
										uploadToken: upload.uploadToken,
										sheetName,
									})
								}
								apply={(mapping) =>
									map.mutate({
										companyId: company,
										uploadToken: upload.uploadToken,
										mapping,
									})
								}
							/>
							{upload.draft.items.length ? (
								<Review
									key={upload.uploadToken + generation}
									token={upload.uploadToken}
									companyId={company}
									draft={upload.draft}
									open={open}
								/>
							) : (
								<p>未识别到报价明细，请指定表头及字段后重新解析。</p>
							)}
						</>
					)}
				</fieldset>
			)}
		</div>
	);
}
