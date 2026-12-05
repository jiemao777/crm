import type { OrderFundAccountModel, Prisma } from "@crm/db";
import { BadRequestException, ConflictException } from "@nestjs/common";
import type { z } from "zod";
import type { orderFundAccountInput } from "./fund-accounts.contracts";

export type OrderFundAccountInput = z.infer<typeof orderFundAccountInput>;

export const fundAccountFields = {
	name: true,
	holder: true,
	bank: true,
	number: true,
	address: true,
	moreInformation: true,
} as const;

export function maskBankNumber(number: string) {
	const characters = Array.from(number.replace(/[\s-]/g, ""));
	return characters.length > 4
		? `••••${characters.slice(-4).join("")}`
		: "••••";
}

export function projectOrderFundAccount(
	snapshot: OrderFundAccountModel | null | undefined,
) {
	if (!snapshot) return null;
	const { orderId: _, number, ...fields } = snapshot;
	return { ...fields, number: maskBankNumber(number) };
}

export async function resolveOrderFundAccount(
	tx: Prisma.TransactionClient,
	input: OrderFundAccountInput,
) {
	const { fundAccountId: id, expectedFundAccountVersion: version } = input;
	if (!id) {
		if (version !== undefined)
			throw new BadRequestException("请先选择资金账户");
		return null;
	}
	const account = await tx.fundAccount.findUnique({
		where: { id },
		select: { ...fundAccountFields, active: true, version: true },
	});
	if (!account?.active)
		throw new ConflictException("资金账户不存在或已停用，请重新选择");
	if (account.version !== version)
		throw new ConflictException("资金账户已变更，请重新选择");
	const { active: _, version: sourceVersion, ...fields } = account;
	return { ...fields, sourceId: id, sourceVersion };
}
