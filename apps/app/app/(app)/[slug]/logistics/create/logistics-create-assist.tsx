"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { CardPanel, CardTitle } from "@crm/ui/components/card";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Textarea } from "@crm/ui/components/textarea";
import { useQueries } from "@tanstack/react-query";
import { CheckCircle2, Circle, ExternalLink, Sparkles } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	type LogisticsDraft,
	logisticsFields,
	type logisticsReadiness,
	logisticsSearchTerms,
	parseLogisticsPaste,
} from "./logistics-create-fields";

export function LogisticsPaste({
	canAttachBank,
	draft,
	disabled,
	onApply,
}: {
	canAttachBank: boolean;
	draft: LogisticsDraft;
	disabled: boolean;
	onApply: (values: LogisticsDraft) => void;
}) {
	const [open, setOpen] = useState(false);
	const [text, setText] = useState("");
	const inputId = useId();
	const parsed = parseLogisticsPaste(text, canAttachBank);
	const fields = logisticsFields.filter(({ key }) => parsed[key]);
	const overwrites = fields.some(
		({ key }) => draft[key]?.trim() && draft[key] !== parsed[key],
	);

	function changeOpen(next: boolean) {
		setOpen(next);
		if (!next) setText("");
	}

	return (
		<Dialog open={open} onOpenChange={changeOpen}>
			<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/25 bg-primary/5 px-4 py-3">
				<div className="flex items-center gap-3">
					<span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
						<Sparkles className="size-4" aria-hidden="true" />
					</span>
					<div>
						<p className="font-semibold text-sm">
							粘贴物流商资料，一键拆分填表
						</p>
						<p className="text-muted-foreground text-xs">
							粘贴公司、联系方式或开户资料，确认识别结果后填入。
						</p>
					</div>
				</div>
				<DialogTrigger asChild>
					<Button
						type="button"
						size="sm"
						variant="outline-primary"
						disabled={disabled}
					>
						智能识别填入
					</Button>
				</DialogTrigger>
			</div>
			<DialogContent size="matching" scrollable closeLabel="关闭">
				<DialogHeader>
					<DialogTitle>粘贴物流商资料</DialogTitle>
					<DialogDescription>
						资料会在本页识别。确认下方预览后再填入表单。
					</DialogDescription>
				</DialogHeader>
				<Field>
					<FieldLabel htmlFor={inputId}>物流商资料</FieldLabel>
					<Textarea
						id={inputId}
						rows={5}
						maxLength={12000}
						value={text}
						placeholder={"公司名称：\n联系电话：\n公司地址："}
						onChange={(event) => setText(event.target.value)}
					/>
				</Field>
				<p role="status" className="font-medium text-sm">
					{fields.length
						? `识别到 ${fields.length} 项`
						: text.trim()
							? "未识别到可填资料，请尝试在资料前标注字段名。"
							: "等待粘贴资料"}
				</p>
				{fields.length > 0 && (
					<dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-md border bg-muted/30 p-3 text-sm">
						{fields.map(({ key, label }) => (
							<div key={key} className="contents">
								<dt className="text-muted-foreground">{label}</dt>
								<dd className="wrap-anywhere">{parsed[key]}</dd>
							</div>
						))}
					</dl>
				)}
				{overwrites && (
					<p className="text-warning">填入后会替换表单中对应字段的已有内容。</p>
				)}
				<DialogFooter>
					<DialogClose asChild>
						<Button type="button" variant="outline">
							取消
						</Button>
					</DialogClose>
					<Button
						type="button"
						disabled={disabled || !fields.length}
						onClick={() => {
							onApply(parsed);
							changeOpen(false);
						}}
					>
						填入表单
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function DuplicateCheck({
	name,
	shortName,
}: {
	name: string;
	shortName: string;
}) {
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const full = name.trim();
	const short = shortName.trim();
	const [search, setSearch] = useState({ full: "", short: "" });
	useEffect(() => {
		const timer = setTimeout(() => setSearch({ full, short }), 350);
		return () => clearTimeout(timer);
	}, [full, short]);
	const waiting = full !== search.full || short !== search.short;
	const terms = logisticsSearchTerms(search.full, search.short);
	const queries = useQueries({
		queries: terms.map((q) => ({
			...trpc.shipments.logisticsList.queryOptions({
				q,
				source: "all",
				page: 1,
				pageSize: 5,
			}),
			enabled: !waiting,
			staleTime: 30_000,
			retry: false,
		})),
	});

	if (!full && !short)
		return (
			<p className="text-muted-foreground text-xs">
				输入公司名称或简称后，检索当前档案和孚盟历史。
			</p>
		);
	if (waiting || queries.some((query) => query.isPending))
		return (
			<p role="status" className="text-muted-foreground text-xs">
				正在检索相似档案…
			</p>
		);
	const failed = queries.some((query) => query.isError);
	const rows = [
		...new Map(
			queries
				.flatMap((query) => query.data?.rows ?? [])
				.map((row) => [row.id, row]),
		).values(),
	];
	const limited =
		rows.length > 5 ||
		queries.some(
			(query) => query.data && query.data.total > query.data.rows.length,
		);
	return (
		<div aria-live="polite" className="flex flex-col gap-2">
			{rows.length ? (
				<div className="rounded-md border border-warning/30 bg-warning/10 p-3 text-xs">
					<p className="font-semibold text-warning">
						{limited
							? "发现相似档案，显示前 5 条"
							: `发现 ${rows.length} 条相似档案`}
					</p>
					<ul className="mt-2 divide-y divide-warning/25 border-warning/25 border-t">
						{rows.slice(0, 5).map((row) => (
							<li
								key={row.id}
								className="flex items-center justify-between gap-2 py-2 last:pb-0"
							>
								<div className="min-w-0">
									<p className="truncate font-medium" title={row.name}>
										{row.name}
									</p>
									<p className="text-muted-foreground">
										{row.legacySource ? "孚盟历史" : "当前档案"} ·{" "}
										{row.active ? "已启用" : "已停用"}
									</p>
								</div>
								<Button asChild variant="link" size="xs">
									<Link
										href={url(`/logistics/${encodeURIComponent(row.id)}`)}
										target="_blank"
										rel="noopener"
										aria-label={`在新标签页查看 ${row.name}`}
									>
										查看对比 <ExternalLink aria-hidden="true" />
									</Link>
								</Button>
							</li>
						))}
					</ul>
				</div>
			) : (
				!failed && (
					<div className="flex items-center gap-2 rounded-md border border-primary/25 bg-primary/10 p-3 text-foreground text-xs">
						<CheckCircle2
							className="size-4 shrink-0 text-primary"
							aria-hidden="true"
						/>{" "}
						未检索到重名或相似档案
					</div>
				)
			)}
			{failed && (
				<div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
					<span>{rows.length ? "部分检索失败" : "查重失败"}</span>
					<Button
						type="button"
						variant="outline"
						size="xs"
						onClick={() => {
							for (const query of queries)
								if (query.isError) void query.refetch();
						}}
					>
						重试
					</Button>
				</div>
			)}
		</div>
	);
}

function SupportCard({
	title,
	badge,
	children,
}: {
	title: string;
	badge?: ReactNode;
	children: ReactNode;
}) {
	return (
		<CardPanel size="auto">
			<div className="grid gap-3 p-4">
				<div className="flex items-center justify-between gap-2">
					<CardTitle>
						<h2 className="font-semibold">{title}</h2>
					</CardTitle>
					{badge}
				</div>
				{children}
			</div>
		</CardPanel>
	);
}

export function LogisticsCreateSidebar({
	draft,
	readiness,
	canAttachBank,
	attachmentsEnabled,
	reviewEnabled,
}: {
	draft: LogisticsDraft;
	readiness: ReturnType<typeof logisticsReadiness>;
	canAttachBank: boolean;
	attachmentsEnabled: boolean;
	reviewEnabled: boolean | undefined;
}) {
	const checks = [
		{
			done: readiness.profile,
			label: "基础建档",
			detail: readiness.profile
				? "公司名称、类型和简称已填写"
				: "填写公司名称，建议补充简称和类型",
		},
		{
			done: readiness.bank,
			label: "请款资料",
			detail: !canAttachBank
				? "当前权限无法添加收款账号"
				: readiness.bank
					? "已填写默认收款账号与开户行"
					: "补充收款账号与开户行",
		},
		{
			done: readiness.attachment,
			label: "资质文件留档",
			detail: !attachmentsEnabled
				? "当前工作区未开启附件上传"
				: readiness.attachment
					? "资质文件将随档案提交"
					: "可添加营业执照或其他资质文件",
		},
	];
	const steps = [
		["提交建档资料", "系统自动生成物流档案编号"],
		reviewEnabled === undefined
			? ["根据审核配置处理", "已开启档案审核时，提交后进入审核"]
			: reviewEnabled
				? ["档案审核", "由具备档案审核权限的同事复核"]
				: ["档案直接生效", "保存后即可在物流列表中查看"],
		[
			"衔接出运与请款",
			reviewEnabled
				? "审核通过后可关联出运单，收款资料可用于请款"
				: "生效后可关联出运单，收款资料可用于请款",
		],
	];

	return (
		<aside
			aria-label="建档辅助"
			className="grid min-w-0 gap-3.5 lg:sticky lg:top-4 lg:self-start"
		>
			<SupportCard
				title="业务就绪检查"
				badge={
					<Badge
						variant="tag"
						aria-label={`已就绪 ${readiness.total} 项，共 3 项`}
					>
						{readiness.total} / 3
					</Badge>
				}
			>
				<ul className="grid gap-2.5 text-sm">
					{checks.map(({ done, label, detail }) => (
						<li key={label} className="flex items-start gap-2">
							{done ? (
								<CheckCircle2
									className="mt-0.5 size-4 shrink-0 text-primary"
									aria-hidden="true"
								/>
							) : (
								<Circle
									className="mt-0.5 size-4 shrink-0 text-muted-foreground"
									aria-hidden="true"
								/>
							)}
							<div>
								<p className="font-medium">
									{label} · {done ? "已就绪" : "待补充"}
								</p>
								<p className="text-muted-foreground text-xs">{detail}</p>
							</div>
						</li>
					))}
				</ul>
			</SupportCard>
			<SupportCard title="实时查重">
				<DuplicateCheck
					name={draft.name ?? ""}
					shortName={draft.shortName ?? ""}
				/>
			</SupportCard>
			<SupportCard title="提交后生效路径">
				<ol className="grid gap-2.5 text-sm">
					{steps.map(([label, detail], index) => (
						<li
							key={label}
							className="flex items-start gap-2"
							aria-current={index === 0 ? "step" : undefined}
						>
							<span
								aria-hidden="true"
								className="grid size-5 shrink-0 place-items-center rounded-full border bg-muted font-medium text-muted-foreground text-xs in-aria-[current=step]:border-primary/50 in-aria-[current=step]:bg-primary/10 in-aria-[current=step]:text-primary"
							>
								{index + 1}
							</span>
							<div>
								<p className="font-medium">{label}</p>
								<p className="text-muted-foreground text-xs">{detail}</p>
							</div>
						</li>
					))}
				</ol>
			</SupportCard>
		</aside>
	);
}
