"use client";

import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { PaymentPlanSettings } from "../payment-plans/payment-plan-settings";
import { SalesOrderStatusSettings } from "./sales-order-status-settings";

const settingsTab = parseAsStringLiteral(["status", "payment-plans"] as const)
	.withDefault("status")
	.withOptions({ history: "push" });

export function OrderSettings() {
	const [tab, setTab] = useQueryState("tab", settingsTab);
	return (
		<Tabs
			className="min-w-0 gap-4"
			value={tab}
			onValueChange={(value) => void setTab(settingsTab.parse(value))}
		>
			<SettingsTabs
				aria-label="销售订单设置"
				previousLabel="向左滚动标签"
				nextLabel="向右滚动标签"
			>
				<TabsTrigger value="status">销售订单状态</TabsTrigger>
				<TabsTrigger value="payment-plans">付款计划</TabsTrigger>
			</SettingsTabs>
			<TabsContent value="status" className="min-w-0">
				<SalesOrderStatusSettings />
			</TabsContent>
			<TabsContent value="payment-plans" className="min-w-0">
				<PaymentPlanSettings />
			</TabsContent>
		</Tabs>
	);
}
