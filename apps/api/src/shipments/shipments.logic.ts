import { Prisma, type ShipmentStatus } from "@crm/db";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { ConflictException } from "@nestjs/common";
import { reserveWorkflowNumber } from "../access/workflow-number";
import type { ShipmentAction, ShipmentTransition } from "./shipments.contracts";
import type { ShipmentsDatabase } from "./shipments.scope";

const actions: Record<ShipmentStatus, ShipmentAction[]> = {
	DRAFT: ["edit", "confirm", "cancel"],
	CONFIRMED: ["ship", "cancel"],
	SHIPPED: ["deliver"],
	DELIVERED: [],
	CANCELLED: [],
	HISTORICAL: [],
};

export function shipmentActions(
	row: { status: ShipmentStatus; legacySource: string | null },
	canUpdate: boolean,
) {
	return row.legacySource || !canUpdate ? [] : actions[row.status];
}

export const shipmentTarget: Record<ShipmentTransition, ShipmentStatus> = {
	confirm: "CONFIRMED",
	ship: "SHIPPED",
	deliver: "DELIVERED",
	cancel: "CANCELLED",
};

export const shipText = (value: string | null | undefined) => value || null;
export const shipDate = (value: string | null | undefined) =>
	value ? new Date(value) : null;
export const shipDay = (value: Date | null) =>
	value?.toISOString().slice(0, 10) ?? null;
export const shipSearch = (value: string) => ({
	contains: value,
	mode: "insensitive" as const,
});

export function remainingShipmentQuantity(
	ordered: Prisma.Decimal,
	reserved: Prisma.Decimal | undefined,
) {
	return ordered.sub(reserved ?? 0);
}

export function reserveShipmentNumber(
	tx: Pick<ShipmentsDatabase, "$queryRaw">,
	shipmentDate: string,
) {
	return reserveWorkflowNumber(tx, "SHIP", shipmentDate);
}

export function shipmentWriteConflict(
	error: unknown,
	attempt: number,
): boolean {
	if (isTransactionWriteConflict(error)) {
		if (attempt >= 7)
			throw new ConflictException("出运或物流数据有并发变更，请刷新后重试");
		return true;
	}
	if (error instanceof Prisma.PrismaClientKnownRequestError) {
		if (error.code === "P2025")
			throw new ConflictException("记录已更新，请刷新后重试");
		if (error.code === "P2002")
			throw new ConflictException("编号或出运明细重复，请刷新后重试");
		if (error.code === "P2003")
			throw new ConflictException("关联记录已更新，请刷新后重试");
	}
	return false;
}
