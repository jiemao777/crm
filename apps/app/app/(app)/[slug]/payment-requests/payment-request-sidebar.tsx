import { Badge } from "@crm/ui/components/badge";
import { CardPanel } from "@crm/ui/components/card";
import { cn } from "@crm/ui/lib/utils";
import { Circle, CircleCheck } from "lucide-react";
import { paymentRequestStatusLabels } from "@/components/finance/finance-labels";
import { money } from "@/components/finance/finance-ui";
import type { RouterOutputs } from "@/lib/trpc/types";
import type { paymentRequestReadiness } from "./payment-request-create-state";

type Request = RouterOutputs["paymentRequests"]["detail"];

export function PaymentRequestSidebar({
	request,
	amount,
	currency,
	payee,
	dueDate,
	contractCount,
	approverName,
	checks,
}: {
	request?: Pick<Request, "requestNumber" | "status">;
	amount: string;
	currency: string;
	payee: string;
	dueDate: string;
	contractCount: number;
	approverName: string | null;
	checks: ReturnType<typeof paymentRequestReadiness>;
}) {
	const rows = [
		["请款编号", request?.requestNumber ?? "保存后生成"],
		["收款单位", payee || "待填写"],
		["要求付款", dueDate || "未指定"],
		["关联合同", `${contractCount} 张`],
		["指定审核人", approverName ?? "未指定"],
	];
	const items = [
		{
			done: checks.required,
			title: checks.required ? "必填付款信息已齐" : "待补齐必填付款信息",
			description: "收款单位、货币、付款金额、申请日期",
		},
		{
			done: checks.basis,
			title: checks.basis ? "已关联付款依据" : "未关联合同或采购单",
			description: contractCount
				? `已关联 ${contractCount} 张销售合同`
				: checks.basis
					? "已关联采购单"
					: "可关联合同或采购单",
		},
		{
			done: checks.attachment,
			title: checks.attachment ? "已添加付款凭证附件" : "未添加付款凭证附件",
			description: "可附上付款凭证或发票",
		},
	];
	const doneCount = items.filter(({ done }) => done).length;
	const steps = [
		{
			title: "保存请款单",
			description: request ? "保存修改后可在详情页查看" : "保存后生成请款编号",
		},
		{
			title: approverName ? `提交「${approverName}」审批` : "提交审批",
			description: approverName
				? "核对金额、合同与收款账户信息"
				: "提交时可指定审核人",
		},
		{
			title: "审批通过并付款",
			description: "登记付款后可归档打款水单",
		},
	];

	return (
		<aside
			aria-label="请款辅助信息"
			className="grid min-w-0 gap-3 lg:sticky lg:top-4 lg:max-h-[calc(100svh-9rem)] lg:overflow-y-auto"
		>
			<CardPanel size="auto">
				<div className="flex flex-col gap-3 p-4">
					<div className="flex items-center justify-between gap-2">
						<h2 className="font-semibold text-sm">请款摘要</h2>
						<Badge variant="outline">
							{paymentRequestStatusLabels[request?.status ?? "DRAFT"]}
						</Badge>
					</div>
					<dl className="grid min-w-0 gap-2 text-sm">
						<div className="mb-1 grid min-w-0 gap-1 rounded-md border border-success/25 bg-success/10 p-3 text-success">
							<dt className="text-xs">本次付款金额（{currency}）</dt>
							<dd className="break-all font-mono font-semibold text-xl tabular-nums">
								{/^\d+(\.\d+)?$/.test(amount)
									? currency === "CNY"
										? `¥ ${money(amount)}`
										: money(amount, currency)
									: "待填写"}
							</dd>
						</div>
						{rows.map(([label, value]) => (
							<div
								key={label}
								className="flex min-w-0 items-baseline justify-between gap-3"
							>
								<dt className="shrink-0 text-muted-foreground">{label}</dt>
								<dd className="min-w-0 break-all text-right">{value}</dd>
							</div>
						))}
					</dl>
				</div>
			</CardPanel>
			<CardPanel size="auto">
				<div className="flex flex-col gap-3 p-4">
					<div className="flex items-center justify-between gap-2">
						<h2 className="font-semibold text-sm">提交前检查</h2>
						<Badge variant={doneCount === items.length ? "tag" : "outline"}>
							<span className="sr-only">已完成</span>
							{doneCount} / {items.length}
						</Badge>
					</div>
					<ul className="grid gap-2">
						{items.map(({ done, title, description }) => {
							const Icon = done ? CircleCheck : Circle;
							return (
								<li
									key={description}
									className="flex items-start gap-2 text-sm"
								>
									<Icon
										aria-hidden
										className={cn(
											"mt-0.5 size-4 shrink-0",
											done ? "text-primary" : "text-muted-foreground",
										)}
									/>
									<div>
										<p>{title}</p>
										<p className="text-muted-foreground text-xs">
											{description}
										</p>
									</div>
								</li>
							);
						})}
					</ul>
				</div>
			</CardPanel>
			<CardPanel size="auto">
				<div className="flex flex-col gap-3 p-4">
					<h2 className="font-semibold text-sm">审批流转路径</h2>
					<ol className="grid gap-2">
						{steps.map(({ title, description }, index) => (
							<li key={title} className="flex items-start gap-2 text-sm">
								<Badge aria-hidden variant={index === 0 ? "tag" : "outline"}>
									{index + 1}
								</Badge>
								<div className="min-w-0 break-words">
									<p>{title}</p>
									<p className="text-muted-foreground text-xs">{description}</p>
								</div>
							</li>
						))}
					</ol>
				</div>
			</CardPanel>
		</aside>
	);
}
