import { expect, test } from "bun:test";
import {
	formatPaymentPlan,
	paymentPlanInstallments,
} from "../src/payment-plan-values";

test("installments must total 100%", () => {
	expect(
		paymentPlanInstallments.safeParse([
			{ name: "定金", basisPoints: 3000 },
			{ name: "尾款", basisPoints: 7000 },
		]).success,
	).toBe(true);
	expect(
		paymentPlanInstallments.safeParse([
			{ name: "定金", basisPoints: 3000 },
			{ name: "尾款", basisPoints: 6000 },
		]).success,
	).toBe(false);
});

test("installments need at least one row and no more than 24", () => {
	expect(paymentPlanInstallments.safeParse([]).success).toBe(false);
	const rows = Array.from({ length: 25 }, (_, index) => ({
		name: `第 ${index + 1} 期`,
		basisPoints: 400,
	}));
	expect(paymentPlanInstallments.safeParse(rows).success).toBe(false);
});

test("installment rows reject unknown keys and non integer points", () => {
	expect(
		paymentPlanInstallments.safeParse([
			{ name: "定金", basisPoints: 10000, extra: true },
		]).success,
	).toBe(false);
	expect(
		paymentPlanInstallments.safeParse([{ name: "定金", basisPoints: 10000.5 }])
			.success,
	).toBe(false);
});

test("formatPaymentPlan renders percentages in Chinese punctuation", () => {
	expect(
		formatPaymentPlan("30/70", [
			{ name: "定金", basisPoints: 3000 },
			{ name: "尾款", basisPoints: 7000 },
		]),
	).toBe("30/70：定金 30%、尾款 70%");
});
