"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { useQuery } from "@tanstack/react-query";
import {
	ArrowUpRight,
	CheckCircle2,
	Circle,
	CircleAlert,
	Search,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import type { supplierReadiness } from "./supplier-create-fields";

const duplicateSearchOptions = { source: "all", page: 1, pageSize: 5 } as const;

function SupplierDuplicateCheck({
	name,
	shortName,
}: {
	name: string;
	shortName: string;
}) {
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const company = name.trim().slice(0, 200);
	const alias = shortName.trim();
	const distinctAlias =
		alias.toLowerCase() === company.toLowerCase() ? "" : alias;
	const [search, setSearch] = useState({ company: "", alias: "" });
	useEffect(() => {
		const timer = setTimeout(
			() => setSearch({ company, alias: distinctAlias }),
			350,
		);
		return () => clearTimeout(timer);
	}, [company, distinctAlias]);

	const settled = company === search.company && distinctAlias === search.alias;
	const byCompany = useQuery({
		...trpc.suppliers.list.queryOptions({
			...duplicateSearchOptions,
			q: search.company,
		}),
		enabled: settled && Boolean(search.company),
	});
	const byAlias = useQuery({
		...trpc.suppliers.list.queryOptions({
			...duplicateSearchOptions,
			q: search.alias,
		}),
		enabled: settled && Boolean(search.alias),
	});
	const activeQueries = [
		...(search.company ? [byCompany] : []),
		...(search.alias ? [byAlias] : []),
	];
	const matches = new Map(
		activeQueries.flatMap(({ data }) =>
			(data?.rows ?? []).map((row) => [row.id, row] as const),
		),
	);
	const pending = !settled || activeQueries.some((query) => query.isPending);
	const failed = activeQueries.some((query) => query.isError);
	const hasMore =
		matches.size > 5 ||
		activeQueries.some(({ data }) => data && data.total > data.rows.length);

	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>
					<h2>实时查重（防重复建档）</h2>
				</CardTitle>
			</CardHeader>
			<div role="status" className="grid gap-2 text-xs">
				{!company && !alias ? (
					<p className="flex items-center gap-2 text-muted-foreground">
						<Search className="size-4 shrink-0" aria-hidden="true" />
						输入公司名称或简称，查询当前档案和孚盟历史。
					</p>
				) : pending ? (
					<p className="text-muted-foreground">正在查找相似供应商…</p>
				) : (
					<>
						{failed ? (
							<div className="flex flex-wrap items-center gap-2">
								<CircleAlert
									className="size-4 text-destructive"
									aria-hidden="true"
								/>
								<span>部分或全部查重请求失败</span>
								<Button
									type="button"
									variant="outline"
									size="xs"
									onClick={() => {
										for (const query of activeQueries)
											if (query.isError) void query.refetch();
									}}
								>
									重试
								</Button>
							</div>
						) : null}
						{matches.size ? (
							<>
								<p className="flex items-center gap-2 rounded-md bg-muted p-2.5 text-foreground">
									<CircleAlert
										className="size-4 text-warning"
										aria-hidden="true"
									/>
									发现相似档案，提交前可查看对比。
								</p>
								<ul className="divide-y rounded-md border">
									{[...matches.values()].slice(0, 5).map((row) => (
										<li key={row.id} className="grid gap-1 px-2.5 py-2">
											<Link
												href={url(`/suppliers/${encodeURIComponent(row.id)}`)}
												prefetch={false}
												target="_blank"
												rel="noopener noreferrer"
												className="flex items-start gap-1 font-medium text-primary underline underline-offset-2"
											>
												<span className="min-w-0 wrap-anywhere">
													{row.name}
												</span>
												<ArrowUpRight
													className="size-3 shrink-0"
													aria-hidden="true"
												/>
												<span className="sr-only">（新窗口打开）</span>
											</Link>
											<span className="wrap-anywhere text-muted-foreground">
												{[
													row.shortName,
													row.code,
													row.legacySource === "FUMENG"
														? "孚盟历史"
														: "当前档案",
												]
													.filter(Boolean)
													.join(" · ")}
											</span>
										</li>
									))}
								</ul>
								{hasMore ? (
									<p className="text-muted-foreground">
										仅显示前 5 条匹配档案。
									</p>
								) : null}
							</>
						) : !failed ? (
							<p className="flex items-center gap-2 rounded-md border border-primary/25 bg-primary/5 p-2.5 text-foreground">
								<CheckCircle2
									className="size-4 shrink-0 text-primary"
									aria-hidden="true"
								/>
								未检索到重名或相似供应商
							</p>
						) : null}
					</>
				)}
			</div>
		</Card>
	);
}

export function SupplierCreateSidebar({
	name,
	shortName,
	readiness,
	canAttachBank,
	attachmentsEnabled,
	reviewEnabled,
}: {
	name: string;
	shortName: string;
	readiness: ReturnType<typeof supplierReadiness>;
	canAttachBank: boolean;
	attachmentsEnabled: boolean;
	reviewEnabled: boolean | undefined;
}) {
	const checks = [
		{
			done: readiness.basic,
			label: readiness.basic ? "基础建档已就绪" : "基础建档待补充",
			hint: readiness.basic
				? "名称、简称与负责业务员已填写"
				: "填写名称、简称与负责业务员",
		},
		{
			done: readiness.bank,
			label: readiness.bank ? "收款资料已就绪" : "收款资料待补充",
			hint: canAttachBank
				? "用于关联请款单的默认收款账号与开户行"
				: "当前权限无法随档案新增收款账号",
		},
		{
			done: readiness.attachment,
			label: readiness.attachment ? "资质文件已随附" : "资质文件待补充",
			hint: attachmentsEnabled
				? "可随档案提交营业执照等资质文件"
				: "当前未启用资质附件上传",
		},
	];
	const steps = [
		["新建为「线索」并提交", "系统自动生成唯一供应商编号"],
		reviewEnabled === true
			? ["档案审核复核", "审核通过后转为可用供应商档案"]
			: reviewEnabled === false
				? ["供应商档案生效", "提交后直接建档"]
				: ["档案生效", "根据当前审核配置流转"],
		["发起业务", "可关联采购单、请款单与报价"],
	];

	return (
		<aside
			className="grid min-w-0 content-start gap-4 self-start lg:sticky lg:top-0 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto"
			aria-label="建档辅助"
		>
			<Card variant="workbench">
				<CardHeader>
					<CardTitle>
						<h2>业务就绪检查</h2>
					</CardTitle>
					<CardAction>
						<Badge variant="tag">{readiness.score} / 3</Badge>
					</CardAction>
				</CardHeader>
				<ul className="grid gap-2.5">
					{checks.map(({ done, label, hint }) => (
						<li key={label} className="flex items-start gap-2 text-xs">
							{done ? (
								<CheckCircle2
									className="size-4 shrink-0 text-primary"
									aria-hidden="true"
								/>
							) : (
								<Circle
									className="size-4 shrink-0 text-muted-foreground"
									aria-hidden="true"
								/>
							)}
							<div>
								<p className="font-medium">{label}</p>
								<p className="mt-0.5 text-muted-foreground">{hint}</p>
							</div>
						</li>
					))}
				</ul>
			</Card>
			<SupplierDuplicateCheck name={name} shortName={shortName} />
			<Card variant="workbench">
				<CardHeader>
					<CardTitle>
						<h2>提交后生效路径</h2>
					</CardTitle>
				</CardHeader>
				<ol className="grid gap-2.5">
					{steps.map(([title, hint], index) => (
						<li key={title} className="flex items-start gap-2 text-xs">
							<Badge
								variant={index === 0 ? "default" : "secondary"}
								aria-hidden="true"
							>
								{index + 1}
							</Badge>
							<div>
								<p className="font-medium">{title}</p>
								<p className="mt-0.5 text-muted-foreground">{hint}</p>
							</div>
						</li>
					))}
				</ol>
			</Card>
		</aside>
	);
}
