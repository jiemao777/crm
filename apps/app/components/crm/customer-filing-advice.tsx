"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Children, isValidElement, type ReactNode, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

const labels = {
	trustLevel: "置信度",
	email: "联系人邮箱",
	personName: "联系人名称",
	companyName: "建议关联公司",
	user: "建议跟进人",
	lastMail: "最近邮件",
	lastContactAt: "最近联系时间",
} as const;
type Column = keyof typeof labels;
const columns = Object.keys(labels) as Column[];
const initial = {
	q: "",
	trustLevel: "ALL" as "ALL" | "HIGH" | "MEDIUM" | "LOW",
	status: "PENDING" as
		| "PENDING"
		| "REJECTED"
		| "ACCEPTED"
		| "ACCEPTING"
		| "ALL",
	notAcceptTypes: [] as number[],
	ownerIds: [] as string[],
	contactFrom: undefined as string | undefined,
	contactTo: undefined as string | undefined,
	sort: "updatedAt" as
		| "updatedAt"
		| "lastContactAt"
		| "createdAt"
		| "email"
		| "companyName"
		| "trustLevel",
	direction: "desc" as "asc" | "desc",
};

function dateFilterValue(value: string | undefined, exclusiveEnd = false) {
	if (!value) return "";
	const date = new Date(value);
	if (exclusiveEnd) date.setDate(date.getDate() - 1);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function dateFilterBoundary(value: string, exclusiveEnd = false) {
	if (!value) return undefined;
	const date = new Date(`${value}T00:00:00`);
	if (exclusiveEnd) date.setDate(date.getDate() + 1);
	return date.toISOString();
}
const reasons = [
	"",
	"非目标客户",
	"非业务联系人",
	"乙方合作伙伴",
	"同事",
	"其他",
];

function AdviceSelect({
	value,
	onChange,
	children,
	"aria-label": label,
}: {
	value: string | number;
	onChange: (event: { target: { value: string } }) => void;
	children: ReactNode;
	"aria-label"?: string;
	className?: string;
}) {
	return (
		<Select
			value={String(value)}
			onValueChange={(value) => onChange({ target: { value } })}
		>
			<SelectTrigger aria-label={label}>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				<SelectGroup>
					{Children.toArray(children).map((child) =>
						isValidElement<{ value: string | number; children: ReactNode }>(
							child,
						) ? (
							<SelectItem
								key={String(child.props.value)}
								value={String(child.props.value)}
							>
								{child.props.children}
							</SelectItem>
						) : null,
					)}
				</SelectGroup>
			</SelectContent>
		</Select>
	);
}

function AdviceCheckbox({
	checked,
	onChange,
}: {
	checked: boolean;
	type?: string;
	onChange: (event: { target: { checked: boolean } }) => void;
}) {
	return (
		<Checkbox
			checked={checked}
			onCheckedChange={(value) =>
				onChange({ target: { checked: value === true } })
			}
		/>
	);
}

export function CustomerFilingAdvice() {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const url = useWorkspaceUrl();
	const preferences = useQuery(
		trpc.customerFilingAdvice.preferences.queryOptions(),
	);
	const owners = useQuery(trpc.customerFilingAdvice.owners.queryOptions());
	const [filters, setFilters] = useState<typeof initial | null>(null);
	const [visible, setVisible] = useState<Column[] | null>(null);
	const [order, setOrder] = useState<Column[] | null>(null);
	const [page, setPage] = useState(1);
	const active = filters ?? preferences.data?.filters ?? initial;
	const shown = visible ?? preferences.data?.visibleColumns ?? columns;
	const arranged = order ?? preferences.data?.columnOrder ?? columns;
	const list = useQuery({
		...trpc.customerFilingAdvice.list.queryOptions({
			...active,
			page,
			pageSize: 30,
		}),
		enabled: !!preferences.data,
	});
	type Row = NonNullable<typeof list.data>["rows"][number];
	const [selected, setSelected] = useState<{
		row: Row;
		kind: "accept" | "reject";
	} | null>(null);
	const [companyName, setCompanyName] = useState("");
	const [personName, setPersonName] = useState("");
	const [domain, setDomain] = useState("");
	const [leadSource, setLeadSource] = useState("Email");
	const [reason, setReason] = useState(1);
	const [remark, setRemark] = useState("");
	const done = async () => {
		setSelected(null);
		await cache.invalidateQueries({
			queryKey: trpc.customerFilingAdvice.list.queryKey(),
		});
	};
	const reject = useMutation({
		...trpc.customerFilingAdvice.reject.mutationOptions(),
		onSuccess: done,
	});
	const accept = useMutation({
		...trpc.customerFilingAdvice.accept.mutationOptions(),
		onSuccess: (result) => {
			if (
				result.status === "created" ||
				result.status === "matched" ||
				result.status === "already-linked"
			)
				void done();
		},
	});
	const save = useMutation({
		...trpc.customerFilingAdvice.savePreferences.mutationOptions(),
		onSuccess: () =>
			cache.invalidateQueries({
				queryKey: trpc.customerFilingAdvice.preferences.queryKey(),
			}),
	});
	const change = (next: Partial<typeof initial>) => {
		setFilters({ ...initial, ...active, ...next });
		setPage(1);
	};
	const error = preferences.error ?? owners.error ?? list.error ?? save.error;
	return (
		<div className="flex flex-col gap-5">
			<h1 className="font-semibold text-lg">建档建议</h1>
			<p className="text-sm text-muted-foreground">
				建议由 Agent 根据邮件证据生成，建为客户前请核对。尚未配置 Agent
				时可以继续手动建档。
			</p>
			<div className="flex flex-wrap gap-3">
				<Input
					aria-label="筛选邮箱、联系人或公司"
					placeholder="邮箱、联系人或公司"
					value={active.q}
					onChange={(event) => change({ q: event.target.value })}
				/>
				<label>
					状态
					<AdviceSelect
						aria-label="建议状态"
						className="ml-2 rounded border p-2"
						value={active.status}
						onChange={(event) =>
							change({ status: event.target.value as typeof initial.status })
						}
					>
						{["PENDING", "REJECTED", "ACCEPTED", "ACCEPTING", "ALL"].map(
							(state, index) => (
								<option key={state} value={state}>
									{["待处理", "不采纳", "已建档", "处理中", "全部"][index]}
								</option>
							),
						)}
					</AdviceSelect>
				</label>
				<label>
					置信度
					<AdviceSelect
						aria-label="建议置信度"
						className="ml-2 rounded border p-2"
						value={active.trustLevel}
						onChange={(event) =>
							change({
								trustLevel: event.target.value as typeof initial.trustLevel,
							})
						}
					>
						{["ALL", "HIGH", "MEDIUM", "LOW"].map((state, index) => (
							<option key={state} value={state}>
								{["全部", "高", "中", "低"][index]}
							</option>
						))}
					</AdviceSelect>
				</label>
				<label>
					排序
					<AdviceSelect
						aria-label="建议排序字段"
						className="ml-2 rounded border p-2"
						value={active.sort}
						onChange={(event) =>
							change({ sort: event.target.value as typeof initial.sort })
						}
					>
						<option value="updatedAt">更新时间</option>
						<option value="lastContactAt">最近联系时间</option>
						<option value="createdAt">创建时间</option>
						<option value="email">邮箱</option>
						<option value="companyName">公司</option>
						<option value="trustLevel">置信度</option>
					</AdviceSelect>
				</label>
				<Button
					variant="outline"
					onClick={() =>
						change({ direction: active.direction === "asc" ? "desc" : "asc" })
					}
				>
					{active.direction === "asc" ? "升序" : "降序"}
				</Button>
			</div>
			<div className="flex flex-wrap gap-3">
				<Field>
					<FieldLabel htmlFor="advice-contact-from">
						最近联系开始日期
					</FieldLabel>
					<Input
						id="advice-contact-from"
						type="date"
						value={dateFilterValue(active.contactFrom)}
						onChange={(event) =>
							change({ contactFrom: dateFilterBoundary(event.target.value) })
						}
					/>
				</Field>
				<Field>
					<FieldLabel htmlFor="advice-contact-to">最近联系结束日期</FieldLabel>
					<Input
						id="advice-contact-to"
						type="date"
						value={dateFilterValue(active.contactTo, true)}
						onChange={(event) =>
							change({
								contactTo: dateFilterBoundary(event.target.value, true),
							})
						}
					/>
				</Field>
				<Button
					variant="outline"
					onClick={() =>
						change({
							ownerIds: [],
							contactFrom: undefined,
							contactTo: undefined,
						})
					}
				>
					重置跟进人与日期
				</Button>
			</div>
			<details data-slot="filing-advice">
				<summary>建议跟进人</summary>
				<div className="flex flex-wrap gap-3">
					{owners.data?.owners.map((owner, _index, ownerList) => {
						const selectedOwners = active.ownerIds.length
							? active.ownerIds
							: ownerList
									.filter((value) => value.isSelf)
									.map((value) => value.id);
						return (
							<label key={owner.id} className="flex items-center gap-2">
								<AdviceCheckbox
									checked={selectedOwners.includes(owner.id)}
									onChange={(event) =>
										change({
											ownerIds: event.target.checked
												? [...new Set([...selectedOwners, owner.id])]
												: selectedOwners.filter((value) => value !== owner.id),
										})
									}
								/>
								{owner.name}
								{owner.isSelf ? "（本人）" : ""}
							</label>
						);
					})}
				</div>
			</details>
			<details data-slot="filing-advice">
				<summary>筛选不采纳原因及列偏好</summary>
				<div className="flex flex-wrap gap-3 p-2">
					{reasons.slice(1).map((name, index) => (
						<label key={name}>
							<AdviceCheckbox
								type="checkbox"
								checked={active.notAcceptTypes.includes(index + 1)}
								onChange={(event) =>
									change({
										notAcceptTypes: event.target.checked
											? [...active.notAcceptTypes, index + 1]
											: active.notAcceptTypes.filter(
													(value) => value !== index + 1,
												),
									})
								}
							/>{" "}
							{name}
						</label>
					))}
				</div>
				<div className="flex flex-wrap gap-3 p-2">
					{arranged.map((column, index) => (
						<span key={column}>
							<label>
								<AdviceCheckbox
									type="checkbox"
									checked={shown.includes(column)}
									onChange={(event) =>
										setVisible(
											event.target.checked
												? [...shown, column]
												: shown.filter((value) => value !== column),
										)
									}
								/>{" "}
								{labels[column]}
							</label>
							<Button
								variant="ghost"
								size="sm"
								aria-label={`前移${labels[column]}`}
								disabled={index === 0}
								onClick={() => {
									const current = arranged[index];
									const previous = arranged[index - 1];
									if (current === undefined || previous === undefined) return;
									const next = [...arranged];
									next[index - 1] = current;
									next[index] = previous;
									setOrder(next);
								}}
							>
								←
							</Button>
						</span>
					))}
				</div>
				<Button
					variant="outline"
					disabled={!shown.length || save.isPending}
					onClick={() =>
						save.mutate({
							filters: active,
							visibleColumns: shown,
							columnOrder: arranged,
						})
					}
				>
					保存筛选、排序和列偏好
				</Button>
			</details>
			{error && (
				<Alert variant="destructive">
					<AlertDescription>{error.message}</AlertDescription>
				</Alert>
			)}
			{list.isPending ? (
				<p>正在读取建议…</p>
			) : (
				<div className="overflow-auto">
					<Table layout="fixed" surface>
						<TableHeader>
							<TableRow>
								{arranged
									.filter((column) => shown.includes(column))
									.map((column) => (
										<TableHead key={column}>{labels[column]}</TableHead>
									))}
								<TableHead>操作</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{list.data?.rows.map((row) => (
								<TableRow key={row.id}>
									{arranged
										.filter((column) => shown.includes(column))
										.map((column) => (
											<TableCell
												truncate
												key={column}
												title={
													column === "lastMail"
														? (row.lastMail?.subject ?? "")
														: column === "user"
															? (row.user?.name ?? "")
															: String(row[column] ?? "")
												}
											>
												{column === "user" ? (
													row.user?.name
												) : column === "lastMail" ? (
													<Link
														href={url(
															row.canReview
																? `/mail?thread=${encodeURIComponent(row.threadId)}`
																: `/mail/subordinates?subordinate=${encodeURIComponent(row.userId)}&detailOwner=${encodeURIComponent(row.userId)}&thread=${encodeURIComponent(row.threadId)}`,
														)}
													>
														{row.lastMail?.subject ?? "查看来源邮件"}
													</Link>
												) : column === "lastContactAt" ? (
													new Date(row.lastContactAt).toLocaleString()
												) : column === "trustLevel" ? (
													{ HIGH: "高", MEDIUM: "中", LOW: "低" }[
														row.trustLevel as "HIGH" | "MEDIUM" | "LOW"
													]
												) : (
													row[column]
												)}
											</TableCell>
										))}
									<TableCell>
										{!row.canReview ? (
											"只读"
										) : row.status === "PENDING" ||
											row.status === "ACCEPTING" ? (
											<div className="flex flex-wrap gap-2">
												<Button
													size="sm"
													onClick={() => {
														setSelected({ row, kind: "accept" });
														setCompanyName(row.companyName);
														setPersonName(row.personName ?? "");
														setDomain(row.domain ?? "");
														accept.reset();
													}}
												>
													{row.status === "ACCEPTING" ? "继续建档" : "建为客户"}
												</Button>
												<Button
													variant="outline"
													size="sm"
													onClick={() => {
														setSelected({ row, kind: "reject" });
														setRemark("");
														setReason(1);
														reject.reset();
													}}
												>
													标记不采纳
												</Button>
											</div>
										) : row.status === "REJECTED" ? (
											`${reasons[row.notAcceptType]}${row.notAcceptRemark ? `：${row.notAcceptRemark}` : ""}`
										) : (
											"已建档"
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
					{!list.data?.rows.length && (
						<p className="p-6 text-muted-foreground">暂无建档建议。</p>
					)}
				</div>
			)}
			<div className="flex items-center gap-3">
				<Button
					variant="outline"
					disabled={page === 1}
					onClick={() => setPage((value) => value - 1)}
				>
					上一页
				</Button>
				<span>
					{page} · {list.data?.total ?? 0} 条
				</span>
				<Button
					variant="outline"
					disabled={!list.data || page * 30 >= list.data.total}
					onClick={() => setPage((value) => value + 1)}
				>
					下一页
				</Button>
			</div>
			<Dialog
				open={!!selected}
				onOpenChange={(open) => {
					if (!open) setSelected(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{selected?.kind === "accept" ? "核对并建为客户" : "标记不采纳"}
						</DialogTitle>
					</DialogHeader>
					<p className="text-sm">{selected?.row.email}</p>
					<p className="text-sm text-muted-foreground">
						证据：{selected?.row.evidence}
					</p>
					{selected?.kind === "accept" ? (
						<form
							className="flex flex-col gap-3"
							onSubmit={(event) => {
								event.preventDefault();
								accept.mutate({
									id: selected.row.id,
									fields: {
										email: selected.row.email,
										companyName,
										firstName: personName || null,
										domain: domain || null,
										leadSource: leadSource || null,
									},
								});
							}}
						>
							<label className="block">
								公司名称
								<Input
									required
									value={companyName}
									onChange={(event) => setCompanyName(event.target.value)}
								/>
							</label>
							<label className="block">
								联系人名称
								<Input
									value={personName}
									onChange={(event) => setPersonName(event.target.value)}
								/>
							</label>
							<label className="block">
								公司域名
								<Input
									value={domain}
									onChange={(event) => setDomain(event.target.value)}
								/>
							</label>
							<label className="block">
								客户来源
								<Input
									value={leadSource}
									onChange={(event) => setLeadSource(event.target.value)}
								/>
							</label>
							{accept.error && <p role="alert">{accept.error.message}</p>}
							{accept.data?.status === "needs-review" && (
								<p role="alert">请核对字段或必填的客户来源后重试。</p>
							)}
							<Button disabled={accept.isPending} type="submit">
								确认建为客户
							</Button>
						</form>
					) : (
						selected && (
							<form
								className="flex flex-col gap-3"
								onSubmit={(event) => {
									event.preventDefault();
									reject.mutate({ id: selected.row.id, reason, remark });
								}}
							>
								<label className="block">
									不采纳原因
									<AdviceSelect
										className="m-2 rounded border p-2"
										value={reason}
										onChange={(event) => setReason(Number(event.target.value))}
									>
										{reasons.slice(1).map((name, index) => (
											<option key={name} value={index + 1}>
												{name}
											</option>
										))}
									</AdviceSelect>
								</label>
								<label className="block">
									备注
									<Textarea
										required={reason === 5}
										maxLength={2000}
										value={remark}
										onChange={(event) => setRemark(event.target.value)}
									/>
								</label>
								{reject.error && <p role="alert">{reject.error.message}</p>}
								<Button disabled={reject.isPending} type="submit">
									确认不采纳
								</Button>
							</form>
						)
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}
