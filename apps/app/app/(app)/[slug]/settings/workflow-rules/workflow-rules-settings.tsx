"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { SettingsNotice } from "@crm/ui/components/settings-page";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

const numberLabels = {
	PO: "采购订单",
	SHIP: "出运安排",
	CI: "商业发票",
	PL: "装箱单",
	CONTRACT: "销售合同单证",
	PR: "请款单",
	RCPT: "收款单",
} as const;
const kinds = Object.keys(numberLabels) as (keyof typeof numberLabels)[];
type WorkflowRules = RouterOutputs["workflowRules"]["list"];

export function WorkflowRulesSettings() {
	const trpc = useTRPC();
	const query = useQuery(trpc.workflowRules.list.queryOptions());
	if (query.isPending) return <p role="status">正在读取审批与编号规则</p>;
	if (query.isError) {
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button variant="link" onClick={() => void query.refetch()}>
					重试
				</Button>
			</Alert>
		);
	}
	return <RulesForm key={query.data.version} rules={query.data} />;
}

function RulesForm({ rules }: { rules: WorkflowRules }) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const url = useWorkspaceUrl();
	const formatMonth = new Date().toISOString().slice(0, 7).replace("-", "");
	const save = useMutation(
		trpc.workflowRules.save.mutationOptions({
			onSuccess: (data) => {
				cache.setQueryData(trpc.workflowRules.list.queryKey(), data);
				void cache.invalidateQueries(trpc.purchaseOrders.pathFilter());
				toast.success("审批与编号规则已保存");
			},
		}),
	);
	return (
		<form
			className="grid min-w-0 gap-5"
			onSubmit={(event) => {
				event.preventDefault();
				const data = new FormData(event.currentTarget);
				const value = (key: string) => String(data.get(key) ?? "").trim();
				const numberPrefixes = Object.fromEntries(
					kinds.map((kind) => [kind, value(kind)]),
				) as WorkflowRules["numberPrefixes"];
				save.mutate({
					version: rules.version,
					purchaseApprovalThresholdCny: value("purchaseThreshold") || null,
					numberPrefixes,
				});
			}}
		>
			<fieldset className="grid gap-4" disabled={save.isPending}>
				<legend className="mb-3 font-semibold">审批</legend>
				<SettingsNotice>
					销售订单和请款单须由指定审批人审核。采购、销售和请款共用
					<Link
						className="ml-1 underline"
						href={url("/settings/approver-restrictions")}
					>
						审批人限制
					</Link>
					。
				</SettingsNotice>
				<Field className="max-w-md">
					<FieldLabel htmlFor="purchase-approval-threshold">
						采购审批门槛（人民币元）
					</FieldLabel>
					<Input
						id="purchase-approval-threshold"
						name="purchaseThreshold"
						inputMode="decimal"
						pattern="[0-9]{1,16}([.][0-9]{1,2})?"
						placeholder="未设置"
						defaultValue={rules.purchaseApprovalThresholdCny ?? ""}
					/>
					<FieldDescription>
						留空时所有采购单都须审批。设置后，低于门槛的采购单可按提交时的锁定人民币金额自动批准。达到门槛、没有折算金额或已进入审批的单据仍须人工处理。
					</FieldDescription>
				</Field>
			</fieldset>
			<fieldset className="grid min-w-0 gap-4" disabled={save.isPending}>
				<legend className="mb-3 font-semibold">编号</legend>
				<SettingsNotice>
					格式为前缀-年月-四位流水号。新前缀从当月已发的流水号接续，跨月开始新流水号。已发编号和
					PI 规则按原记录保留。
				</SettingsNotice>
				<div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{kinds.map((kind) => (
						<Field key={kind}>
							<FieldLabel htmlFor={`number-prefix-${kind}`}>
								{numberLabels[kind]}前缀
							</FieldLabel>
							<Input
								id={`number-prefix-${kind}`}
								name={kind}
								className="uppercase"
								maxLength={12}
								pattern="[A-Za-z][A-Za-z0-9]{0,11}"
								required
								defaultValue={rules.numberPrefixes[kind]}
							/>
							<FieldDescription>
								{rules.numberPrefixes[kind]}-{formatMonth}-0001
							</FieldDescription>
						</Field>
					))}
				</div>
			</fieldset>
			{save.isError ? (
				<Alert variant="destructive">
					<AlertDescription>{save.error.message}</AlertDescription>
				</Alert>
			) : null}
			<div className="flex justify-end">
				<Button type="submit" disabled={save.isPending}>
					{save.isPending ? "正在保存" : "保存规则"}
				</Button>
			</div>
		</form>
	);
}
