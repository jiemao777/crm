import { Prisma, type SalesOrderFeeModel } from "@crm/db";
import { BadRequestException, ConflictException } from "@nestjs/common";
import type { OrderFeeInput } from "./order-fees.contracts";

export async function resolveOrderFees(
	tx: Prisma.TransactionClient,
	rows: OrderFeeInput[],
	existing: SalesOrderFeeModel[] = [],
) {
	const ids = [
		...new Set(
			rows.flatMap((row) => ("feeItemId" in row ? [row.feeItemId] : [])),
		),
	];
	const items = ids.length
		? await tx.orderFeeItem.findMany({
				where: { id: { in: ids }, active: true },
				select: { id: true, name: true, version: true },
			})
		: [];
	const current = new Map(existing.map((row) => [row.id, row]));
	const catalog = new Map(items.map((item) => [item.id, item]));

	const fees = rows.map((row, position) => {
		if ("id" in row) {
			const saved = current.get(row.id);
			if (!saved) throw new BadRequestException("费用明细不存在或重复");
			current.delete(row.id);
			const { orderId: _, ...fee } = saved;
			return {
				...fee,
				position,
				amount:
					row.amount === undefined
						? fee.amount
						: new Prisma.Decimal(row.amount),
			};
		}
		const item = catalog.get(row.feeItemId);
		if (!item || item.version !== row.expectedFeeItemVersion)
			throw new ConflictException("费用项目已变更或停用，请重新选择");
		return {
			feeItemId: item.id,
			name: item.name,
			amount: new Prisma.Decimal(row.amount),
			position,
			legacy: false,
		};
	});
	const sum = fees.reduce(
		(total, fee) => total.add(fee.amount),
		new Prisma.Decimal(0),
	);
	if (sum.abs().greaterThan("999999999999.99"))
		throw new BadRequestException("附加费用合计超出订单金额范围");
	return { fees, total: fees.length ? sum : null };
}

export function projectOrderFee({
	id,
	name,
	amount,
	legacy,
}: SalesOrderFeeModel) {
	return { id, name, amount: amount.toFixed(2), legacy };
}
