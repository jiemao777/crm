import { Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { reserveWorkflowNumber } from "../access/workflow-number";
import type {
	PaymentRequestAction,
	PaymentRequestStatus,
	PaymentRequestTransition,
} from "./payment-requests.contracts";

const FinanceDecimal = Prisma.Decimal.clone({ precision: 60 });
export const financeDecimal = (value: string | number | Prisma.Decimal) =>
	new FinanceDecimal(value);
export const roundMoney = (value: Prisma.Decimal, scale = 2) =>
	financeDecimal(value).toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP);

export const cleanText = (value: string | null | undefined) => value || null;

export function baseRate(currency: string, input: string | null | undefined) {
	if (currency === "CNY") {
		if (input && !financeDecimal(input).eq(100))
			throw new BadRequestException("人民币汇率固定为每 100 CNY 折 100 CNY");
		return financeDecimal(100);
	}
	if (!input)
		throw new BadRequestException(`缺少 ${currency} 的人民币折算汇率`);
	return financeDecimal(input);
}

type PurchaseSettlement = {
	currency: string;
	exchangeRate: Prisma.Decimal | null;
};

type LinkedRequest = {
	currency: string;
	amount: Prisma.Decimal;
	purchaseAmount: Prisma.Decimal | null;
	payments: { amount: Prisma.Decimal; baseAmount: Prisma.Decimal | null }[];
};

export function purchaseSettlement(
	purchase: PurchaseSettlement,
	request: LinkedRequest,
) {
	const amount = financeDecimal(request.amount);
	const paid = request.payments.reduce(
		(sum, row) => sum.plus(row.amount),
		financeDecimal(0),
	);
	const paidBase = request.payments.reduce(
		(sum, row) => sum.plus(row.baseAmount ?? 0),
		financeDecimal(0),
	);
	const rate =
		purchase.currency === "CNY" ? financeDecimal(100) : purchase.exchangeRate;
	const fromBase = (value: Prisma.Decimal) =>
		rate?.gt(0) ? roundMoney(value.mul(100).div(rate), 4) : null;
	let requested = request.purchaseAmount;
	if (request.currency === purchase.currency) requested = amount;
	else if (!requested && request.currency === "CNY")
		requested = fromBase(amount);
	if (requested)
		return {
			requested,
			paid: roundMoney(requested.mul(paid).div(amount), 4),
			paidBase,
		};
	const settled = fromBase(paidBase);
	return {
		requested: paid.eq(amount) ? settled : null,
		paid: settled,
		paidBase,
	};
}

export const requestTransitionTarget: Record<
	PaymentRequestTransition,
	PaymentRequestStatus
> = {
	approve: "APPROVED",
	reject: "REJECTED",
	reopen: "DRAFT",
	cancel: "CANCELLED",
};

const editableActions: Record<PaymentRequestStatus, PaymentRequestAction[]> = {
	DRAFT: ["edit", "submit", "cancel"],
	PENDING_APPROVAL: ["cancel"],
	APPROVED: ["reopen", "cancel"],
	REJECTED: ["reopen", "cancel"],
	PAID: [],
	CANCELLED: [],
	HISTORICAL: [],
};

export type RequestActor = {
	status: PaymentRequestStatus;
	legacySource: string | null;
	ownerId: string | null;
	submittedById: string | null;
	approverId: string | null;
	backupApproverId: string | null;
	approvedById: string | null;
	paidCount: number;
};

export function paymentRequestActions(
	request: RequestActor,
	userId: string,
	grants: { edit: boolean; approve: boolean; pay: boolean },
) {
	const actions: PaymentRequestAction[] = [];
	if (request.legacySource) return actions;
	if (grants.edit)
		actions.push(
			...editableActions[request.status].filter(
				(action) =>
					request.paidCount === 0 ||
					(action !== "reopen" && action !== "cancel"),
			),
		);
	if (
		request.status === "PENDING_APPROVAL" &&
		grants.approve &&
		request.ownerId !== userId &&
		request.submittedById !== userId &&
		(request.approverId === userId || request.backupApproverId === userId)
	)
		actions.push("approve", "reject");
	if (
		request.status === "APPROVED" &&
		grants.pay &&
		!separationConflict(request, userId)
	)
		actions.push("pay");
	return actions;
}

export function separationConflict(
	request: Pick<RequestActor, "ownerId" | "submittedById" | "approvedById">,
	userId: string,
) {
	return (
		request.ownerId === userId ||
		request.submittedById === userId ||
		request.approvedById === userId
	);
}

export function remainingAfterPayments(
	approved: Prisma.Decimal,
	paid: Prisma.Decimal[],
) {
	return paid.reduce(
		(left, value) => left.minus(value),
		financeDecimal(approved),
	);
}

export function reserveFinanceNumber(
	tx: Pick<Prisma.TransactionClient, "$queryRaw">,
	kind: "PR" | "RCPT",
	day: string,
) {
	return reserveWorkflowNumber(tx, kind, day);
}
