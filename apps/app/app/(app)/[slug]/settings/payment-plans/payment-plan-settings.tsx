"use client";

import Add from "@carbon/icons-react/es/Add";
import TrashCan from "@carbon/icons-react/es/TrashCan";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsNotice,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SettingsContent } from "@crm/ui/components/settings-workspace";
import { Spinner } from "@crm/ui/components/spinner";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";

type Installment = { name: string; basisPoints: number };
type DraftRow = { id: number; name: string; percent: string };
type Plan = {
	id: string;
	name: string;
	version: number;
	installments: unknown;
};

function rowsFrom(installments: unknown): DraftRow[] {
	const list = Array.isArray(installments)
		? (installments as Installment[])
		: [];
	if (!list.length) return [{ id: 1, name: "", percent: "" }];
	return list.map((row, index) => ({
		id: index + 1,
		name: row.name,
		percent: String(row.basisPoints / 100),
	}));
}

function formatInstallments(installments: unknown) {
	const list = Array.isArray(installments)
		? (installments as Installment[])
		: [];
	return list.map((row) => `${row.name} ${row.basisPoints / 100}%`).join("、");
}

export function PaymentPlanSettings() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const plans = useQuery(trpc.deals.paymentPlans.queryOptions());
	const { permission, can } = useAccess();
	const canManage =
		permission?.systemRole === "owner" ||
		permission?.systemRole === "admin" ||
		(permission?.enabled && can("settings", "manage_orders"));
	const list = (plans.data ?? []) as Plan[];
	const [draftId, setDraftId] = useState<string | null>(null);
	const [name, setName] = useState("");
	const [version, setVersion] = useState(0);
	const [rows, setRows] = useState<DraftRow[]>([
		{ id: 1, name: "定金", percent: "30" },
		{ id: 2, name: "尾款", percent: "70" },
	]);

	const reset = () => {
		setDraftId(null);
		setName("");
		setVersion(0);
		setRows([
			{ id: 1, name: "定金", percent: "30" },
			{ id: 2, name: "尾款", percent: "70" },
		]);
	};

	const save = useMutation(
		trpc.deals.savePaymentPlan.mutationOptions({
			onSuccess: () => {
				toast.success("付款计划已保存");
				reset();
				void queryClient.invalidateQueries({
					queryKey: trpc.deals.paymentPlans.pathKey(),
				});
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const startEdit = (plan: Plan) => {
		setDraftId(plan.id);
		setName(plan.name);
		setVersion(plan.version);
		setRows(rowsFrom(plan.installments));
	};

	const submit = () => {
		if (!canManage || save.isPending) return;
		if (!name.trim()) {
			toast.error("请填写付款计划名称");
			return;
		}
		const installments = rows
			.filter((row) => row.name.trim() && row.percent.trim())
			.map((row) => ({
				name: row.name.trim(),
				basisPoints: Math.round(Number(row.percent) * 100),
			}));
		if (!installments.length) {
			toast.error("至少填写一期");
			return;
		}
		const total = installments.reduce((sum, row) => sum + row.basisPoints, 0);
		if (total !== 10000) {
			toast.error("各期比例之和必须为 100%");
			return;
		}
		save.mutate({
			id: draftId ?? undefined,
			name: name.trim(),
			installments,
			version,
		});
	};

	if (plans.isError)
		return (
			<Alert>
				<AlertDescription>{plans.error.message}</AlertDescription>
				<Button
					variant="outline"
					size="sm"
					onClick={() => void plans.refetch()}
				>
					重试
				</Button>
			</Alert>
		);

	return (
		<div className="flex min-w-0 flex-col gap-4">
			<SettingsNotice>
				本地订单可以引用付款计划模板。保存订单时会记录当时的名称、期数和模板版本。
			</SettingsNotice>
			<SettingsActionBar>
				<h2 id="payment-plan-list-heading">付款计划</h2>
			</SettingsActionBar>
			{plans.isPending ? (
				<p role="status" className="text-muted-foreground text-sm">
					加载中…
				</p>
			) : (
				<Table
					aria-labelledby="payment-plan-list-heading"
					density="settings"
					surface
				>
					<TableHeader>
						<TableRow>
							<TableHead scope="col">名称</TableHead>
							{canManage && (
								<TableHead scope="col" className="text-right">
									操作
								</TableHead>
							)}
						</TableRow>
					</TableHeader>
					<TableBody>
						{list.length === 0 ? (
							<TableRow>
								<TableCell colSpan={canManage ? 2 : 1}>
									<SettingsEmpty>还没有付款计划</SettingsEmpty>
								</TableCell>
							</TableRow>
						) : (
							list.map((plan) => (
								<TableRow key={plan.id}>
									<TableCell className="whitespace-normal wrap-anywhere">
										<p className="font-medium">{plan.name}</p>
										<p className="text-muted-foreground text-xs">
											v{plan.version} · {formatInstallments(plan.installments)}
										</p>
									</TableCell>
									{canManage && (
										<TableCell className="text-right">
											<SettingsRowActions>
												<Button
													type="button"
													size="sm"
													variant="link"
													onClick={() => startEdit(plan)}
												>
													编辑
												</Button>
											</SettingsRowActions>
										</TableCell>
									)}
								</TableRow>
							))
						)}
					</TableBody>
				</Table>
			)}

			{canManage && (
				<SettingsContent>
					<SettingsActionBar>
						<h2>{draftId ? "编辑付款计划" : "新建付款计划"}</h2>
					</SettingsActionBar>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="plan-name">名称</FieldLabel>
							<Input
								id="plan-name"
								value={name}
								onChange={(event) => setName(event.target.value)}
								placeholder="例如 30% 定金 + 70% 尾款"
							/>
						</Field>
						{rows.map((row, index) => (
							<div key={row.id} className="flex items-end gap-2">
								<Field className="min-w-0 flex-1">
									<FieldLabel htmlFor={`plan-row-name-${row.id}`}>
										第 {index + 1} 期
									</FieldLabel>
									<Input
										id={`plan-row-name-${row.id}`}
										value={row.name}
										onChange={(event) =>
											setRows((current) =>
												current.map((item) =>
													item.id === row.id
														? { ...item, name: event.target.value }
														: item,
												),
											)
										}
										placeholder="例如 定金"
									/>
								</Field>
								<Field className="w-28">
									<FieldLabel htmlFor={`plan-row-percent-${row.id}`}>
										比例 %
									</FieldLabel>
									<Input
										id={`plan-row-percent-${row.id}`}
										type="number"
										value={row.percent}
										onChange={(event) =>
											setRows((current) =>
												current.map((item) =>
													item.id === row.id
														? { ...item, percent: event.target.value }
														: item,
												),
											)
										}
									/>
								</Field>
								<Button
									type="button"
									size="sm"
									variant="ghost"
									aria-label={`删除第 ${index + 1} 期`}
									onClick={() =>
										setRows((current) =>
											current.length === 1
												? current
												: current.filter((item) => item.id !== row.id),
										)
									}
								>
									<Icon icon={TrashCan} />
								</Button>
							</div>
						))}
					</FieldGroup>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							variant="outline"
							onClick={() =>
								setRows((current) => [
									...current,
									{
										id: Math.max(...current.map((row) => row.id)) + 1,
										name: "",
										percent: "",
									},
								])
							}
						>
							<Icon icon={Add} data-icon="inline-start" />
							添加一期
						</Button>
						<Button
							type="button"
							size="sm"
							disabled={save.isPending}
							onClick={submit}
						>
							{save.isPending ? <Spinner data-icon="inline-start" /> : null}
							保存付款计划
						</Button>
						{draftId ? (
							<Button type="button" size="sm" variant="ghost" onClick={reset}>
								取消编辑
							</Button>
						) : null}
					</div>
					<FieldDescription>
						比例合计必须是 100%。只有所有者或管理员可以保存。
					</FieldDescription>
				</SettingsContent>
			)}
		</div>
	);
}
