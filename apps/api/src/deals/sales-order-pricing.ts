import type { Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";

export function salesTotal(value: Prisma.Decimal) {
	const total = value.toDecimalPlaces(2);
	if (total.gte(1_000_000_000_000))
		throw new BadRequestException("销售订单金额超出可用范围");
	return total;
}
