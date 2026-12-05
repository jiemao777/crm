"use client";

import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { StatusBadge } from "@crm/ui/components/status-badge";
import type { StatusTone } from "@crm/ui/components/status-indicator";
import { cn } from "@crm/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";
import { type Language, type TranslationKey, translate } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";

export const ORDER_STATUSES = [
	{ value: "DRAFT", key: "order.status.draft" },
	{ value: "CONFIRMED", key: "order.status.confirmed" },
	{ value: "IN_PRODUCTION", key: "order.status.inProduction" },
	{ value: "READY_TO_SHIP", key: "order.status.readyToShip" },
	{ value: "SHIPPED", key: "order.status.shipped" },
	{ value: "DELIVERED", key: "order.status.delivered" },
	{ value: "COMPLETED", key: "order.status.completed" },
	{ value: "CANCELLED", key: "order.status.cancelled" },
] as const satisfies readonly { value: string; key: TranslationKey }[];

export type OrderStatus = (typeof ORDER_STATUSES)[number]["value"];

const TONE: Record<OrderStatus, StatusTone> = {
	DRAFT: "neutral",
	CONFIRMED: "info",
	IN_PRODUCTION: "warning",
	READY_TO_SHIP: "warning",
	SHIPPED: "info",
	DELIVERED: "success",
	COMPLETED: "success",
	CANCELLED: "error",
};

function isOrderStatus(value: string): value is OrderStatus {
	return value in TONE;
}

export function orderStatusLabel(
	status: string,
	language: Language = "en",
): string {
	const entry = ORDER_STATUSES.find((option) => option.value === status);
	return entry ? translate(language, entry.key) : status;
}

export type OrderStatusOptionRef = { id: string; name: string } | null;

export function OrderStatusBadge({
	status,
	option,
	className,
}: {
	status: string;
	option?: OrderStatusOptionRef;
	className?: string;
}) {
	const { language } = useLanguage();
	const label =
		option === undefined ? orderStatusLabel(status, language) : option?.name;
	return (
		<StatusBadge
			data-slot="order-status"
			data-status={status}
			tone={isOrderStatus(status) ? TONE[status] : "neutral"}
			className={cn("font-medium", className)}
			title={label ?? "未关联订单状态"}
		>
			{label ?? "—"}
		</StatusBadge>
	);
}

export function useOrderStatusOptions() {
	const trpc = useTRPC();
	return useQuery({
		...trpc.deals.orderStatusOptions.queryOptions(),
		staleTime: 5 * 60_000,
	});
}

export function OrderStatusSelect({
	value,
	disabled,
	className,
	onChange,
}: {
	value: string | null;
	disabled?: boolean;
	className?: string;
	onChange: (statusOptionId: string) => void;
}) {
	const { t } = useLanguage();
	const options = useOrderStatusOptions();
	return (
		<Select
			value={value ?? undefined}
			disabled={disabled || !options.data}
			onValueChange={onChange}
		>
			<SelectTrigger
				className={cn("w-48", className)}
				aria-label={t("order.changeStatus")}
			>
				<SelectValue placeholder="—" />
			</SelectTrigger>
			<SelectContent>
				{(options.data ?? []).map((option) => (
					<SelectItem key={option.id} value={option.id}>
						{option.name}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
